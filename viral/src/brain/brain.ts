import type {Db} from '../core/db.js';
import type {AppConfig} from '../core/config.js';
import {getAccount, listAccounts, videoSettings, type Account} from '../core/accounts.js';
import {autopilot, budgetLeft, isStopped, setStop, stopState} from '../core/control.js';
import {nowIso} from '../core/util.js';
import {checkSlot, nextSlot, autoSchedule} from '../publish/scheduler.js';
import {runDue} from '../publish/runner.js';
import {ZernioPublisher, MetaPublisher} from '../publish/publishers.js';
import {refreshIntelligence, syncMeta, syncZernio} from '../analytics/sync.js';
import {detectTrends, saveTrends} from '../intel/trends.js';
import {computePatterns, savePatterns} from '../intel/patterns.js';
import {ingestImportsFolder} from '../pipeline.js';
import {ensureAccountLinks, ensureVideoLink, syncZernioLinks} from '../affiliate/affiliate.js';
import {classifyVideos, winners} from '../experiments/tiers.js';
import {createExperiment, evaluateExperiment, pendingVariants} from '../experiments/ab.js';
import {createBatch, runBatch} from '../video/factory.js';
import {stepMusic, stepRender, stepVisuals, stepVoice} from '../video/produce.js';
import {runVideoQc} from '../video/qc.js';
import {agentLog, lastRun, runAgent, type AgentId} from './journal.js';

/**
 * AI Content Brain: one tick of the whole loop. It reads the shared journal and the database, picks what matters
 * now and runs the agents in order:
 *   RECHERCHE → ANALYSE → (classement, tests) → CRÉATION / PRODUCTION → QUALITÉ → PUBLICATION → MESURE → OPTIMISATION
 * Every step respects the global STOP, the autopilot settings (accounts, quantities, budgets), each account's
 * publication caps, and never makes a video that could not be scheduled.
 */

const hoursSince = (iso?: string) => (iso ? (Date.now() - Date.parse(iso)) / 3_600_000 : Infinity);

export interface TickOptions {
  dryRun?: boolean;
  log?: (line: string) => void;
  /** Skip production (only analysis, tracking, decisions and publishing). */
  noProduction?: boolean;
}

/** Accounts the autopilot works for: active, videos on, automatic publication on, a working publisher. */
async function productionAccounts(db: Db, cfg: AppConfig, ids: string[]): Promise<Array<{account: Account; ok: boolean; reason?: string}>> {
  const out: Array<{account: Account; ok: boolean; reason?: string}> = [];
  for (const a of listAccounts(db)) {
    if (ids.length && !ids.includes(a.id)) continue;
    if (!a.active || !videoSettings(a).enabled) continue;
    if (!a.settings.autoPublish) {
      out.push({account: a, ok: false, reason: 'publication automatique désactivée pour ce compte'});
      continue;
    }
    const ready = a.provider === 'zernio' ? await new ZernioPublisher(process.env.ZERNIO_API_KEY ?? null, cfg).ready() : a.provider === 'meta' ? await new MetaPublisher().ready() : {ok: false, reason: `pas d’API de publication pour ${a.provider}`};
    out.push({account: a, ok: ready.ok, reason: ready.ok ? undefined : ready.reason});
  }
  return out;
}

/** Free slots of an account in the next 14 days (its own caps), without booking them. */
export function freeSlots(db: Db, cfg: AppConfig, account: Account, max = 5): number {
  let n = 0;
  let from = new Date();
  for (let i = 0; i < max; i++) {
    const at = nextSlot(db, cfg, account, from, 14);
    if (!at) break;
    n++;
    from = new Date(at.getTime() + 60_000);
  }
  return n;
}

/** Finishes one draft (A/B variant or interrupted project): voice, visuals, music, edit, QC — each step journaled. */
async function produceDraft(db: Db, cfg: AppConfig, id: string): Promise<{ok: boolean; score?: number; error?: string}> {
  const steps: Array<[AgentId, () => Promise<unknown> | unknown]> = [
    ['voice-generation', () => stepVoice(db, id)],
    ['video-director', () => stepVisuals(db, cfg, id)],
    ['music-selection', () => stepMusic(db, id)],
    ['video-editor', () => stepRender(db, cfg, id, {})],
  ];
  for (const [agent, fn] of steps) {
    const r = await runAgent(db, agent, async () => ({video: id, resultat: await fn()}));
    if (!r.ok) return {ok: false, error: r.error};
  }
  const q = runVideoQc(db, cfg, id);
  agentLog(db, 'quality-control', q.ok ? 'ok' : 'erreur', {video: id, score: q.score, erreurs: q.errors.map((e) => e.message)});
  return {ok: q.ok, score: q.score, error: q.ok ? undefined : q.errors.map((e) => e.message).join(' ; ')};
}

export async function brainTick(db: Db, cfg: AppConfig, opts: TickOptions = {}) {
  const log = opts.log ?? (() => {});
  const started = nowIso();
  const plan: Array<{agent: AgentId; tache: string; raison: string}> = [];
  const results: unknown[] = [];
  if (isStopped(db)) return {stop: stopState(db), plan, results, note: 'STOP GLOBAL actif : aucune tâche lancée'};
  const ap = autopilot(db);

  // 1. MESURE — publications parties, statistiques.
  if (hoursSince(lastRun(db, 'analytics')?.started_at) >= 6) plan.push({agent: 'analytics', tache: 'relire les publications et leurs statistiques', raison: 'dernière lecture il y a plus de 6 h'});
  // 2. Liens affiliés et chiffres réels.
  plan.push({agent: 'affiliate-marketing', tache: 'liens suivis par compte et par vidéo, clics des liens Zernio', raison: 'chaque passage'});
  // 3. RECHERCHE / tendances.
  plan.push({agent: 'competitor-research', tache: 'importer les exports déposés (concurrents, statistiques)', raison: 'chaque passage'});
  if (hoursSince(lastRun(db, 'viral-trend')?.started_at) >= 20) plan.push({agent: 'viral-trend', tache: 'détecter les tendances de la niche', raison: 'dernière détection il y a plus de 20 h'});
  // 4. OPTIMISATION — classement, tests, apprentissage.
  plan.push({agent: 'optimization', tache: 'classer les vidéos, décider les tests A/B mûrs, mettre à jour l’apprentissage', raison: 'chaque passage'});
  // 5. PRODUCTION (autopilote) puis 6. PUBLICATION.
  if (ap.enabled && !opts.noProduction) plan.push({agent: 'script-writer', tache: `produire jusqu’à ${ap.videosPerDay} vidéo(s) par compte et par jour`, raison: 'autopilote actif'});
  plan.push({agent: 'publishing', tache: 'programmer les vidéos approuvées et les confier aux réseaux', raison: 'chaque passage'});
  if (opts.dryRun) return {stop: null, autopilote: ap, plan, results, note: 'simulation : rien n’a été lancé'};

  for (const step of plan) {
    if (isStopped(db)) {
      results.push({agent: step.agent, ignore: 'STOP GLOBAL activé pendant le passage'});
      break;
    }
    log(`→ ${step.agent} : ${step.tache}`);
    switch (step.agent) {
      case 'analytics':
        results.push(
          await runAgent(db, 'analytics', async () => {
            const {refreshRemote} = await import('../video/cli.js');
            const partis = await refreshRemote(db).catch((e) => ({erreur: (e as Error).message}));
            const zernio = await syncZernio(db, cfg).catch((e) => ({posts: 0, error: (e as Error).message}));
            const meta = await syncMeta(db, cfg).catch((e) => ({updated: 0, skipped: [(e as Error).message]}));
            return {partis, zernio, meta};
          }),
        );
        break;
      case 'affiliate-marketing':
        results.push(
          await runAgent(db, 'affiliate-marketing', async () => {
            const comptes = ensureAccountLinks(db, cfg).length;
            let videos = 0;
            for (const r of db.all("SELECT id FROM slideshows WHERE kind = 'video' AND status IN ('approved', 'scheduled', 'published') AND id NOT IN (SELECT slideshow_id FROM affiliate_links WHERE slideshow_id IS NOT NULL)")) {
              ensureVideoLink(db, cfg, r.id);
              videos++;
            }
            const zernio = await syncZernioLinks(db).catch((e) => ({erreur: (e as Error).message}));
            return {liens_comptes: comptes, nouveaux_liens_videos: videos, liens_zernio: zernio};
          }),
        );
        break;
      case 'competitor-research':
        results.push(
          await runAgent(db, 'competitor-research', () => {
            const imports = ingestImportsFolder(db, cfg);
            if (imports.length) savePatterns(db, computePatterns(db, {own: false}), 'market');
            return {fichiers: imports.length, imports, note: imports.length ? null : 'aucun nouvel export : la collecte se fait dans une session Claude avec Firecrawl / Metricool (sources autorisées)'};
          }),
        );
        break;
      case 'viral-trend':
        results.push(
          await runAgent(db, 'viral-trend', () => {
            const t = detectTrends(db);
            saveTrends(db, t);
            return {tendances: t.length, en_hausse: t.slice(0, 5).map((x: any) => x.label ?? x.value ?? x.key)};
          }),
        );
        break;
      case 'optimization':
        results.push(
          await runAgent(db, 'optimization', () => {
            const tiers = classifyVideos(db);
            const decisions = db.all("SELECT id FROM experiments WHERE status IN ('preparation', 'en_cours')").map((e) => evaluateExperiment(db, e.id));
            const learning = refreshIntelligence(db, cfg).learning;
            const count = (t: string) => tiers.filter((x) => x.palier === t).length;
            return {videos_classees: tiers.length, elevees: count('elevee') + count('meilleure'), en_test: count('en_test'), tests: decisions.map((d) => ({id: d.id, statut: d.statut, gagnant: d.gagnant, conclusion: d.conclusion ?? d.raison})), apprentissage: learning};
          }),
        );
        break;
      case 'script-writer':
        results.push(...(await autopilotProduction(db, cfg, log)));
        break;
      case 'publishing':
        results.push(
          await runAgent(db, 'publishing', async () => {
            const {syncRemote} = await import('../video/cli.js');
            const distant = await syncRemote(db).catch((e) => ({erreur: (e as Error).message}));
            const programmees = autoSchedule(db, cfg, {});
            const confiees = await runDue(db, cfg, {leadMinutes: 400 * 60});
            return {distant, programmees: programmees.length, confiees: confiees.queued, publiees: confiees.published, manuelles: confiees.manual, echecs: confiees.failed};
          }),
        );
        break;
      default:
        break;
    }
  }
  db.setSetting('brain.lastTick', nowIso());
  // Slots booked during this pass (videos), for the morning summary.
  const creneaux = db.all("SELECT s.slideshow_id AS video, s.account_id AS compte, s.scheduled_for AS creneau, s.status AS statut, s.provider_post_id AS distant, s.last_error AS erreur FROM schedule s JOIN slideshows x ON x.id = s.slideshow_id WHERE x.kind = 'video' AND s.created_at >= ? ORDER BY s.scheduled_for", started);
  return {stop: null, autopilote: ap, plan, results, creneaux};
}

/**
 * Production under the autopilot: A/B variants waiting first, then new videos (inspired by winners when there are
 * some), only for accounts with room in their calendar, within the daily quantity and the spending caps.
 */
async function autopilotProduction(db: Db, cfg: AppConfig, log: (l: string) => void): Promise<unknown[]> {
  const ap = autopilot(db);
  const out: unknown[] = [];
  const budget = budgetLeft(db, ap);
  const accounts = await productionAccounts(db, cfg, ap.accounts);
  for (const {account, ok, reason} of accounts) {
    if (isStopped(db)) break;
    if (!ok) {
      out.push({compte: account.id, ignore: reason});
      continue;
    }
    // Hand-made voices (TTSMaker): no more than 3 videos waiting for their files per account.
    const waiting = db.get<{n: number}>("SELECT COUNT(*) AS n FROM slideshows WHERE account_id = ? AND status = 'awaiting_voice'", account.id)!.n;
    if (waiting >= 3) {
      out.push({compte: account.id, ignore: `${waiting} vidéos attendent déjà leur voix TTSMaker (paquet : video:voice-pack)`});
      continue;
    }
    const want = ap.perAccount[account.id] ?? ap.videosPerDay;
    const today = new Date().toISOString().slice(0, 10);
    const madeToday = db.get<{n: number}>("SELECT COUNT(*) AS n FROM slideshows WHERE account_id = ? AND kind = 'video' AND substr(created_at, 1, 10) = ? AND status NOT IN ('rejected')", account.id, today)!.n;
    let room = Math.min(want - madeToday, freeSlots(db, cfg, account, want + 3));
    if (room <= 0) {
      out.push({compte: account.id, ignore: madeToday >= want ? `quota du jour atteint (${want})` : 'calendrier déjà rempli sur 14 jours'});
      continue;
    }
    // A/B variants of this account first (they were planned by an experiment).
    for (const id of pendingVariants(db, 20).filter((v) => db.get('SELECT account_id FROM slideshows WHERE id = ?', v)?.account_id === account.id)) {
      if (room <= 0 || isStopped(db)) break;
      log(`  variante A/B ${id}`);
      const r = await produceDraft(db, cfg, id);
      out.push({compte: account.id, variante: id, ...r});
      room--;
    }
    if (room <= 0) continue;
    // New test: when the account has a scheduled video, no test running, and room for its variants in its calendar.
    if (ap.abTests && room >= 1 && freeSlots(db, cfg, account, 6) >= 4 && !db.get("SELECT id FROM experiments WHERE account_id = ? AND status IN ('preparation', 'en_cours')", account.id)) {
      const base = db.get("SELECT id FROM slideshows WHERE account_id = ? AND kind = 'video' AND status IN ('scheduled', 'published') AND parent_id IS NULL ORDER BY created_at DESC LIMIT 1", account.id);
      if (base) {
        const exp = await createExperiment(db, cfg, base.id, {dimensions: ['hook', 'cta']}).catch((e) => ({erreur: (e as Error).message}));
        agentLog(db, 'optimization', 'erreur' in exp ? 'erreur' : 'ok', {compte: account.id, test: exp});
        out.push({compte: account.id, nouveau_test: exp});
      }
    }
    // New original videos: formats and lengths of this account's winners when it has some.
    const best = ap.winners ? winners(db, account.id, 3) : [];
    const formats = best.length ? [...new Set(best.map((b) => b.format).filter(Boolean))] : ap.formats;
    const b = createBatch(db, {accountId: account.id, quantity: room, voice: undefined, engine: 'auto', budgetEur: Math.max(0, Math.min(budget.day, budget.month)), ...(formats?.length ? {formats: formats as any} : {}), ...(ap.durations.length ? {durations: ap.durations as any} : {})});
    agentLog(db, 'video-director', 'ok', {compte: account.id, lot: b.batchId, plan: b.plan, inspire_de: best.map((x) => x.video)});
    const r = await runBatch(db, cfg, b.batchId, {log});
    out.push({compte: account.id, lot: b.batchId, faites: r.done, echouees: r.failed, inspire_de: best.map((x) => x.video)});
  }
  return out;
}

/**
 * STOP GLOBAL: stops new work at once (factory, hand-overs, brain) and suspends the posts already handed to Zernio
 * that are not out yet (Zernio deletes them and refunds their upload quota; the videos stay here, ready to go again).
 * Posts handed to Metricool are listed: a Claude session with the Metricool connector turns them into drafts.
 */
export async function stopAll(db: Db, reason = 'arrêt demandé', key = process.env.ZERNIO_API_KEY ?? 'proxy') {
  setStop(db, true, reason);
  const jobs = db.run("UPDATE video_batches SET status = 'paused', note = 'STOP GLOBAL', updated_at = ? WHERE status IN ('queued', 'running')", nowIso()).changes;
  const future = db.all("SELECT * FROM schedule WHERE status IN ('planned', 'queued_remote', 'deferred') AND scheduled_for > ?", new Date(Date.now() + 2 * 60_000).toISOString());
  const suspended: unknown[] = [];
  const metricool: unknown[] = [];
  for (const r of future) {
    const pid = String(r.provider_post_id ?? '');
    if (r.status === 'queued_remote' && r.provider === 'zernio' && pid && !pid.startsWith('metricool:')) {
      const res = await fetch(`https://zernio.com/api/v1/posts/${pid}`, {method: 'DELETE', headers: {Authorization: `Bearer ${key}`}, signal: AbortSignal.timeout(30_000)}).catch((e) => ({ok: false, status: (e as Error).message}) as any);
      if (!res.ok) {
        suspended.push({programmation: r.id, creneau: r.scheduled_for, suspendu: false, raison: `Zernio : ${res.status}`});
        continue;
      }
      db.run("UPDATE schedule SET status = 'suspended', provider_post_id = NULL, last_error = ?, updated_at = ? WHERE id = ?", `suspendu (STOP GLOBAL), ancien post Zernio ${pid}`, nowIso(), r.id);
      suspended.push({programmation: r.id, creneau: r.scheduled_for, suspendu: true});
    } else if (pid.startsWith('metricool:')) {
      metricool.push({programmation: r.id, creneau: r.scheduled_for, post: pid.slice('metricool:'.length), a_faire: 'passer en brouillon avec le connecteur Metricool'});
    } else if (r.status !== 'queued_remote') {
      db.run("UPDATE schedule SET status = 'suspended', last_error = 'suspendu (STOP GLOBAL)', updated_at = ? WHERE id = ?", nowIso(), r.id);
      suspended.push({programmation: r.id, creneau: r.scheduled_for, suspendu: true});
    }
  }
  db.event('control', `STOP GLOBAL : ${suspended.filter((s: any) => s.suspendu).length} publication(s) suspendue(s), ${jobs} lot(s) en pause, ${metricool.length} chez Metricool à passer en brouillon`, {level: 'warn', data: {suspended, metricool}});
  return {stop: stopState(db), lots_en_pause: jobs, suspendues: suspended, metricool};
}

/** Lifts the STOP: suspended posts come back at their time when it is still free, else at the next free slot. */
export function resumeAll(db: Db, cfg: AppConfig) {
  setStop(db, false);
  const rows = db.all("SELECT * FROM schedule WHERE status = 'suspended' ORDER BY scheduled_for");
  const back: unknown[] = [];
  for (const r of rows) {
    const account = getAccount(db, r.account_id);
    let at = new Date(r.scheduled_for);
    if (!checkSlot(db, cfg, account, at, r.id).ok) at = nextSlot(db, cfg, account, new Date(), 30) ?? at;
    db.run("UPDATE schedule SET status = 'planned', scheduled_for = ?, last_error = NULL, attempts = 0, updated_at = ? WHERE id = ?", at.toISOString(), nowIso(), r.id);
    back.push({programmation: r.id, creneau: at.toISOString()});
  }
  db.run("UPDATE video_batches SET status = 'queued', note = NULL, updated_at = ? WHERE status = 'paused' AND note = 'STOP GLOBAL'", nowIso());
  db.event('control', `Reprise : ${back.length} publication(s) replanifiée(s)`, {data: back});
  return {stop: stopState(db), replanifiees: back};
}

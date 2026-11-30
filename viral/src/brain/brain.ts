import type {Db} from '../core/db.js';
import type {AppConfig} from '../core/config.js';
import {getAccount, listAccounts, videoSettings, type Account} from '../core/accounts.js';
import {autopilot, budgetLeft, generationRoom, isStopped, setStop, stopState} from '../core/control.js';
import {openAlerts, raiseAlert} from '../core/alerts.js';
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

/**
 * The autopilot, in the 13 steps of the engine (one pass = one loop):
 *   1 analyser les concurrents · 2 identifier les tendances · 3 détecter les opportunités · 4 générer des concepts
 *   5 produire des vidéos · 6 vérifier la qualité · 7 organiser les tests · 8 publier selon les autorisations
 *   9 récupérer les statistiques · 10 classer les créations · 11 identifier les gagnantes
 *   12 produire de nouvelles variantes · 13 optimiser les campagnes commerciales
 * Global STOP, budgets, generation caps, publication caps, each account's own caps and manual validation apply to
 * every step; every error raises an alert; every step is written in the journal (agent_runs).
 */
export const AUTOPILOT_STEPS = [
  '1. Analyser les concurrents',
  '2. Identifier les tendances',
  '3. Détecter les opportunités',
  '4. Générer des concepts',
  '5. Produire des vidéos',
  '6. Vérifier la qualité',
  '7. Organiser les tests',
  '8. Publier selon les autorisations',
  '9. Récupérer les statistiques',
  '10. Classer les créations',
  '11. Identifier les gagnantes',
  '12. Produire de nouvelles variantes',
  '13. Optimiser les campagnes commerciales',
] as const;

export async function brainTick(db: Db, cfg: AppConfig, opts: TickOptions = {}) {
  const log = opts.log ?? (() => {});
  const started = nowIso();
  const plan: Array<{agent: AgentId; tache: string; raison: string}> = [];
  const results: any[] = [];
  if (isStopped(db)) return {stop: stopState(db), plan, results, note: 'STOP GLOBAL actif : aucune tâche lancée'};
  const ap = autopilot(db);
  const room = generationRoom(db, ap);
  const step = (agent: AgentId, i: number, raison: string) => plan.push({agent, tache: AUTOPILOT_STEPS[i], raison});
  step('competitor-research', 0, 'exports déposés (Firecrawl / ScrapeCreators, Metricool, Zernio) ; jamais de vidéo de concurrent téléchargée');
  if (hoursSince(lastRun(db, 'viral-trend')?.started_at) >= 20) step('viral-trend', 1, 'dernière détection il y a plus de 20 h');
  step('optimization', 2, 'motifs du marché, tendances et résultats commerciaux → préférences des prochains concepts');
  const producing = ap.enabled && !opts.noProduction;
  if (producing) {
    step('script-writer', 3, `concepts inédits en 6 temps (reste ${room} génération(s) sous les plafonds du jour et du mois)`);
    step('video-editor', 4, 'moteur cinéma (voix, plans, musique, montage)');
    step('quality-control', 5, 'contrôle de chaque vidéo (composition, mouvement, son, droits, mention)');
  }
  step('optimization', 6, 'décider les tests mûrs, ouvrir un test A/B quand le compte a de la place');
  step('publishing', 7, `vidéos validées seulement, ${ap.maxPublicationsPerDay} publications par jour au plus${ap.requireValidation ? ', validation manuelle obligatoire' : ''}`);
  step('analytics', 8, 'statistiques réelles des publications parties');
  step('optimization', 9, 'catégories A–G, 8 scores, comparaisons');
  step('optimization', 10, 'WINNER, HIGH POTENTIAL, PROMISING, TESTING, LOW PERFORMANCE, INSUFFICIENT DATA');
  if (producing && ap.replicateWinners) step('script-writer', 11, 'nouveaux concepts inspirés des mécanismes des gagnantes');
  step('affiliate-marketing', 12, 'liens suivis, clics, ventes, commissions, coûts → priorités');
  if (opts.dryRun) return {stop: null, autopilote: ap, plan, results, note: 'simulation : rien n’a été lancé'};

  let concepts: unknown = null;
  for (const st of plan) {
    if (isStopped(db)) {
      results.push({agent: st.agent, ignore: 'STOP GLOBAL activé pendant le passage'});
      break;
    }
    log(`→ ${st.tache}`);
    switch (st.tache) {
      case AUTOPILOT_STEPS[0]:
        results.push(
          await runAgent(db, 'competitor-research', () => {
            const imports = ingestImportsFolder(db, cfg);
            if (imports.length) savePatterns(db, computePatterns(db, {own: false}), 'market');
            return {etape: st.tache, fichiers: imports.length, imports, note: imports.length ? null : 'aucun nouvel export : la collecte se fait dans une session Claude avec Firecrawl / Metricool (sources autorisées)'};
          }),
        );
        break;
      case AUTOPILOT_STEPS[1]:
        results.push(
          await runAgent(db, 'viral-trend', () => {
            const t = detectTrends(db);
            saveTrends(db, t);
            return {etape: st.tache, tendances: t.length, en_hausse: t.slice(0, 5).map((x: any) => x.label ?? x.value ?? x.key)};
          }),
        );
        break;
      case AUTOPILOT_STEPS[2]:
        results.push(
          await runAgent(db, 'optimization', async () => {
            const {detectOpportunities} = await import('../engine/opportunities.js');
            const o = detectOpportunities(db);
            return {etape: st.tache, opportunites: o.map((x) => `${x.dimension} ${x.value} (${Math.round(x.score)})`)};
          }),
        );
        break;
      case AUTOPILOT_STEPS[3]:
        concepts = 'voir étape 5';
        break;
      case AUTOPILOT_STEPS[4]:
        results.push(...(await autopilotProduction(db, cfg, log)));
        break;
      case AUTOPILOT_STEPS[5]:
        // Done inside each production (a video is never kept without its check); summary of today's checks here.
        results.push({agent: 'quality-control', ok: true, result: {etape: st.tache, controles_du_jour: db.get<{n: number; ok: number}>("SELECT COUNT(*) AS n, SUM(status NOT IN ('qc_failed')) AS ok FROM slideshows WHERE kind = 'video' AND substr(updated_at, 1, 10) = ? AND qc_json IS NOT NULL", nowIso().slice(0, 10))}});
        break;
      case AUTOPILOT_STEPS[6]:
        results.push(
          await runAgent(db, 'optimization', async () => {
            const decisions = db.all("SELECT id FROM experiments WHERE status IN ('preparation', 'en_cours')").map((e) => evaluateExperiment(db, e.id));
            return {etape: st.tache, tests: decisions.map((d) => ({id: d.id, statut: d.statut, gagnant: d.gagnant, conclusion: d.conclusion ?? d.raison}))};
          }),
        );
        break;
      case AUTOPILOT_STEPS[7]:
        results.push(
          await runAgent(db, 'publishing', async () => {
            const {syncRemote} = await import('../video/cli.js');
            const distant = await syncRemote(db).catch((e) => ({erreur: (e as Error).message}));
            const today = nowIso().slice(0, 10);
            const planned = db.get<{n: number}>("SELECT COUNT(*) AS n FROM schedule WHERE substr(created_at, 1, 10) = ? AND status NOT IN ('cancelled', 'failed')", today)?.n ?? 0;
            const max = Math.max(0, ap.maxPublicationsPerDay - planned);
            const programmees = max > 0 ? autoSchedule(db, cfg, {max}) : [];
            const confiees = await runDue(db, cfg, {leadMinutes: 400 * 60});
            const attente = db.get<{n: number}>("SELECT COUNT(*) AS n FROM slideshows WHERE kind = 'video' AND status = 'awaiting_approval'")?.n ?? 0;
            if (confiees.failed) raiseAlert(db, {level: 'erreur', source: 'publishing', message: `${confiees.failed} publication(s) en échec`});
            return {etape: st.tache, distant, programmees: programmees.length, plafond_restant: max, confiees: confiees.queued, publiees: confiees.published, manuelles: confiees.manual, echecs: confiees.failed, en_attente_de_validation: attente};
          }),
        );
        break;
      case AUTOPILOT_STEPS[8]:
        if (hoursSince(lastRun(db, 'analytics')?.started_at) < 4) {
          results.push({agent: 'analytics', ok: true, result: {etape: st.tache, note: 'statistiques relues il y a moins de 4 h'}});
          break;
        }
        results.push(
          await runAgent(db, 'analytics', async () => {
            const {refreshRemote} = await import('../video/cli.js');
            const partis = await refreshRemote(db).catch((e) => ({erreur: (e as Error).message}));
            const zernio = await syncZernio(db, cfg).catch((e) => ({posts: 0, error: (e as Error).message}));
            const meta = await syncMeta(db, cfg).catch((e) => ({updated: 0, skipped: [(e as Error).message]}));
            return {etape: st.tache, partis, zernio, meta};
          }),
        );
        break;
      case AUTOPILOT_STEPS[9]:
        results.push(
          await runAgent(db, 'optimization', async () => {
            const {classifyAll, categorySummary} = await import('../intel/classify.js');
            const cards = classifyAll(db);
            const tiers = classifyVideos(db);
            const learning = refreshIntelligence(db, cfg).learning;
            return {etape: st.tache, videos: cards.length, categories: categorySummary(cards).map((c) => `${c.categorie} : ${c.videos}`), paliers: tiers.length, apprentissage: learning};
          }),
        );
        break;
      case AUTOPILOT_STEPS[10]:
        results.push(
          await runAgent(db, 'optimization', async () => {
            const {detectWinners} = await import('../experiments/winners.js');
            const d = detectWinners(db);
            const n: Record<string, number> = {};
            for (const x of d) n[x.status] = (n[x.status] ?? 0) + 1;
            return {etape: st.tache, statuts: n, gagnantes: d.filter((x) => x.status === 'WINNER' || x.status === 'HIGH_POTENTIAL').map((x) => x.video)};
          }),
        );
        break;
      case AUTOPILOT_STEPS[11]:
        results.push(
          await runAgent(db, 'script-writer', async () => {
            const {replicateWinner} = await import('../experiments/winners.js');
            const fresh = db.all("SELECT w.slideshow_id AS id FROM winner_library w JOIN slideshows s ON s.id = w.slideshow_id WHERE w.last_status IN ('WINNER', 'HIGH_POTENTIAL') AND (w.replications_json IS NULL OR w.replications_json = '[]')");
            const made: unknown[] = [];
            for (const w of fresh) {
              if (generationRoom(db) <= 0) break;
              made.push(...(await replicateWinner(db, cfg, w.id, 2).catch((e) => [{erreur: (e as Error).message}])));
            }
            return {etape: st.tache, gagnantes_repliquees: fresh.length, nouveaux_concepts: made};
          }),
        );
        break;
      case AUTOPILOT_STEPS[12]:
        results.push(
          await runAgent(db, 'affiliate-marketing', async () => {
            const comptes = ensureAccountLinks(db, cfg).length;
            let videos = 0;
            for (const r of db.all("SELECT id FROM slideshows WHERE kind = 'video' AND status IN ('approved', 'scheduled', 'published') AND id NOT IN (SELECT slideshow_id FROM affiliate_links WHERE slideshow_id IS NOT NULL)")) {
              ensureVideoLink(db, cfg, r.id);
              videos++;
            }
            const zernio = await syncZernioLinks(db).catch((e) => ({erreur: (e as Error).message}));
            const {commercialSummary, commercialLedger, commercialRanking} = await import('../affiliate/rankings.js');
            const sum = commercialSummary(db, cfg);
            const top = commercialRanking(commercialLedger(db, cfg)).slice(0, 3).map((l) => ({video: l.video, marge: l.marge_nette, ventes: l.ventes, clics: l.clics}));
            return {etape: st.tache, liens_comptes: comptes, nouveaux_liens_videos: videos, liens_zernio: zernio, commerce: {...sum, _ledger: undefined}, meilleures: top};
          }),
        );
        break;
      default:
        break;
    }
  }
  void concepts;
  db.setSetting('brain.lastTick', nowIso());
  const creneaux = db.all("SELECT s.slideshow_id AS video, s.account_id AS compte, s.scheduled_for AS creneau, s.status AS statut, s.provider_post_id AS distant, s.last_error AS erreur FROM schedule s JOIN slideshows x ON x.id = s.slideshow_id WHERE x.kind = 'video' AND s.created_at >= ? ORDER BY s.scheduled_for", started);
  return {stop: null, autopilote: ap, etapes: AUTOPILOT_STEPS, plan, results, creneaux, alertes: openAlerts(db, 20)};
}

/**
 * Production under the autopilot: A/B variants and replications waiting first, then new videos in the 6-part
 * composition (concepts the account never made, opportunities and winners' mechanisms first), only for accounts
 * with room in their calendar, within the daily quantity, the generation caps and the spending caps.
 */
async function autopilotProduction(db: Db, cfg: AppConfig, log: (l: string) => void): Promise<unknown[]> {
  const ap = autopilot(db);
  const out: unknown[] = [];
  const budget = budgetLeft(db, ap);
  const accounts = await productionAccounts(db, cfg, ap.accounts);
  const {currentOpportunities} = await import('../engine/opportunities.js');
  const opp = currentOpportunities(db);
  const preferredKinds = opp.filter((o) => o.dimension === 'hook_kind').map((o) => o.value);
  for (const {account, ok, reason} of accounts) {
    if (isStopped(db)) break;
    if (!ok) {
      out.push({compte: account.id, ignore: reason});
      continue;
    }
    let cap = generationRoom(db, ap);
    if (cap <= 0) {
      out.push({compte: account.id, ignore: `plafond de générations atteint (${ap.maxGenerationsPerDay} par jour, ${ap.maxGenerationsPerMonth} par mois)`});
      raiseAlert(db, {level: 'attention', source: 'autopilote', message: 'plafond de générations atteint : production arrêtée pour aujourd’hui'});
      break;
    }
    if (!budget.ok) {
      out.push({compte: account.id, ignore: 'budget de l’autopilote dépensé'});
      raiseAlert(db, {level: 'attention', source: 'autopilote', message: 'budget de l’autopilote dépensé : seuls les moteurs gratuits restent utilisés'});
    }
    const waiting = db.get<{n: number}>("SELECT COUNT(*) AS n FROM slideshows WHERE account_id = ? AND status = 'awaiting_voice'", account.id)!.n;
    if (waiting >= 3) {
      out.push({compte: account.id, ignore: `${waiting} vidéos attendent déjà leur voix TTSMaker (paquet : video:voice-pack)`});
      continue;
    }
    const want = ap.perAccount[account.id] ?? ap.videosPerDay;
    const today = new Date().toISOString().slice(0, 10);
    const madeToday = db.get<{n: number}>("SELECT COUNT(*) AS n FROM slideshows WHERE account_id = ? AND kind = 'video' AND substr(created_at, 1, 10) = ? AND status NOT IN ('rejected')", account.id, today)!.n;
    let room = Math.min(want - madeToday, freeSlots(db, cfg, account, want + 3), cap);
    if (room <= 0) {
      out.push({compte: account.id, ignore: madeToday >= want ? `quota du jour atteint (${want})` : 'calendrier déjà rempli sur 14 jours'});
      continue;
    }
    // A/B variants and winners' replications of this account first (drafts already planned).
    const drafts = [
      ...pendingVariants(db, 20).filter((v) => db.get('SELECT account_id FROM slideshows WHERE id = ?', v)?.account_id === account.id),
      ...db.all("SELECT id FROM slideshows WHERE account_id = ? AND kind = 'video' AND status = 'draft' AND video_json LIKE '%\"inspiredBy\":[%' ORDER BY created_at", account.id).map((r) => r.id as string),
    ];
    for (const id of [...new Set(drafts)]) {
      if (room <= 0 || isStopped(db)) break;
      log(`  brouillon ${id}`);
      const r = await produceDraft(db, cfg, id);
      out.push({compte: account.id, variante: id, ...r});
      room--;
      cap--;
    }
    if (room <= 0) continue;
    // New test: when the account has a published or scheduled cinema video, no test running, and room for variants.
    if (ap.abTests && room >= 1 && freeSlots(db, cfg, account, 8) >= 5 && !db.get("SELECT id FROM experiments WHERE account_id = ? AND status IN ('preparation', 'en_cours')", account.id)) {
      const base = db.get("SELECT id FROM slideshows WHERE account_id = ? AND kind = 'video' AND status IN ('scheduled', 'published') AND parent_id IS NULL AND video_json LIKE '%\"format\":\"cinema\"%' ORDER BY created_at DESC LIMIT 1", account.id);
      if (base) {
        const {CINEMA_DIMENSIONS} = await import('../experiments/ab.js');
        const exp = await createExperiment(db, cfg, base.id, {dimensions: CINEMA_DIMENSIONS.slice(0, 2)}).catch((e) => ({erreur: (e as Error).message}));
        agentLog(db, 'optimization', 'erreur' in exp ? 'erreur' : 'ok', {compte: account.id, test: exp});
        out.push({compte: account.id, nouveau_test: exp});
      }
    }
    // New original videos: the 6-part composition, winners' mechanisms and the niche's opportunities first.
    // Winners' library of this account (WINNER / HIGH POTENTIAL, measured on real statistics), else the old tiers.
    const lib = db.all("SELECT slideshow_id AS id, traits_json FROM winner_library WHERE account_id = ? AND last_status IN ('WINNER', 'HIGH_POTENTIAL') ORDER BY score DESC LIMIT 3", account.id);
    const best: any[] = ap.winners ? (lib.length ? lib.map((w) => ({video: w.id, ...JSON.parse(w.traits_json ?? '{}')})) : winners(db, account.id, 3)) : [];
    const inspiredBy = best.map((b: any) => ({id: b.video, hookKind: b.accroche?.type, angle: b.concept?.angle, topic: b.sujet}));
    const b = createBatch(db, {accountId: account.id, quantity: room, voice: undefined, engine: 'auto', budgetEur: Math.max(0, Math.min(budget.day, budget.month)), formats: ['cinema'], inspiredBy, ...(ap.durations.length ? {durations: ap.durations as any} : {})});
    agentLog(db, 'script-writer', 'ok', {compte: account.id, lot: b.batchId, plan: b.plan, inspire_de: best.map((x: any) => x.video), opportunites: preferredKinds});
    const r = await runBatch(db, cfg, b.batchId, {log});
    if (r.failed) raiseAlert(db, {level: 'erreur', source: 'production', message: `${r.failed} vidéo(s) en échec dans le lot ${b.batchId}`, ref: account.id});
    out.push({compte: account.id, lot: b.batchId, faites: r.done, echouees: r.failed, inspire_de: best.map((x: any) => x.video)});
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

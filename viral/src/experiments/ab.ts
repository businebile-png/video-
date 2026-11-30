import type {Db} from '../core/db.js';
import type {AppConfig} from '../core/config.js';
import {getAccount, videoSettings} from '../core/accounts.js';
import {id as newId, nowIso, parseJson, rng, shuffle} from '../core/util.js';
import {loadSpec} from '../video/produce.js';
import {draftsForVideos, spokenHook, speakable} from '../video/script.js';
import {MUSIC_CATEGORIES} from '../video/music.js';
import type {Transition, VideoSpec} from '../video/types.js';

/**
 * A/B testing. For one concept (a finished video of an account), original variants that each change ONE element:
 *   A — another hook        B — another narration (voice, delivery)     C — another edit (template, transitions, captions)
 *   D — another music mood  E — another call to action
 * Variants are new videos (re-voiced, re-rendered, checked again), never the same file posted twice.
 * Decision: only with enough data (views per variant, hours since publication), normalised by the account's own
 * median, with a Bayesian comparison of retention and engagement. Until then the test says « pas assez de données ».
 */

export type Dimension = 'hook' | 'narration' | 'montage' | 'musique' | 'cta' | 'hook-direct' | 'hook-question' | 'hook-surprise';
export const DIMENSIONS: Dimension[] = ['hook', 'narration', 'montage', 'musique', 'cta'];
/**
 * Variants of a cinema video (6-part composition), each changing ONE thing:
 *   A — direct hook (an assertion)   B — hook as a question   C — hook with a surprising (verified) fact
 *   D — a more dynamic edit (shorter shots, more transitions)   E — another narration (voice and delivery)
 */
export const CINEMA_DIMENSIONS: Dimension[] = ['hook-direct', 'hook-question', 'hook-surprise', 'montage', 'narration'];
const LETTER_OLD: Record<string, string> = {hook: 'A', narration: 'B', montage: 'C', musique: 'D', cta: 'E'};
const LETTER_CINEMA: Record<string, string> = {'hook-direct': 'A', 'hook-question': 'B', 'hook-surprise': 'C', montage: 'D', narration: 'E', musique: 'F', cta: 'G', hook: 'H'};
const letterOf = (dim: Dimension, cinema: boolean) => (cinema ? LETTER_CINEMA : LETTER_OLD)[dim] ?? dim;
const LETTER = new Proxy({} as Record<Dimension, string>, {get: (_t, k: string) => LETTER_OLD[k] ?? k});
const POCKET_VOICES: Array<{id: string; gender: 'female' | 'male'}> = [
  {id: 'estelle', gender: 'female'},
  {id: 'marius', gender: 'male'},
  {id: 'fantine', gender: 'female'},
  {id: 'javert', gender: 'male'},
];
const TRANSITIONS: Transition[] = ['cube', 'flip', 'depth', 'swing', 'zoom', 'whip'];
/** Calls to action without any promise (studio rule: no income claim, the disclosure stays). */
const CTA_ALTERNATIVES = ['Le lien est dans ma bio.', 'Tout est expliqué via le lien en bio.', 'Abonne-toi pour la suite, le lien est en bio.', 'Le lien pour découvrir Systeme.io est en bio.'];
const VOICE_SWAP: Record<string, string> = {claire: 'hugo', hugo: 'claire', siwis: 'hugo-rapide', 'hugo-rapide': 'siwis'};

function cloneSpec(spec: VideoSpec, note: string): VideoSpec {
  const copy: VideoSpec = JSON.parse(JSON.stringify(spec));
  copy.production = {steps: {}, notes: [note]} as any;
  return copy;
}

/** The variant spec for one dimension, or null when no honest alternative exists for it. */
export async function variantSpec(db: Db, cfg: AppConfig, baseId: string, dim: Dimension, seed = baseId): Promise<{spec: VideoSpec; description: string} | null> {
  const {spec, account} = loadSpec(db, baseId);
  const rand = rng(`${seed}:${dim}`);
  const cinema = spec.format === 'cinema';
  const v = cloneSpec(spec, `Variante ${letterOf(dim, cinema)} (${dim}) du test de ${baseId}`);
  if (cinema) {
    const c = spec.script.concept;
    if (dim === 'hook-direct' || dim === 'hook-question' || dim === 'hook-surprise') {
      if (!c) return null;
      const {alternativeHook, scriptFromConcept, upgradeConcept, HOOK_LABEL} = await import('../video/narrative.js');
      // Videos written with the earlier 7 parts are re-read in the 6 parts (their hook kind maps to the closest one).
      const base = upgradeConcept(c);
      const wanted = dim === 'hook-question' ? (['question'] as const) : dim === 'hook-surprise' ? (['surprise'] as const) : (['affirmation', 'situation'] as const);
      if ((wanted as readonly string[]).includes(base.hookKind) && wanted.length === 1) return null;
      const alt = wanted.map((k) => (k === base.hookKind ? null : alternativeHook(base, k, seed))).find(Boolean);
      if (!alt) return null;
      const {profileFor} = await import('../video/platforms.js');
      const profile = profileFor(cfg, account);
      const c2 = {...base, hookKind: alt.kind, hook: alt.hook, hookFactIds: alt.factIds, hookGraphic: alt.hookGraphic, reveal: alt.reveal, curiosity: alt.curiosity};
      const script = scriptFromConcept(c2, {duration: spec.duration, cta: profile.cta, linkHint: profile.linkHint, hashtags: spec.script.hashtags, seed});
      script.topicLabel = spec.script.topicLabel;
      v.script = script;
      const also = alt.curiosity !== base.curiosity ? ` ; la phrase qui suit l’accroche s’adapte : « ${alt.curiosity} »` : '';
      return {spec: v, description: `accroche « ${HOOK_LABEL[alt.kind]} » : « ${alt.hook} » (au lieu de « ${base.hook} »)${also}`};
    }
    if (dim === 'montage') {
      const pace = (spec as any).pace === 'dynamique' ? 'calme' : 'dynamique';
      (v as any).pace = pace;
      return {spec: v, description: `montage ${pace} (plans ${pace === 'dynamique' ? 'plus courts, plus de transitions' : 'plus longs, transitions douces'}) au lieu de ${(spec as any).pace ?? 'normal'}`};
    }
    if (dim === 'narration') {
      if (spec.voice.mode !== 'voix') return null;
      const others = POCKET_VOICES.filter((x) => x.id !== spec.voice.id);
      const pick = others.find((x) => x.gender !== spec.voice.gender) ?? others[0];
      v.voice.id = pick.id;
      v.voice.gender = pick.gender;
      v.voice.intonation = spec.voice.intonation === 'expressive' ? 'calme' : 'expressive';
      return {spec: v, description: `narration : voix ${pick.id}, ton ${v.voice.intonation} (au lieu de ${spec.voice.id}, ${spec.voice.intonation})`};
    }
  }
  switch (dim) {
    case 'hook': {
      // Another hook for the same topic, from the verified library (or the AI engine), never the competitors' text.
      const {drafts} = await draftsForVideos(db, cfg, {account, format: spec.format, duration: spec.duration, quantity: 4, seed: `${seed}:hook`, topic: spec.script.topic, engine: 'composer'}).catch(() => ({drafts: [] as any[]}));
      const alt = drafts.map((d: any) => spokenHook(speakable(d.hook)).hook).find((h: string) => h && h !== spec.script.hook);
      if (!alt) return null;
      const scene = v.script.scenes.find((s) => s.role === 'hook') ?? v.script.scenes[0];
      const old = scene.narration;
      scene.narration = alt;
      if (scene.text.title) scene.text.title = alt;
      v.script.hook = alt;
      return {spec: v, description: `accroche « ${alt} » au lieu de « ${old} »`};
    }
    case 'narration': {
      const next = VOICE_SWAP[spec.voice.id];
      if (!next || spec.voice.mode !== 'voix') return null;
      v.voice.id = next;
      v.voice.gender = next.startsWith('hugo') ? 'male' : 'female';
      v.voice.intonation = spec.voice.intonation === 'expressive' ? 'calme' : 'expressive';
      return {spec: v, description: `voix ${next}, ton ${v.voice.intonation} (au lieu de ${spec.voice.id}, ${spec.voice.intonation})`};
    }
    case 'montage': {
      const pool = (account.brand.templates?.length ? account.brand.templates : ['minimaliste', 'educatif', 'business', 'liste', 'luxe', 'curiosite']).filter((t) => t !== spec.template);
      if (!pool.length) return null;
      v.template = pool[Math.floor(rand() * pool.length)];
      v.transitions = shuffle(rand, TRANSITIONS.filter((t) => !spec.transitions.includes(t))).slice(0, 3);
      if (!v.transitions.length) v.transitions = shuffle(rand, TRANSITIONS).slice(0, 3);
      if (v.captions && v.captions.style !== 'kinetic') v.captions.style = v.captions.style === 'mot' ? 'tiktok' : 'mot';
      return {spec: v, description: `modèle ${v.template}, transitions ${v.transitions.join(', ')}${v.captions ? `, sous-titres ${v.captions.style}` : ''}`};
    }
    case 'musique': {
      const all = Object.keys(MUSIC_CATEGORIES);
      const candidates: string[] = spec.music.candidates?.length ? [...spec.music.candidates] : all;
      const mood = candidates.find((m) => m !== spec.music.mood) ?? all.find((m) => m !== spec.music.mood);
      if (!mood || spec.music.mode === 'aucune') return null;
      v.music = {...v.music, mode: 'original', mood: mood as any, trackId: undefined};
      return {spec: v, description: `musique ${mood} (au lieu de ${spec.music.mood})`};
    }
    case 'hook-direct':
    case 'hook-question':
    case 'hook-surprise':
      return null;
    case 'cta': {
      const scene = v.script.scenes.find((s) => s.role === 'cta');
      if (!scene) return null;
      const alt = shuffle(rand, CTA_ALTERNATIVES).find((c) => c !== scene.text.title && !scene.narration.includes(c));
      if (!alt) return null;
      const oldTitle = scene.text.title ?? '';
      scene.narration = oldTitle && scene.narration.includes(oldTitle) ? scene.narration.replace(oldTitle, alt) : `${alt} ${scene.narration}`.trim();
      scene.text.title = alt;
      v.script.cta = alt;
      return {spec: v, description: `appel à l’action « ${alt} »`};
    }
  }
}

/** Creates the experiment and its variant projects (drafts: the factory or the brain produces them). */
export async function createExperiment(db: Db, cfg: AppConfig, baseId: string, opts: {dimensions?: Dimension[]; minViews?: number; minHours?: number} = {}): Promise<{id: string; variants: Array<{variant: string; dimension: Dimension; slideshowId: string | null; description: string}>}> {
  const base = db.get('SELECT * FROM slideshows WHERE id = ?', baseId);
  if (!base || base.kind !== 'video') throw new Error(`Vidéo inconnue : ${baseId}`);
  if (!['approved', 'scheduled', 'published'].includes(base.status)) throw new Error(`${baseId} : seule une vidéo validée (contrôle qualité réussi) sert de base à un test`);
  const running = db.get("SELECT id FROM experiments WHERE base_slideshow_id = ? AND status IN ('preparation', 'en_cours')", baseId);
  if (running) throw new Error(`Un test est déjà en cours sur ${baseId} (${running.id})`);
  const id = newId('ab');
  const now = nowIso();
  const spec = parseJson<VideoSpec>(base.video_json, null as any);
  db.upsert('experiments', {id, account_id: base.account_id, concept: spec?.script?.topicLabel ?? base.topic ?? baseId, base_slideshow_id: baseId, status: 'preparation', min_views: opts.minViews ?? 300, min_hours: opts.minHours ?? 48, winner: null, decision_json: null, created_at: now, decided_at: null});
  // The base video is the control (« témoin »).
  db.upsert('experiment_variants', {experiment_id: id, variant: 'T', dimension: 'témoin', slideshow_id: baseId, description: 'vidéo de départ'}, ['experiment_id', 'variant']);
  const out: Array<{variant: string; dimension: Dimension; slideshowId: string | null; description: string}> = [];
  const cinema = spec?.format === 'cinema';
  for (const dim of opts.dimensions ?? (cinema ? CINEMA_DIMENSIONS : DIMENSIONS)) {
    const v = await variantSpec(db, cfg, baseId, dim, id);
    if (!v) {
      out.push({variant: letterOf(dim, cinema), dimension: dim, slideshowId: null, description: 'aucune alternative honnête pour ce critère (ou la vidéo de départ l’utilise déjà)'});
      continue;
    }
    const sid = `ss_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    db.upsert('slideshows', {
      ...Object.fromEntries(Object.entries(base).filter(([k]) => !['id', 'created_at', 'updated_at'].includes(k))),
      id: sid,
      status: 'draft',
      qc_json: null,
      qc_score: null,
      approved_by: null,
      approved_at: null,
      render_dir: null,
      export_path: null,
      parent_id: baseId,
      hook: v.spec.script.hook,
      hook_type: v.spec.script.hookType,
      winner_status: null,
      winner_json: null,
      template: v.spec.template,
      perf_tier: null,
      perf_score: null,
      video_json: JSON.stringify(v.spec),
      created_at: nowIso(),
      updated_at: nowIso(),
    });
    // Media licences carry over (stock clips, music library), the voice does not: every variant is re-voiced.
    for (const a of db.all("SELECT asset_id, role FROM slideshow_assets WHERE slideshow_id = ? AND role NOT IN ('voix', 'musique')", baseId)) db.upsert('slideshow_assets', {slideshow_id: sid, asset_id: a.asset_id, role: a.role}, ['slideshow_id', 'asset_id', 'role']);
    db.upsert('experiment_variants', {experiment_id: id, variant: letterOf(dim, cinema), dimension: dim, slideshow_id: sid, description: v.description}, ['experiment_id', 'variant']);
    out.push({variant: letterOf(dim, cinema), dimension: dim, slideshowId: sid, description: v.description});
  }
  db.event('experiment', `Test A/B ${id} créé sur ${baseId} : ${out.filter((o) => o.slideshowId).length} variantes`, {ref: id, data: out});
  return {id, variants: out};
}

export interface VariantMetrics {
  variant: string;
  dimension: string;
  slideshowId: string | null;
  publishedAt: string | null;
  hours: number | null;
  views: number;
  engagements: number;
  completion: number | null;
  avgWatch: number | null;
  clicks: number;
  conversions: number;
  normViews: number | null;
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Account baseline: median views of its own videos published in the 30 days before the test. */
export function accountBaseline(db: Db, accountId: string, before = new Date()): number | null {
  const since = new Date(before.getTime() - 30 * 86_400_000).toISOString();
  return median(db.all<{views: number}>("SELECT views FROM posts WHERE is_own = 1 AND account_id = ? AND media_type = 'video' AND views IS NOT NULL AND published_at >= ? AND published_at <= ?", accountId, since, before.toISOString()).map((r) => r.views));
}

export function variantMetrics(db: Db, experimentId: string, now = new Date()): VariantMetrics[] {
  const exp = db.get('SELECT * FROM experiments WHERE id = ?', experimentId);
  if (!exp) throw new Error(`Test inconnu : ${experimentId}`);
  const base = accountBaseline(db, exp.account_id, new Date(exp.created_at));
  return db.all('SELECT * FROM experiment_variants WHERE experiment_id = ? ORDER BY variant', experimentId).map((v) => {
    const p = v.slideshow_id ? db.get<any>('SELECT * FROM posts WHERE is_own = 1 AND slideshow_id = ? ORDER BY views DESC LIMIT 1', v.slideshow_id) : null;
    const sub = v.slideshow_id ? db.get<{sub_id: string}>('SELECT sub_id FROM affiliate_links WHERE slideshow_id = ? AND scope = ?', v.slideshow_id, 'video')?.sub_id : null;
    const aff = (kind: string) => (sub ? db.get<{n: number | null}>('SELECT SUM(quantity) AS n FROM affiliate_events WHERE sub_id = ? AND kind = ?', sub, kind)?.n ?? 0 : 0);
    const views = p?.views ?? 0;
    const hours = p?.published_at ? (now.getTime() - Date.parse(p.published_at)) / 3_600_000 : null;
    return {
      variant: v.variant,
      dimension: v.dimension,
      slideshowId: v.slideshow_id,
      publishedAt: p?.published_at ?? null,
      hours,
      views,
      engagements: (p?.likes ?? 0) + (p?.comments ?? 0) + (p?.shares ?? 0) + (p?.saves ?? 0),
      completion: p?.completion_rate ?? null,
      avgWatch: p?.avg_watch_s ?? null,
      clicks: aff('click'),
      conversions: aff('sale'),
      normViews: base ? views / base : null,
    };
  });
}

/** Draw from Beta(a, b) (Marsaglia–Tsang gamma draws; deterministic with the given generator). */
function gammaDraw(k: number, rand: () => number): number {
  if (k < 1) return gammaDraw(k + 1, rand) * Math.pow(rand(), 1 / k);
  const d = k - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x: number;
    let v: number;
    do {
      const u1 = rand() || 1e-12;
      const u2 = rand();
      x = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = rand();
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

function betaDraw(a: number, b: number, rand: () => number): number {
  const x = gammaDraw(a, rand);
  return x / (x + gammaDraw(b, rand));
}

/** P(each variant has the best rate), successes / trials per variant, uniform prior. */
export function probabilityBest(arms: Array<{successes: number; trials: number}>, draws = 4000, seed = 'ab'): number[] {
  const rand = rng(seed);
  const wins = arms.map(() => 0);
  for (let i = 0; i < draws; i++) {
    let best = -1;
    let bestV = -1;
    arms.forEach((a, j) => {
      const v = betaDraw(1 + a.successes, 1 + Math.max(0, a.trials - a.successes), rand);
      if (v > bestV) (bestV = v), (best = j);
    });
    wins[best]++;
  }
  return wins.map((w) => w / draws);
}

/**
 * Decides when the data allows it: every variant published for `min_hours` and seen `min_views` times. The primary
 * criterion is retention (completion rate) when the network reports it, else engagement per view; a winner needs
 * P(best) ≥ 95 %. After 21 days without a clear winner the test closes as « sans gagnant ».
 */
export function evaluateExperiment(db: Db, experimentId: string, now = new Date()) {
  const exp = db.get('SELECT * FROM experiments WHERE id = ?', experimentId);
  if (!exp) throw new Error(`Test inconnu : ${experimentId}`);
  const m = variantMetrics(db, experimentId, now).filter((x) => x.slideshowId);
  const unpublished = m.filter((x) => !x.publishedAt);
  const young = m.filter((x) => x.hours !== null && x.hours < exp.min_hours);
  const thin = m.filter((x) => x.views < exp.min_views);
  const ready = !unpublished.length && !young.length && !thin.length && m.length >= 2;
  let decision: any = {pret: ready, raison: ready ? null : unpublished.length ? `${unpublished.length} variante(s) pas encore publiée(s)` : young.length ? `attendre ${exp.min_hours} h après la publication de chaque variante` : thin.length ? `pas assez de vues (minimum ${exp.min_views} par variante)` : 'au moins deux variantes publiées sont nécessaires', mesures: m};
  let status = exp.status;
  let winner: string | null = null;
  if (m.length && !unpublished.length && exp.status === 'preparation') status = 'en_cours';
  if (ready) {
    const useCompletion = m.every((x) => x.completion !== null);
    const arms = m.map((x) => (useCompletion ? {successes: Math.round((x.completion ?? 0) * x.views), trials: x.views} : {successes: x.engagements, trials: x.views}));
    const p = probabilityBest(arms, 4000, experimentId);
    const best = p.indexOf(Math.max(...p));
    decision = {...decision, critere: useCompletion ? 'taux de visionnage complet' : 'interactions par vue', probabilites: Object.fromEntries(m.map((x, i) => [x.variant, Math.round(p[i] * 1000) / 1000]))};
    if (p[best] >= 0.95) {
      winner = m[best].variant;
      status = 'gagnant';
      decision.conclusion = `variante ${winner} (${m[best].dimension}) meilleure avec ${Math.round(p[best] * 100)} % de probabilité`;
    } else if (Date.parse(exp.created_at) < now.getTime() - 21 * 86_400_000) {
      status = 'sans_gagnant';
      decision.conclusion = 'pas de différence nette après 21 jours : aucune variante déclarée gagnante';
    } else decision.conclusion = `meilleure probabilité ${Math.round(p[best] * 100)} % (< 95 %) : le test continue`;
  }
  const closed = status === 'gagnant' || status === 'sans_gagnant';
  db.run('UPDATE experiments SET status = ?, winner = ?, decision_json = ?, decided_at = ? WHERE id = ?', status, winner, JSON.stringify(decision), closed ? nowIso() : null, experimentId);
  return {id: experimentId, statut: status, gagnant: winner, ...decision};
}

export function listExperiments(db: Db, accountId?: string) {
  return db.all(`SELECT * FROM experiments ${accountId ? 'WHERE account_id = ?' : ''} ORDER BY created_at DESC`, ...(accountId ? [accountId] : [])).map((e) => ({
    ...e,
    decision: parseJson(e.decision_json, null),
    variantes: db.all('SELECT v.*, s.status AS statut_video FROM experiment_variants v LEFT JOIN slideshows s ON s.id = v.slideshow_id WHERE v.experiment_id = ? ORDER BY v.variant', e.id),
  }));
}

/** Variants still to produce (drafts), oldest test first. */
export function pendingVariants(db: Db, limit = 10): string[] {
  return db
    .all("SELECT v.slideshow_id AS id FROM experiment_variants v JOIN experiments e ON e.id = v.experiment_id JOIN slideshows s ON s.id = v.slideshow_id WHERE e.status = 'preparation' AND s.status = 'draft' ORDER BY e.created_at, v.variant LIMIT ?", limit)
    .map((r) => r.id as string);
}

export function voiceAvailable(db: Db, accountId: string): string {
  return videoSettings(getAccount(db, accountId)).voice.id;
}

import type {Db} from '../core/db.js';
import {nowIso, parseJson} from '../core/util.js';
import {wordCount} from '../core/text.js';
import {durationBucket} from '../analytics/learn.js';
import {BEATS, LEGACY_BEATS, beatOf} from '../video/narrative.js';

/**
 * Video intelligence: one card per analysed video (ours and the competitors' public videos), its categories,
 * eight independent scores and its comparison with five groups of comparable videos.
 *
 * Categories (a video can be in several):
 *   A virale · B forte rétention · C fort engagement · D commerciale · E prometteuse · F faible · G à reproduire
 *     créativement (its mechanisms — never its words or images — can inspire new original concepts).
 * Scores (0–100, or null when the data does not exist — never invented):
 *   hook · rétention · engagement · storytelling · qualité visuelle · qualité audio · conversion · potentiel
 *   commercial. Each score says what it rests on: « mesuré » (platform statistics, our quality checks, affiliate
 *   events) or « estimé » (script / transcript analysis, niche patterns). The global score is the weighted mean of
 *   the scores that exist, with its confidence and the list of what is missing.
 * Comparisons: same account, comparable duration, same platform, same period (±15 days), same category (topic).
 * Nothing here declares a video viral without real statistics, and no score is a promise of virality.
 */

export const CATEGORIES = {
  A: 'Vidéo virale',
  B: 'Forte rétention',
  C: 'Fort engagement',
  D: 'Vidéo commerciale',
  E: 'Vidéo prometteuse',
  F: 'Vidéo faible',
  G: 'À reproduire créativement',
} as const;
export type Category = keyof typeof CATEGORIES;

export const SCORE_NAMES = ['hook', 'retention', 'engagement', 'storytelling', 'visual', 'audio', 'conversion', 'commercial'] as const;
export type ScoreName = (typeof SCORE_NAMES)[number];
export const SCORE_LABEL: Record<ScoreName, string> = {
  hook: 'Hook Score',
  retention: 'Retention Score',
  engagement: 'Engagement Score',
  storytelling: 'Storytelling Score',
  visual: 'Visual Quality Score',
  audio: 'Audio Quality Score',
  conversion: 'Conversion Score',
  commercial: 'Commercial Potential Score',
};
/** Weights of the global score (renormalised over the scores that exist). Measured outcomes weigh most. */
const WEIGHTS: Record<ScoreName, number> = {hook: 0.12, retention: 0.2, engagement: 0.18, storytelling: 0.08, visual: 0.08, audio: 0.06, conversion: 0.18, commercial: 0.1};

export interface Score {
  value: number | null;
  basis: 'mesuré' | 'estimé' | 'absent';
  detail: string;
}

export interface Cohort {
  n: number;
  medianViews: number | null;
  viewsRank: number | null;
  engagementRank: number | null;
  note?: string;
}

export interface VideoCard {
  postId: string;
  own: boolean;
  slideshowId: string | null;
  url: string | null;
  platform: string;
  account: string | null;
  publishedAt: string | null;
  duration: number | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  engagementRate: number | null;
  topic: string | null;
  hook: string | null;
  hookType: string | null;
  structure: string | null;
  editing: string;
  music: string;
  voice: string;
  cta: string | null;
  categories: Category[];
  reasons: Partial<Record<Category, string>>;
  scores: Record<ScoreName, Score>;
  /** Global score: only when at least one real outcome (retention, engagement, conversion) is measured. */
  global: number | null;
  /** Before any statistic: quality of the video from its checks and its script (never a performance figure). */
  prePublication: number | null;
  confidence: number;
  missing: string[];
  cohorts: {compte: Cohort; duree: Cohort; plateforme: Cohort; periode: Cohort; categorie: Cohort};
}

const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const clamp = (x: number, a = 0, b = 100) => Math.max(a, Math.min(b, x));
const r1 = (x: number) => Math.round(x * 10) / 10;

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
/** Share of the group below x (ties count half), 0–1. */
function rank(xs: number[], x: number): number | null {
  if (xs.length < 2) return null;
  let below = 0;
  let eq = 0;
  for (const v of xs) {
    if (v < x) below++;
    else if (v === x) eq++;
  }
  return (below + Math.max(0, eq - 1) / 2) / (xs.length - 1);
}
function quantile(xs: number[], q: number): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))];
}

interface Row {
  id: string;
  is_own: number;
  slideshow_id: string | null;
  platform: string;
  author: string | null;
  account_id: string | null;
  url: string | null;
  published_at: string | null;
  duration_s: number | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  followers: number | null;
  avg_watch_s: number | null;
  completion_rate: number | null;
  hook: string | null;
  hook_type: string | null;
  structure: string | null;
  cta_type: string | null;
  topic: string | null;
  features_json: string | null;
  media_type: string | null;
}

const interactions = (r: Row) => (r.likes ?? 0) + 2 * (r.comments ?? 0) + 3 * (r.shares ?? 0) + 2 * (r.saves ?? 0);
const engRate = (r: Row) => (num(r.views) && r.views! > 0 ? interactions(r) / r.views! : null);

/** Affiliate events attributed to ONE video (its own sub-ID link) — account-level clicks are never given to a video. */
function affiliateOf(db: Db, slideshowId: string | null): {clicks: number | null; leads: number | null; sales: number | null; commissions: number | null; link: boolean} {
  if (!slideshowId) return {clicks: null, leads: null, sales: null, commissions: null, link: false};
  const sub = db.get<{sub_id: string}>("SELECT sub_id FROM affiliate_links WHERE slideshow_id = ? AND scope = 'video'", slideshowId)?.sub_id;
  if (!sub) return {clicks: null, leads: null, sales: null, commissions: null, link: false};
  const agg = (kind: string, field = 'quantity') => db.get<{n: number | null; c: number}>(`SELECT SUM(${field}) AS n, COUNT(*) AS c FROM affiliate_events WHERE sub_id = ? AND kind = ?`, sub, kind);
  const c = agg('click');
  const l = agg('signup');
  const s = agg('sale');
  const m = db.get<{n: number | null; c: number}>("SELECT SUM(amount) AS n, COUNT(*) AS c FROM affiliate_events WHERE sub_id = ? AND kind = 'commission' AND status = 'confirmed'", sub);
  const any = (x?: {n: number | null; c: number}) => (x && x.c > 0 ? x.n ?? 0 : null);
  return {clicks: any(c), leads: any(l), sales: any(s), commissions: any(m), link: true};
}

/** Quality measures of our own video (from its quality-check report), when it was checked. */
function qcOf(db: Db, slideshowId: string | null): any | null {
  if (!slideshowId) return null;
  const v = db.get<{qc_json: string | null}>('SELECT qc_json FROM videos WHERE slideshow_id = ? ORDER BY created_at DESC LIMIT 1', slideshowId);
  const s = db.get<{qc_json: string | null}>('SELECT qc_json FROM slideshows WHERE id = ?', slideshowId);
  return parseJson<any>(v?.qc_json, null) ?? parseJson<any>(s?.qc_json, null);
}

function specOf(db: Db, slideshowId: string | null): any | null {
  if (!slideshowId) return null;
  return parseJson<any>(db.get<{video_json: string | null}>('SELECT video_json FROM slideshows WHERE id = ?', slideshowId)?.video_json, null);
}

/** Niche evidence for a hook type: its shrunk score in the market patterns (competitor data), 0–100. */
function hookTypeEvidence(db: Db, platform: string, hookType: string | null): number | null {
  if (!hookType) return null;
  const p = db.get<{shrunk_score: number | null; n: number}>("SELECT shrunk_score, n FROM patterns WHERE platform = ? AND dimension = 'hook_type' AND value = ?", platform, hookType) ?? db.get<{shrunk_score: number | null; n: number}>("SELECT shrunk_score, n FROM patterns WHERE dimension = 'hook_type' AND value = ? ORDER BY n DESC LIMIT 1", hookType);
  return p?.shrunk_score ?? null;
}

const HOOK_FORMS = /\?|\b(pourquoi|comment|regarde|erreur|faux|avant|après|personne|si tu|tu veux|imagine|secret|piège)\b|\d/i;

function scoreCard(db: Db, r: Row, ctx: {platformEng: number[]; platformRet: number[]}): {scores: Record<ScoreName, Score>; aff: ReturnType<typeof affiliateOf>} {
  const f = parseJson<any>(r.features_json, {});
  const vf = f.video ?? null;
  const spec = specOf(db, r.slideshow_id);
  const qc = qcOf(db, r.slideshow_id);
  const aff = affiliateOf(db, r.slideshow_id);
  const s = {} as Record<ScoreName, Score>;
  const absent = (detail: string): Score => ({value: null, basis: 'absent', detail});

  // HOOK — what is said first: short, a question / problem / contrast / number, and how that hook type does in the niche.
  const hookText = spec?.script?.hook ?? r.hook ?? vf?.firstSentence ?? null;
  if (hookText) {
    const w = wordCount(hookText);
    const form = (w <= 10 ? 40 : w <= 14 ? 25 : 10) + (HOOK_FORMS.test(hookText) ? 30 : 10);
    const niche = hookTypeEvidence(db, r.platform, spec?.script?.hookType ?? r.hook_type);
    const early = vf?.first3sWords ?? null;
    let v = niche !== null ? 0.55 * form * (100 / 70) + 0.45 * niche : form * (100 / 70);
    if (early !== null) v = 0.85 * v + 0.15 * (early >= 3 && early <= 10 ? 100 : 40);
    s.hook = {value: r1(clamp(v)), basis: 'estimé', detail: `${w} mots${niche !== null ? `, type « ${spec?.script?.hookType ?? r.hook_type} » noté ${Math.round(niche)}/100 dans la niche` : ''} (aucune plateforme ne publie la rétention à 3 s)`};
  } else s.hook = absent('accroche inconnue (ni texte ni transcription)');

  // RETENTION — completion rate or watch time / duration (our videos only: never public for competitors).
  const ratio = r.completion_rate ?? (num(r.avg_watch_s) && num(r.duration_s) ? r.avg_watch_s! / r.duration_s! : null);
  if (ratio !== null && (r.views ?? 0) >= 20) {
    const pr = sortedRank(ctx.platformRet, ratio);
    const v = pr !== null ? 0.5 * clamp(ratio * 180) + 0.5 * pr * 100 : clamp(ratio * 180);
    s.retention = {value: r1(v), basis: 'mesuré', detail: `${r.completion_rate !== null ? `${Math.round(r.completion_rate * 1000) / 10} % de vues complètes` : `${r.avg_watch_s} s regardées sur ${r.duration_s} s`}${pr !== null ? `, rang ${Math.round(pr * 100)} % sur la plateforme` : ''}`};
  } else s.retention = absent(r.is_own ? 'statistiques de visionnage pas encore relevées (ou moins de 20 vues)' : 'non public pour les vidéos des autres comptes');

  // ENGAGEMENT — weighted interactions per view, ranked on the platform.
  const er = engRate(r);
  if (er !== null && (r.views ?? 0) >= 20) {
    const pr = sortedRank(ctx.platformEng, er) ?? rank(ctx.platformEng, er);
    s.engagement = {value: r1(pr !== null ? pr * 100 : clamp(er * 1000)), basis: 'mesuré', detail: `${Math.round(er * 10000) / 100} interactions pondérées pour 100 vues${pr !== null ? ` (rang ${Math.round(pr * 100)} % sur ${r.platform})` : ''}`};
  } else s.engagement = absent(num(r.views) === null ? 'vues inconnues' : 'moins de 20 vues');

  // STORYTELLING — our 6-part composition (videos written with the earlier 7 parts are read in the 6), or the
  // narrative signals of a transcript.
  const rawBeats: string[] = spec?.script?.beats ?? [];
  if (rawBeats.length) {
    const beats = new Set(rawBeats.map((b) => beatOf(b)).filter(Boolean) as string[]);
    const have = BEATS.filter((b) => beats.has(b)).length;
    const told = spec?.script?.concept?.story?.kind === 'fictif' ? 'valeur racontée par un personnage fictif' : spec?.script?.concept?.story ? 'valeur racontée par une situation imaginée' : 'valeur expliquée directement';
    const legacy = rawBeats.some((b) => b in LEGACY_BEATS);
    s.storytelling = {value: r1((have / BEATS.length) * 100), basis: 'estimé', detail: `${have}/${BEATS.length} parties de la composition (${told})${legacy ? ', écrite en 7 temps (avant les 6 parties)' : ''}`};
  } else if (spec?.script?.scenes?.length) {
    const roles = new Set<string>(spec.script.scenes.map((x: any) => x.role));
    const v = (roles.has('hook') ? 25 : 0) + (roles.has('story') ? 25 : 0) + (roles.has('twist') || roles.has('compare') ? 15 : 0) + (roles.has('point') ? 15 : 0) + (roles.has('cta') ? 20 : 0);
    s.storytelling = {value: v, basis: 'estimé', detail: 'ancien format (avant la composition en 6 temps)'};
  } else if (vf) {
    const v = 35 * (vf.storytelling ?? 0) + (vf.structure && vf.structure !== 'inconnue' ? 25 : 0) + (vf.conclusion === 'appel' || vf.conclusion === 'question' ? 20 : vf.conclusion === 'chute' ? 15 : 0) + (vf.first3s ? 20 : 0);
    s.storytelling = {value: r1(clamp(v)), basis: 'estimé', detail: `transcription : structure ${vf.structure ?? '?'}, conclusion ${vf.conclusion ?? '?'}`};
  } else s.storytelling = absent('ni script ni transcription');

  // VISUAL QUALITY — our quality check (picture, format, motion); competitors' videos are never downloaded.
  if (qc) {
    const m = qc.measures ?? {};
    let v = 100;
    if (qc.checks?.image === 'échec') v -= 40;
    else if (qc.checks?.image === 'avertissement') v -= 12;
    if (qc.checks?.format === 'échec') v -= 30;
    if (qc.checks?.mouvement === 'échec') v -= 35;
    else if (qc.checks?.mouvement === 'avertissement') v -= 10;
    if (typeof m.plans_par_10s === 'number') v -= m.plans_par_10s < 2.5 ? 15 : 0;
    if (typeof m.part_video === 'number' && typeof m.part_animation === 'number' && m.part_video + m.part_animation < 70) v -= 15;
    if (!spec?.production?.shots) v -= 20; // slide-based edit (before the cinema engine)
    s.visual = {value: clamp(v), basis: 'mesuré', detail: spec?.production?.shots ? `${m.plans ?? '?'} plans, ${m.part_video ?? '?'} % de vidéo, ${m.part_animation ?? '?'} % d’animation, contrôle image « ${qc.checks?.image ?? '?'} »` : 'montage par cartes (ancien moteur)'};
  } else s.visual = absent(r.is_own ? 'vidéo pas encore contrôlée' : 'non mesuré : les vidéos des concurrents ne sont jamais téléchargées');

  // AUDIO QUALITY — loudness, peaks, voice fidelity, silences (our check); competitors: unknown.
  if (qc && qc.measures) {
    const m = qc.measures;
    let v = 100;
    if (typeof m.lufs === 'number') v -= Math.min(30, Math.abs(m.lufs + 14) * 8);
    if (typeof m.crete_dbfs === 'number' && m.crete_dbfs > -1) v -= 10;
    if (typeof m.ecart_voix_script === 'number') v -= Math.min(30, m.ecart_voix_script);
    if (qc.checks?.son === 'échec') v -= 30;
    s.audio = {value: r1(clamp(v)), basis: 'mesuré', detail: `${m.lufs ?? '?'} LUFS, crête ${m.crete_dbfs ?? '?'} dBFS, écart voix/script ${m.ecart_voix_script ?? '?'} %`};
  } else s.audio = absent(r.is_own ? 'vidéo pas encore contrôlée' : 'non mesuré (vidéo non téléchargée)');

  // CONVERSION — clicks / leads / sales of the video's OWN link, per 1 000 views.
  if (aff.link && (aff.clicks !== null || aff.sales !== null)) {
    const per1k = (num(r.views) && r.views! > 0 ? ((aff.clicks ?? 0) / r.views!) * 1000 : null);
    const v = clamp((per1k ?? 0) * 8 + (aff.leads ?? 0) * 10 + (aff.sales ?? 0) * 30);
    s.conversion = {value: r1(v), basis: 'mesuré', detail: `${aff.clicks ?? 0} clic(s), ${aff.leads ?? 0} inscrit(s), ${aff.sales ?? 0} vente(s) sur son propre lien${per1k !== null ? `, ${Math.round(per1k * 10) / 10} clics pour 1 000 vues` : ''}`};
  } else s.conversion = absent(r.is_own ? (aff.link ? 'aucun clic importé pour le lien de cette vidéo' : 'pas de lien propre à cette vidéo (attribution au compte seulement)') : 'données de clics des concurrents inexistantes');

  // COMMERCIAL POTENTIAL — fit with the product: the solution part with verified facts, a call to action, a buyer-intent topic.
  const cta = spec?.script?.cta ?? r.cta_type ?? vf?.ctaType ?? null;
  const productTopic = /tunnel|capture|liste|email|formation|produit|automat|webinaire|systeme|affili|vente|cadeau/i.test(`${spec?.script?.topic ?? r.topic ?? ''} ${hookText ?? ''}`);
  const bridge = (spec?.script?.beats ?? []).some((b: string) => beatOf(b) === 'solution');
  const facts = (spec?.script?.factIds ?? []).length;
  const v = (productTopic ? 40 : 15) + (cta && cta !== 'aucun' ? 25 : 0) + (bridge ? 20 : 0) + (facts ? 15 : 0);
  s.commercial = {value: clamp(v), basis: 'estimé', detail: `${productTopic ? 'sujet proche du produit' : 'sujet éloigné du produit'}, ${cta && cta !== 'aucun' ? 'appel à l’action présent' : 'sans appel à l’action'}${bridge ? ', solution présentée (besoin et produit)' : ''}${facts ? `, ${facts} fait(s) vérifié(s)` : ''}`};
  return {scores: s, aff};
}

/** A comparison group, prepared once: sorted views and engagement rates, median views. */
interface Group {
  views: number[];
  eng: number[];
  median: number | null;
}

function lowerBound(xs: number[], x: number): number {
  let lo = 0;
  let hi = xs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
function upperBound(xs: number[], x: number): number {
  let lo = 0;
  let hi = xs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
/** Rank of x in a sorted group that contains it (ties count half), 0–1. */
function sortedRank(xs: number[], x: number): number | null {
  if (xs.length < 2) return null;
  const below = lowerBound(xs, x);
  const eq = upperBound(xs, x) - below;
  return (below + Math.max(0, eq - 1) / 2) / (xs.length - 1);
}

function makeGroup(list: Row[]): Group {
  const views = list.map((x) => x.views).filter((v): v is number => num(v) !== null).sort((a, b) => a - b);
  const eng = list.map(engRate).filter((x): x is number => x !== null).sort((a, b) => a - b);
  return {views, eng, median: median(views)};
}

function cohort(g: Group | undefined, r: Row): Cohort {
  const n = (g?.views.length ?? 0) - (num(r.views) !== null ? 1 : 0);
  if (!g || n < 2) return {n: Math.max(0, n), medianViews: null, viewsRank: null, engagementRank: null, note: 'pas assez de vidéos comparables'};
  const er = engRate(r);
  return {
    n,
    medianViews: g.median,
    viewsRank: num(r.views) !== null ? Math.round((sortedRank(g.views, r.views!) ?? 0) * 1000) / 1000 : null,
    engagementRank: er !== null && g.eng.length >= 3 ? Math.round((sortedRank(g.eng, er) ?? 0) * 1000) / 1000 : null,
  };
}

export interface ClassifyOptions {
  now?: Date;
  /** Minimum views before a video can be judged (viral, weak…). */
  minViews?: number;
  /** Hours since publication before a video can be judged. */
  minHours?: number;
}

/** Classifies every analysed VIDEO (ours and the competitors'), stores the cards in video_analysis, returns them. */
export function classifyAll(db: Db, o: ClassifyOptions = {}): VideoCard[] {
  const now = o.now ?? new Date();
  // Statistics rows of our published videos are attached to their project first (public link → video).
  try {
    for (const r of db.all("SELECT slideshow_id, permalink FROM schedule WHERE status = 'published' AND permalink IS NOT NULL")) {
      const m = /\/video\/(\d+)/.exec(r.permalink) ?? /[?&]v=([\w-]{6,})/.exec(r.permalink);
      if (m) db.run('UPDATE posts SET slideshow_id = ? WHERE is_own = 1 AND external_id = ? AND slideshow_id IS NULL', r.slideshow_id, m[1]);
    }
  } catch {
    // no schedule table in a bare analysis database
  }
  const minViews = o.minViews ?? 300;
  const minHours = o.minHours ?? 48;
  const rows = db.all<Row>(
    "SELECT id, is_own, slideshow_id, platform, author, account_id, url, published_at, duration_s, views, likes, comments, shares, saves, followers, avg_watch_s, completion_rate, hook, hook_type, structure, cta_type, topic, features_json, media_type FROM posts WHERE media_type = 'video' OR duration_s IS NOT NULL OR slideshow_id IS NOT NULL",
  );
  // Our finished videos that are not out yet (or without statistics): a card too, with what is measurable before
  // publication (quality checks, composition) and the rest marked as missing.
  const linked = new Set(rows.map((r) => r.slideshow_id).filter(Boolean));
  for (const s of db.all("SELECT id, account_id, platform, hook, hook_type, structure, topic, cta FROM slideshows WHERE kind = 'video' AND status IN ('approved', 'scheduled', 'published', 'awaiting_approval')")) {
    if (linked.has(s.id)) continue;
    rows.push({id: `ss:${s.id}`, is_own: 1, slideshow_id: s.id, platform: s.platform, author: null, account_id: s.account_id, url: null, published_at: null, duration_s: db.get<{d: number}>('SELECT duration_s AS d FROM videos WHERE slideshow_id = ? LIMIT 1', s.id)?.d ?? null, views: null, likes: null, comments: null, shares: null, saves: null, followers: null, avg_watch_s: null, completion_rate: null, hook: s.hook, hook_type: s.hook_type, structure: s.structure, cta_type: s.cta, topic: s.topic, features_json: null, media_type: 'video'});
  }
  // Comparison groups, built once (scales to tens of thousands of videos): platform, and within a platform the
  // account, the duration bucket, the month of publication and the topic.
  const accountKey = (x: Row) => (x.is_own ? x.account_id ?? x.author : x.author) ?? '';
  const keys = (x: Row) => ({
    plateforme: x.platform,
    compte: `${x.platform}|${accountKey(x)}`,
    duree: durationBucket(x.duration_s) ? `${x.platform}|${durationBucket(x.duration_s)}` : null,
    periode: x.published_at ? `${x.platform}|${x.published_at.slice(0, 7)}` : null,
    categorie: x.topic ? `${x.platform}|${x.topic}` : null,
  });
  const lists = new Map<string, Row[]>();
  const push = <T>(m: Map<string, T[]>, k: string, v: T) => {
    const a = m.get(k);
    if (a) a.push(v);
    else m.set(k, [v]);
  };
  for (const r of rows) for (const [dim, k] of Object.entries(keys(r))) if (k) push(lists, `${dim}#${k}`, r);
  const groups = new Map<string, Group>([...lists].map(([k, l]) => [k, makeGroup(l)]));
  const retByPlatform = new Map<string, number[]>();
  for (const r of rows) {
    const ret = r.completion_rate ?? (num(r.avg_watch_s) && num(r.duration_s) ? r.avg_watch_s! / r.duration_s! : null);
    if (ret !== null) push(retByPlatform, r.platform, ret);
  }
  for (const v of retByPlatform.values()) v.sort((a, b) => a - b);
  const cards: VideoCard[] = [];
  const store: Array<Record<string, unknown>> = [];
  for (const r of rows) {
    const k = keys(r);
    const g = (dim: string, key: string | null) => (key ? groups.get(`${dim}#${key}`) : undefined);
    const {scores, aff} = scoreCard(db, r, {platformEng: g('plateforme', k.plateforme)?.eng ?? [], platformRet: retByPlatform.get(r.platform) ?? []});
    const t = r.published_at ? Date.parse(r.published_at) : NaN;
    const cohorts = {
      compte: cohort(g('compte', k.compte), r),
      duree: cohort(g('duree', k.duree), r),
      plateforme: cohort(g('plateforme', k.plateforme), r),
      periode: cohort(g('periode', k.periode), r),
      categorie: cohort(g('categorie', k.categorie), r),
    };
    // Global score: weighted mean of the scores that exist.
    let acc = 0;
    let w = 0;
    const missing: string[] = [];
    for (const k of SCORE_NAMES) {
      const sc = scores[k];
      if (sc.value === null) {
        missing.push(`${SCORE_LABEL[k]} : ${sc.detail}`);
        continue;
      }
      const weight = WEIGHTS[k] * (sc.basis === 'mesuré' ? 1 : 0.6);
      acc += weight * sc.value;
      w += weight;
    }
    const measured = SCORE_NAMES.filter((k) => scores[k].basis === 'mesuré').length;
    const evidence = (num(r.views) ?? 0) / ((num(r.views) ?? 0) + 300);
    const confidence = Math.round(Math.min(1, (w / Object.values(WEIGHTS).reduce((a, b) => a + b, 0)) * (0.4 + 0.6 * evidence)) * 100) / 100;
    // No global score without a real outcome: a video not yet seen gets a pre-publication quality note instead.
    const outcome = (['retention', 'engagement', 'conversion'] as ScoreName[]).some((k) => scores[k].value !== null);
    const global = w > 0 && outcome ? r1(acc / w) : null;
    const prePublication = w > 0 && !outcome ? r1(acc / w) : null;
    if (!outcome) missing.unshift('Score global : aucune statistique réelle encore (vues, rétention, clics) — seule la qualité avant publication est notée');
    // Categories.
    const cats: Category[] = [];
    const why: Partial<Record<Category, string>> = {};
    const hours = Number.isFinite(t) ? (now.getTime() - t) / 3_600_000 : null;
    const mature = (r.views ?? 0) >= minViews && hours !== null && hours >= minHours;
    const accMedian = cohorts.compte.medianViews;
    const rel = accMedian && num(r.views) !== null ? r.views! / accMedian : null;
    if (mature && rel !== null && cohorts.compte.n >= 3 && rel >= 3 && (cohorts.plateforme.viewsRank ?? 0) >= 0.75) {
      cats.push('A');
      why.A = `${r.views} vues, ${Math.round(rel * 10) / 10} fois la médiane du compte (${Math.round(accMedian!)})`;
    }
    if (scores.retention.value !== null && (r.views ?? 0) >= 100 && scores.retention.value >= 70) {
      cats.push('B');
      why.B = scores.retention.detail;
    }
    if (scores.engagement.value !== null && (r.views ?? 0) >= 100 && scores.engagement.value >= 75) {
      cats.push('C');
      why.C = scores.engagement.detail;
    }
    if ((aff.clicks ?? 0) > 0 || (aff.leads ?? 0) > 0 || (aff.sales ?? 0) > 0) {
      cats.push('D');
      why.D = scores.conversion.detail;
    }
    const early = hours !== null && (hours < minHours || (r.views ?? 0) < minViews);
    if (early && ((cohorts.compte.viewsRank ?? 0) >= 0.6 || (scores.engagement.value ?? 0) >= 60 || (scores.retention.value ?? 0) >= 60)) {
      cats.push('E');
      why.E = `premiers résultats au-dessus de la moyenne (${r.views ?? 0} vues${hours !== null ? `, ${Math.round(hours)} h` : ''}) : il faut plus de données`;
    }
    if (mature && (cohorts.compte.viewsRank ?? cohorts.plateforme.viewsRank ?? 1) <= 0.25 && (scores.engagement.value ?? 50) <= 35) {
      cats.push('F');
      why.F = `en dessous des vidéos comparables (rang vues ${Math.round((cohorts.compte.viewsRank ?? cohorts.plateforme.viewsRank ?? 0) * 100)} %, engagement ${scores.engagement.value ?? '?'})`;
    }
    if ((cats.includes('A') || cats.includes('B') || cats.includes('C')) && (r.hook_type || scores.storytelling.value !== null)) {
      cats.push('G');
      why.G = `mécanismes réutilisables (accroche ${r.hook_type ?? '?'}, structure ${r.structure ?? '?'}) — jamais ses textes ni ses images`;
    }
    const f = parseJson<any>(r.features_json, {});
    const vf = f.video ?? null;
    const spec = specOf(db, r.slideshow_id);
    const card: VideoCard = {
      postId: r.id,
      own: !!r.is_own,
      slideshowId: r.slideshow_id,
      url: r.url,
      platform: r.platform,
      account: r.is_own ? r.account_id : r.author,
      publishedAt: r.published_at,
      duration: r.duration_s,
      views: r.views,
      likes: r.likes,
      comments: r.comments,
      shares: r.shares,
      saves: r.saves,
      engagementRate: engRate(r) !== null ? Math.round(engRate(r)! * 10000) / 100 : null,
      topic: spec?.script?.topicLabel ?? r.topic,
      hook: spec?.script?.hook ?? r.hook ?? vf?.firstSentence ?? null,
      hookType: spec?.script?.hookType ?? r.hook_type,
      structure: spec?.script?.beats ? ((spec.script.beats as string[]).some((b) => b in LEGACY_BEATS) ? 'composition en 7 temps (ancienne)' : 'composition en 6 temps') : r.structure ?? vf?.structure ?? null,
      editing: spec?.production?.shots ? `${spec.production.shots.length} plans, rythme ${spec.pace ?? 'normal'}, ambiance ${spec.template}` : spec ? 'cartes animées (ancien moteur)' : 'non mesuré (vidéo non téléchargée)',
      music: spec ? `${spec.music?.mood ?? '?'} (musique originale)` : vf?.music?.title ? `${vf.music.original ? 'son original' : 'musique'} : ${vf.music.title}` : 'inconnu',
      voice: spec ? `${spec.voice?.id ?? '?'} (voix de synthèse)` : vf?.wordsPerSecond ? `voix parlée, ${vf.wordsPerSecond} mots/s` : vf?.transcriptWords ? 'voix parlée' : 'inconnu',
      cta: spec?.script?.cta ?? r.cta_type ?? vf?.ctaType ?? null,
      categories: cats,
      reasons: why,
      scores,
      global,
      prePublication,
      confidence,
      missing,
      cohorts,
    };
    cards.push(card);
    store.push({
      post_id: r.id,
      slideshow_id: r.slideshow_id,
      is_own: r.is_own,
      platform: r.platform,
      account: card.account,
      categories_json: JSON.stringify(cats),
      reasons_json: JSON.stringify(why),
      scores_json: JSON.stringify(scores),
      global_score: global,
      confidence,
      measured_scores: measured,
      missing_json: JSON.stringify(missing),
      cohorts_json: JSON.stringify(cohorts),
      card_json: JSON.stringify(card),
      analyzed_at: nowIso(),
    });
  }
  db.tx(() => {
    for (const row of store) db.upsert('video_analysis', row, ['post_id']);
  });
  db.setSetting('classify.at', nowIso());
  return cards;
}

/** Counts per category and the best cards of each, for reports and the dashboard. */
export function categorySummary(cards: VideoCard[]) {
  return (Object.keys(CATEGORIES) as Category[]).map((c) => ({
    categorie: `${c} · ${CATEGORIES[c]}`,
    videos: cards.filter((x) => x.categories.includes(c)).length,
    exemples: cards
      .filter((x) => x.categories.includes(c))
      .sort((a, b) => (b.global ?? 0) - (a.global ?? 0))
      .slice(0, 3)
      .map((x) => ({compte: x.account, plateforme: x.platform, vues: x.views, score: x.global, raison: x.reasons[c], url: x.url})),
  }));
}

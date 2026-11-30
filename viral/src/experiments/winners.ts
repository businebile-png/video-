import type {Db} from '../core/db.js';
import type {AppConfig} from '../core/config.js';
import {nowIso, parseJson} from '../core/util.js';
import {durationBucket} from '../analytics/learn.js';
import type {VideoSpec} from '../video/types.js';

/**
 * Winner detection. A video is never declared a winner on views alone: it is judged on retention (average watch
 * time, completion rate), shares, comments, affiliate clicks, conversions and confirmed commissions, each ranked
 * against the OTHER videos of the same account, and only after a minimum volume of data and observation time.
 *
 *   INSUFFICIENT_DATA  no statistics yet, fewer than 100 views, less than 24 h, or fewer than 4 comparable videos
 *   TESTING            data still accumulating (24–72 h or 100–300 views), inside an A/B test, or average so far
 *   WINNER             performance ≥ 80/100 AND at least two non-view signals in the account's top quarter
 *   HIGH_POTENTIAL     performance ≥ 65/100 AND at least one non-view signal in the top quarter
 *   PROMISING          performance ≥ 50/100
 *   LOW_PERFORMANCE    below comparable videos (performance < 40, or < 50 after 14 days)
 *
 * WINNER and HIGH_POTENTIAL videos enter the winners' library and stay there (their status history is kept).
 */

export const WINNER_STATUSES = ['WINNER', 'HIGH_POTENTIAL', 'PROMISING', 'TESTING', 'LOW_PERFORMANCE', 'INSUFFICIENT_DATA'] as const;
export type WinnerStatus = (typeof WINNER_STATUSES)[number];
export const WINNER_LABEL: Record<WinnerStatus, string> = {
  WINNER: 'Gagnante',
  HIGH_POTENTIAL: 'Fort potentiel',
  PROMISING: 'Prometteuse',
  TESTING: 'En test',
  LOW_PERFORMANCE: 'Performances faibles',
  INSUFFICIENT_DATA: 'Données insuffisantes',
};

export interface WinnerThresholds {
  minViews: number;
  minHours: number;
  matureViews: number;
  matureHours: number;
  minComparable: number;
  settleDays: number;
}
export const DEFAULT_THRESHOLDS: WinnerThresholds = {minViews: 100, minHours: 24, matureViews: 300, matureHours: 72, minComparable: 4, settleDays: 14};

interface Perf {
  id: string;
  account: string;
  views: number;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  avgWatch: number | null;
  completion: number | null;
  duration: number | null;
  publishedAt: string | null;
  clicks: number | null;
  conversions: number | null;
  commissions: number | null;
}

function prank(xs: number[], x: number): number {
  if (xs.length <= 1) return 0.5;
  let below = 0;
  let eq = 0;
  for (const v of xs) {
    if (v < x) below++;
    else if (v === x) eq++;
  }
  return (below + Math.max(0, eq - 1) / 2) / (xs.length - 1);
}
function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Links the statistics rows of our own posts to the machine's videos, through the public link Zernio returned
 * when the video went out (TikTok video id, YouTube watch id). Idempotent.
 */
export function linkOwnPosts(db: Db): number {
  let n = 0;
  for (const r of db.all("SELECT slideshow_id, permalink FROM schedule WHERE status = 'published' AND permalink IS NOT NULL")) {
    const m = /\/video\/(\d+)/.exec(r.permalink) ?? /[?&]v=([\w-]{6,})/.exec(r.permalink) ?? /shorts\/([\w-]{6,})/.exec(r.permalink);
    if (!m) continue;
    n += db.run('UPDATE posts SET slideshow_id = ? WHERE is_own = 1 AND external_id = ? AND (slideshow_id IS NULL OR slideshow_id != ?)', r.slideshow_id, m[1], r.slideshow_id).changes;
  }
  return n;
}

/**
 * Our own videos with statistics, per account: the machine's videos (linked to their project) and the account's
 * other videos (published before the machine, by the studio), which form the comparison group. The machine's
 * published videos without statistics yet are listed too (they are « données insuffisantes »).
 */
export function ownPerformance(db: Db): Perf[] {
  linkOwnPosts(db);
  const rows = db.all(
    `SELECT COALESCE(p.slideshow_id, 'post:' || p.id) AS id, p.account_id AS account, p.views AS views, p.likes, p.comments, p.shares, p.saves,
            p.avg_watch_s AS avgWatch, p.completion_rate AS completion, p.duration_s AS duration, p.published_at AS publishedAt
       FROM posts p
      WHERE p.is_own = 1 AND p.account_id IS NOT NULL AND (p.media_type = 'video' OR p.duration_s IS NOT NULL OR p.slideshow_id IS NOT NULL)`,
  );
  const seen = new Set(rows.map((r) => r.id as string));
  for (const s of db.all("SELECT s.slideshow_id AS id, s.account_id AS account, s.published_at AS publishedAt FROM schedule s JOIN slideshows x ON x.id = s.slideshow_id WHERE s.status = 'published' AND x.kind = 'video'")) {
    if (!seen.has(s.id)) rows.push({id: s.id, account: s.account, views: 0, likes: null, comments: null, shares: null, saves: null, avgWatch: null, completion: null, duration: null, publishedAt: null, noStats: true});
  }
  return rows.map((r) => {
    const sid = String(r.id).startsWith('post:') ? null : r.id;
    const sub = sid ? db.get<{sub_id: string}>("SELECT sub_id FROM affiliate_links WHERE slideshow_id = ? AND scope = 'video'", sid)?.sub_id : undefined;
    const sum = (kinds: string[], field = 'quantity', status?: string) =>
      sub ? db.get<{n: number | null; c: number}>(`SELECT SUM(${field}) AS n, COUNT(*) AS c FROM affiliate_events WHERE sub_id = ? AND kind IN (${kinds.map(() => '?').join(',')})${status ? ' AND status = ?' : ''}`, sub, ...kinds, ...(status ? [status] : [])) : undefined;
    const c = sum(['click']);
    const v = sum(['signup', 'sale']);
    const m = sum(['commission'], 'amount', 'confirmed');
    return {...r, views: r.views ?? 0, clicks: c && c.c ? c.n ?? 0 : null, conversions: v && v.c ? v.n ?? 0 : null, commissions: m && m.c ? m.n ?? 0 : null} as Perf;
  });
}

export interface WinnerDecision {
  video: string;
  account: string;
  status: WinnerStatus;
  performance: number | null;
  signals: Record<string, number | null>;
  topSignals: string[];
  reason: string;
}

export function detectWinners(db: Db, now = new Date(), t: WinnerThresholds = DEFAULT_THRESHOLDS): WinnerDecision[] {
  const perf = ownPerformance(db);
  const inTest = new Set(db.all("SELECT v.slideshow_id AS id FROM experiment_variants v JOIN experiments e ON e.id = v.experiment_id WHERE e.status IN ('preparation', 'en_cours') AND v.slideshow_id IS NOT NULL").map((r) => r.id as string));
  const out: WinnerDecision[] = [];
  const byAccount = new Map<string, Perf[]>();
  for (const p of perf) byAccount.set(p.account, [...(byAccount.get(p.account) ?? []), p]);
  for (const [account, list] of byAccount) {
    const hours = (p: Perf) => (p.publishedAt ? (now.getTime() - Date.parse(p.publishedAt)) / 3_600_000 : null);
    const comparable = list.filter((p) => p.views >= t.minViews && (hours(p) ?? 0) >= t.minHours);
    // Observation adapted to the account: the decision volume is the account's usual reach (between 100 and 300
    // views), and after 14 days a video is judged on what it has.
    const usual = median(comparable.map((p) => p.views)) ?? t.matureViews;
    const matureViews = Math.max(t.minViews, Math.min(t.matureViews, Math.round(usual)));
    const isMature = (p: Perf) => ((hours(p) ?? 0) >= t.matureHours && p.views >= matureViews) || ((hours(p) ?? 0) >= t.settleDays * 24 && p.views >= t.minViews);
    const mature = list.filter(isMature);
    const per = (p: Perf, x: number | null) => (x === null || p.views <= 0 ? null : x / p.views);
    const ret = (p: Perf) => p.completion ?? (p.avgWatch && p.duration ? p.avgWatch / p.duration : null);
    const sig = {
      vues: (p: Perf) => p.views,
      retention: ret,
      visionnage_moyen: (p: Perf) => p.avgWatch,
      visionnage_complet: (p: Perf) => p.completion,
      partages: (p: Perf) => per(p, p.shares),
      commentaires: (p: Perf) => per(p, p.comments),
      clics: (p: Perf) => per(p, p.clicks),
      conversions: (p: Perf) => p.conversions,
      commissions: (p: Perf) => p.commissions,
    } as const;
    const WEIGHT: Record<keyof typeof sig, number> = {vues: 0.15, retention: 0.2, visionnage_moyen: 0.05, visionnage_complet: 0.05, partages: 0.12, commentaires: 0.08, clics: 0.15, conversions: 0.1, commissions: 0.1};
    const pools = Object.fromEntries((Object.keys(sig) as Array<keyof typeof sig>).map((k) => [k, comparable.map((p) => sig[k](p)).filter((x): x is number => x !== null)])) as Record<keyof typeof sig, number[]>;
    for (const p of list) {
      const h = hours(p);
      const signals: Record<string, number | null> = {};
      let acc = 0;
      let w = 0;
      const top: string[] = [];
      for (const k of Object.keys(sig) as Array<keyof typeof sig>) {
        const x = sig[k](p);
        signals[k] = x === null ? null : Math.round(x * 10000) / 10000;
        if (x === null || pools[k].length < 2) continue;
        const r = prank(pools[k], x);
        acc += WEIGHT[k] * r;
        w += WEIGHT[k];
        if (k !== 'vues' && r >= 0.75 && x > 0) top.push(k);
      }
      // Conversions and commissions are absolute: a confirmed sale is a strong signal even without a pool.
      if ((p.conversions ?? 0) > 0 && !top.includes('conversions')) top.push('conversions');
      if ((p.commissions ?? 0) > 0 && !top.includes('commissions')) top.push('commissions');
      const performance = w >= 0.3 ? Math.round((acc / w) * 100) : null;
      let status: WinnerStatus;
      let reason: string;
      if (!p.publishedAt || p.views < t.minViews || (h ?? 0) < t.minHours) {
        status = 'INSUFFICIENT_DATA';
        reason = !p.publishedAt ? 'pas encore de statistiques' : p.views < t.minViews ? `${p.views} vues (minimum ${t.minViews})` : `publiée depuis ${Math.round(h ?? 0)} h (minimum ${t.minHours} h)`;
      } else if (comparable.length < t.minComparable) {
        status = 'INSUFFICIENT_DATA';
        reason = `${comparable.length} vidéo(s) comparable(s) sur ce compte (minimum ${t.minComparable}) : classement pas encore fiable`;
      } else if (performance === null) {
        status = 'INSUFFICIENT_DATA';
        reason = 'trop peu de mesures autres que les vues';
      } else if (inTest.has(p.id) || !isMature(p)) {
        status = 'TESTING';
        reason = inTest.has(p.id) ? `test A/B en cours (performance provisoire ${performance}/100)` : `données en cours (${p.views} vues, ${Math.round(h ?? 0)} h ; décision à ${matureViews} vues et ${t.matureHours} h, ou après ${t.settleDays} jours), performance provisoire ${performance}/100`;
      } else if (performance >= 80 && top.length >= 2) {
        status = 'WINNER';
        reason = `performance ${performance}/100 face aux ${comparable.length} vidéos du compte ; meilleurs signaux : ${top.join(', ')}`;
      } else if (performance >= 65 && top.length >= 1) {
        status = 'HIGH_POTENTIAL';
        reason = `performance ${performance}/100 ; signal fort : ${top.join(', ')}`;
      } else if (performance >= 50) {
        status = 'PROMISING';
        reason = `performance ${performance}/100, au-dessus de la moitié des vidéos du compte${top.length ? ` (${top.join(', ')})` : ''}`;
      } else if (performance < 40 || (h ?? 0) >= t.settleDays * 24) {
        status = 'LOW_PERFORMANCE';
        reason = `performance ${performance}/100, en dessous des vidéos comparables${(h ?? 0) >= t.settleDays * 24 ? ` après ${t.settleDays} jours` : ''}`;
      } else {
        status = 'TESTING';
        reason = `performance ${performance}/100 dans la moyenne : observation jusqu’à ${t.settleDays} jours`;
      }
      if (status === 'WINNER' && !mature.length) status = 'HIGH_POTENTIAL';
      out.push({video: p.id, account, status, performance, signals, topSignals: top, reason});
    }
  }
  // Store, keep the history, feed the library.
  for (const d of out) {
    if (d.video.startsWith('post:')) continue;
    const prev = db.get<{winner_status: string | null; winner_json: string | null}>('SELECT winner_status, winner_json FROM slideshows WHERE id = ?', d.video);
    const hist = parseJson<any>(prev?.winner_json, {}).history ?? [];
    if (prev?.winner_status !== d.status) hist.push({at: nowIso(), status: d.status, performance: d.performance});
    db.run('UPDATE slideshows SET winner_status = ?, winner_json = ? WHERE id = ?', d.status, JSON.stringify({...d, history: hist.slice(-30)}), d.video);
    if (d.status === 'WINNER' || d.status === 'HIGH_POTENTIAL') addToLibrary(db, d);
    else db.run('UPDATE winner_library SET last_status = ?, updated_at = ? WHERE slideshow_id = ?', d.status, nowIso(), d.video);
  }
  db.setSetting('winners.detectedAt', nowIso());
  return out;
}

/** What a winning video is made of: concept, hook, storytelling, structure, sound, visuals, commercial results. */
export function videoTraits(db: Db, slideshowId: string) {
  const s = db.get('SELECT id, account_id, hook, hook_type, structure, topic, template, video_json FROM slideshows WHERE id = ?', slideshowId);
  if (!s) throw new Error(`Vidéo inconnue : ${slideshowId}`);
  const spec = parseJson<VideoSpec & {pace?: string}>(s.video_json, null as any);
  const c = spec?.script?.concept;
  const shots = spec?.production?.shots ?? [];
  return {
    concept: c ? {id: c.id, titre: c.internalTitle, angle: c.angle, mecanismes: c.mechanisms} : {id: null, titre: s.topic, angle: s.structure, mecanismes: []},
    accroche: {type: spec?.script?.hookType ?? s.hook_type, texte: spec?.script?.hook ?? s.hook},
    storytelling: c?.story ? (c.story.kind === 'fictif' ? `personnage fictif (${c.story.name ?? 'exemple'})` : 'situation imaginée') : s.structure,
    structure: spec?.script?.beats ? spec.script.beats.join(' → ') : s.structure,
    ambiance_sonore: {musique: spec?.music?.mood, voix: spec?.voice?.id, intonation: spec?.voice?.intonation},
    visuel: {ambiance: spec?.template, rythme: spec?.pace ?? 'normal', plans: shots.length, animations: shots.filter((x: any) => x.kind === 'graphic').map((x: any) => x.graphic), transitions: [...new Set(shots.map((x: any) => x.transition))]},
    sujet: spec?.script?.topic ?? s.topic,
    duree: durationBucket(spec?.production?.voice?.seconds ?? spec?.duration),
  };
}

function addToLibrary(db: Db, d: WinnerDecision): void {
  const prev = db.get('SELECT * FROM winner_library WHERE slideshow_id = ?', d.video);
  const traits = videoTraits(db, d.video);
  const now = nowIso();
  const hist = parseJson<any[]>(prev?.history_json, []);
  if (!prev || prev.last_status !== d.status) hist.push({at: now, status: d.status, performance: d.performance});
  db.upsert(
    'winner_library',
    {
      slideshow_id: d.video,
      account_id: d.account,
      entered_status: prev?.entered_status ?? d.status,
      entered_at: prev?.entered_at ?? now,
      last_status: d.status,
      score: d.performance,
      traits_json: JSON.stringify(traits),
      metrics_json: JSON.stringify(d.signals),
      history_json: JSON.stringify(hist.slice(-50)),
      replications_json: prev?.replications_json ?? '[]',
      note: d.reason,
      updated_at: now,
    },
    ['slideshow_id'],
  );
}

/** The library: every video that was ever WINNER or HIGH_POTENTIAL (kept even if it later cools down). */
export function winnerLibrary(db: Db, accountId?: string) {
  return db
    .all(`SELECT w.*, s.title, s.hook, s.status AS video_status, v.path, v.poster_path, v.duration_s FROM winner_library w JOIN slideshows s ON s.id = w.slideshow_id LEFT JOIN videos v ON v.slideshow_id = s.id ${accountId ? 'WHERE w.account_id = ?' : ''} ORDER BY w.score DESC`, ...(accountId ? [accountId] : []))
    .map((r) => ({
      ...r,
      traits: parseJson(r.traits_json, {}),
      metrics: parseJson(r.metrics_json, {}),
      history: parseJson(r.history_json, []),
      replications: parseJson(r.replications_json, []),
      variants: db.all('SELECT e.id AS test, e.status, e.winner, v.variant, v.dimension, v.slideshow_id, v.description FROM experiments e JOIN experiment_variants v ON v.experiment_id = e.id WHERE e.base_slideshow_id = ? ORDER BY e.created_at, v.variant', r.slideshow_id),
    }));
}

/**
 * Replication of a winner: new ORIGINAL concepts that reuse its mechanisms (hook kind, angle, structure) on other
 * topics, produced as new videos (drafts the factory or the autopilot finish), each recorded in the library.
 */
export async function replicateWinner(db: Db, cfg: AppConfig, slideshowId: string, quantity = 3): Promise<Array<{video: string; concept: string; reason: string}>> {
  const row = db.get('SELECT account_id, video_json, winner_status FROM slideshows WHERE id = ?', slideshowId);
  if (!row) throw new Error(`Vidéo inconnue : ${slideshowId}`);
  if (!['WINNER', 'HIGH_POTENTIAL'].includes(row.winner_status ?? '')) throw new Error(`${slideshowId} n’est pas gagnante (statut ${row.winner_status ?? 'non classé'}) : rien à répliquer`);
  const spec = parseJson<VideoSpec>(row.video_json, null as any);
  const c = spec?.script?.concept;
  const {pickConcepts, createCinemaProject} = await import('../video/concepts.js');
  const picks = pickConcepts(db, row.account_id, {quantity, duration: spec?.duration ?? 45, inspiredBy: [{id: slideshowId, hookKind: c?.hookKind ?? spec?.script?.hookType, angle: c?.angle, topic: c?.topic ?? spec?.script?.topic}]});
  const made: Array<{video: string; concept: string; reason: string}> = [];
  for (const p of picks) {
    const id = createCinemaProject(db, cfg, row.account_id, p.concept, {duration: spec?.duration, look: spec?.template, mood: spec?.music?.mood});
    made.push({video: id, concept: p.concept.internalTitle, reason: p.reason});
  }
  const lib = db.get('SELECT replications_json FROM winner_library WHERE slideshow_id = ?', slideshowId);
  if (lib) db.run('UPDATE winner_library SET replications_json = ?, updated_at = ? WHERE slideshow_id = ?', JSON.stringify([...parseJson<any[]>(lib.replications_json, []), ...made.map((m) => ({...m, at: nowIso()}))]), nowIso(), slideshowId);
  db.event('winner', `${made.length} nouveau(x) concept(s) inspiré(s) des mécanismes de ${slideshowId}`, {ref: slideshowId, data: made});
  return made;
}

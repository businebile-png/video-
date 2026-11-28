import type {Db} from '../core/db.js';
import {nowIso, parseJson} from '../core/util.js';
import {durationBucket} from '../analytics/learn.js';
import type {VideoSpec} from '../video/types.js';

/**
 * Winner content engine. Every published video of ours is ranked against the OTHER videos of the same account
 * (so a small account is not judged against a big one): views relative to the account, retention, engagement and,
 * when known, affiliate clicks and sales of its own link. Tiers:
 *   en_test · faible · moyenne · prometteuse · elevee · meilleure (best ever of the account)
 * A video stays « en_test » until it has 48 h and 100 views. Nothing here is a promise of virality.
 */

export type Tier = 'en_test' | 'faible' | 'moyenne' | 'prometteuse' | 'elevee' | 'meilleure';
export const TIER_LABEL: Record<Tier, string> = {en_test: 'En test', faible: 'Performances faibles', moyenne: 'Performances moyennes', prometteuse: 'Performances prometteuses', elevee: 'Performances élevées', meilleure: 'Meilleures créations historiques'};

interface Row {
  slideshow_id: string;
  account_id: string;
  views: number;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  completion_rate: number | null;
  avg_watch_s: number | null;
  duration_s: number | null;
  published_at: string | null;
}

/** Percentile rank of x among xs (0–1, ties counted half). */
function prank(xs: number[], x: number): number {
  if (xs.length <= 1) return 0.5;
  let below = 0;
  let equal = 0;
  for (const v of xs) {
    if (v < x) below++;
    else if (v === x) equal++;
  }
  return (below + (equal - 1) / 2) / (xs.length - 1);
}

export function classifyVideos(db: Db, now = new Date()): Array<{video: string; compte: string; palier: Tier; score: number | null; raison: string}> {
  const rows = db.all<Row>(
    `SELECT p.slideshow_id, p.account_id, MAX(p.views) AS views, p.likes, p.comments, p.shares, p.saves, p.completion_rate, p.avg_watch_s, p.duration_s, MIN(p.published_at) AS published_at
       FROM posts p JOIN slideshows s ON s.id = p.slideshow_id
      WHERE p.is_own = 1 AND s.kind = 'video' AND p.views IS NOT NULL
      GROUP BY p.slideshow_id`,
  );
  const clicksOf = (id: string) => {
    const sub = db.get<{sub_id: string}>("SELECT sub_id FROM affiliate_links WHERE slideshow_id = ? AND scope = 'video'", id)?.sub_id;
    if (!sub) return null;
    return db.get<{n: number | null}>("SELECT SUM(quantity) AS n FROM affiliate_events WHERE sub_id = ? AND kind IN ('click')", sub)?.n ?? null;
  };
  const out: Array<{video: string; compte: string; palier: Tier; score: number | null; raison: string}> = [];
  const byAccount = new Map<string, Row[]>();
  for (const r of rows) byAccount.set(r.account_id, [...(byAccount.get(r.account_id) ?? []), r]);
  for (const [account, list] of byAccount) {
    const mature = list.filter((r) => r.views >= 100 && r.published_at && now.getTime() - Date.parse(r.published_at) >= 48 * 3_600_000);
    const eng = (r: Row) => ((r.likes ?? 0) + (r.comments ?? 0) + (r.shares ?? 0) + (r.saves ?? 0)) / Math.max(1, r.views);
    const ret = (r: Row) => r.completion_rate ?? (r.avg_watch_s && r.duration_s ? r.avg_watch_s / r.duration_s : null);
    const views = mature.map((r) => r.views);
    const engs = mature.map(eng);
    const rets = mature.map(ret).filter((x): x is number => x !== null);
    const scored = mature.map((r) => {
      const rv = prank(views, r.views);
      const re = prank(engs, eng(r));
      const rr = ret(r) !== null && rets.length > 1 ? prank(rets, ret(r)!) : null;
      const c = clicksOf(r.slideshow_id);
      // Retention weighs most for short videos; affiliate clicks, when the video's own link was used, add a bonus.
      const score = Math.round(100 * (rr === null ? 0.6 * rv + 0.4 * re : 0.35 * rv + 0.4 * rr + 0.25 * re)) + (c ? Math.min(10, c) : 0);
      return {r, score: Math.min(100, score)};
    });
    const best = new Set([...scored].filter((s) => now.getTime() - Date.parse(s.r.published_at!) >= 7 * 86_400_000).sort((a, b) => b.score - a.score).slice(0, mature.length >= 6 ? 3 : 0).map((s) => s.r.slideshow_id));
    for (const r of list) {
      const s = scored.find((x) => x.r.slideshow_id === r.slideshow_id);
      let tier: Tier;
      let why: string;
      if (!s) {
        tier = 'en_test';
        why = r.views < 100 ? `${r.views} vues (minimum 100)` : 'publiée depuis moins de 48 h';
      } else if (mature.length < 4) {
        tier = 'en_test';
        why = `seulement ${mature.length} vidéos mûres sur ce compte : comparaison pas encore fiable`;
      } else {
        tier = best.has(r.slideshow_id) ? 'meilleure' : s.score >= 80 ? 'elevee' : s.score >= 60 ? 'prometteuse' : s.score >= 35 ? 'moyenne' : 'faible';
        why = `score ${s.score}/100 face aux ${mature.length} vidéos du compte`;
      }
      db.run('UPDATE slideshows SET perf_tier = ?, perf_score = ?, updated_at = updated_at WHERE id = ?', tier, s?.score ?? null, r.slideshow_id);
      out.push({video: r.slideshow_id, compte: account, palier: tier, score: s?.score ?? null, raison: why});
    }
  }
  db.setSetting('tiers.classifiedAt', nowIso());
  return out;
}

/** What a strong video is made of (hook, storytelling, edit, music, voice, length): kept to make NEW videos. */
export function winnerTraits(db: Db, slideshowId: string) {
  const s = db.get('SELECT id, account_id, hook, hook_type, structure, topic, template, video_json, perf_tier, perf_score FROM slideshows WHERE id = ?', slideshowId);
  if (!s) throw new Error(`Vidéo inconnue : ${slideshowId}`);
  const spec = parseJson<VideoSpec>(s.video_json, null as any);
  return {
    video: s.id,
    compte: s.account_id,
    palier: s.perf_tier,
    score: s.perf_score,
    accroche: {type: s.hook_type, texte: s.hook},
    storytelling: s.structure,
    sujet: s.topic,
    format: spec?.format,
    duree: durationBucket(spec?.production?.voice?.seconds ?? spec?.duration),
    montage: {modele: spec?.template ?? s.template, transitions: spec?.transitions, visuels: spec?.visuals, sous_titres: spec?.captions?.style},
    musique: spec?.music?.mood,
    voix: spec?.voice?.id,
  };
}

/** Best videos (élevée / meilleure), freshest first: the base of the next original variants. */
export function winners(db: Db, accountId?: string, limit = 10) {
  return db
    .all(`SELECT id FROM slideshows WHERE kind = 'video' AND perf_tier IN ('elevee', 'meilleure') ${accountId ? 'AND account_id = ?' : ''} ORDER BY perf_score DESC, updated_at DESC LIMIT ?`, ...(accountId ? [accountId, limit] : [limit]))
    .map((r) => winnerTraits(db, r.id));
}

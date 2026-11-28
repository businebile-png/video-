import type {Db} from '../core/db.js';
import {getAccount} from '../core/accounts.js';
import {id as newId, nowIso, parseJson} from '../core/util.js';
import {affiliateReport} from './affiliate.js';

/**
 * Campaigns: a goal (sales, clicks, views, followers), a content category, the accounts concerned and the videos
 * attached to it. Their results are the real figures of their videos (statistics, affiliate events), nothing else.
 */

export const CONTENT_CATEGORIES = ['educatif', 'decouverte', 'probleme', 'demonstration', 'comparatif', 'explicatif', 'conversion'] as const;
export type ContentCategory = (typeof CONTENT_CATEGORIES)[number];
export const OBJECTIVES = ['ventes', 'clics', 'vues', 'abonnes'] as const;

export function createCampaign(db: Db, c: {name: string; objective: string; category?: string; accounts?: string[]; startsAt?: string; endsAt?: string; budgetEur?: number; notes?: string}): string {
  if (!c.name?.trim()) throw new Error('Nom de campagne obligatoire');
  if (!(OBJECTIVES as readonly string[]).includes(c.objective)) throw new Error(`Objectif inconnu « ${c.objective} » (${OBJECTIVES.join(', ')})`);
  if (c.category && !(CONTENT_CATEGORIES as readonly string[]).includes(c.category)) throw new Error(`Catégorie inconnue « ${c.category} » (${CONTENT_CATEGORIES.join(', ')})`);
  for (const a of c.accounts ?? []) getAccount(db, a);
  const id = newId('cmp');
  db.upsert('campaigns', {id, name: c.name.trim(), objective: c.objective, category: c.category ?? null, accounts_json: JSON.stringify(c.accounts ?? []), destination: null, starts_at: c.startsAt ?? null, ends_at: c.endsAt ?? null, budget_eur: c.budgetEur ?? null, status: 'active', notes: c.notes ?? null, created_at: nowIso(), updated_at: nowIso()});
  db.event('campaign', `Campagne créée : ${c.name}`, {ref: id});
  return id;
}

export function assignToCampaign(db: Db, campaignId: string, slideshowIds: string[], category?: string): number {
  const c = db.get('SELECT id, category FROM campaigns WHERE id = ?', campaignId);
  if (!c) throw new Error(`Campagne inconnue : ${campaignId}`);
  let n = 0;
  for (const id of slideshowIds) {
    n += db.run('UPDATE slideshows SET campaign_id = ?, content_category = COALESCE(?, content_category), updated_at = ? WHERE id = ?', campaignId, category ?? c.category ?? null, nowIso(), id).changes;
    db.run('UPDATE affiliate_links SET campaign_id = ? WHERE slideshow_id = ?', campaignId, id);
  }
  return n;
}

/** Each campaign with its videos and their real results (views from statistics, affiliate figures from events). */
export function campaignBoard(db: Db) {
  const aff = affiliateReport(db);
  return db.all('SELECT * FROM campaigns ORDER BY created_at DESC').map((c) => {
    const videos = db.all("SELECT s.id, s.account_id, s.hook, s.status, s.perf_tier, s.content_category, (SELECT MAX(p.views) FROM posts p WHERE p.is_own = 1 AND p.slideshow_id = s.id) AS views FROM slideshows s WHERE s.campaign_id = ? ORDER BY s.created_at", c.id);
    const views = videos.reduce((t, v) => t + (v.views ?? 0), 0);
    return {...c, comptes: parseJson<string[]>(c.accounts_json, []), videos, vues: videos.some((v) => v.views !== null) ? views : null, affiliation: aff.par_campagne[c.id] ?? null};
  });
}

/** Content categories (strategy) of the videos, with their real average views: which kind attracts buyers. */
export function categoryBoard(db: Db) {
  const aff = affiliateReport(db);
  const rows = db.all("SELECT COALESCE(s.content_category, 'non classée') AS cat, s.id, (SELECT MAX(p.views) FROM posts p WHERE p.is_own = 1 AND p.slideshow_id = s.id) AS views FROM slideshows s WHERE s.kind = 'video'");
  const by = new Map<string, {videos: number; vues: number; avecVues: number; ventes: number; clics: number}>();
  for (const r of rows) {
    const b = by.get(r.cat) ?? {videos: 0, vues: 0, avecVues: 0, ventes: 0, clics: 0};
    b.videos++;
    if (r.views !== null) (b.vues += r.views), b.avecVues++;
    const a = aff.par_video[r.id];
    if (a) (b.ventes += a.ventes), (b.clics += a.clics);
    by.set(r.cat, b);
  }
  return [...by].map(([categorie, b]) => ({categorie, videos: b.videos, vues_moyennes: b.avecVues ? Math.round(b.vues / b.avecVues) : null, clics_attribues: b.clics, ventes_attribuees: b.ventes}));
}

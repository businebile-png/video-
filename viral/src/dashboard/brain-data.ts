import type {Db} from '../core/db.js';
import type {AppConfig} from '../core/config.js';
import {autopilot, budgetLeft, spent, stopState} from '../core/control.js';
import {parseJson} from '../core/util.js';
import {agentBoard} from '../brain/journal.js';
import {affiliateReport, linksOf} from '../affiliate/affiliate.js';
import {campaignBoard, categoryBoard, CONTENT_CATEGORIES, OBJECTIVES} from '../affiliate/campaigns.js';
import {listExperiments} from '../experiments/ab.js';
import {TIER_LABEL, winners} from '../experiments/tiers.js';
import {loadTrends} from '../intel/trends.js';
import {AiRouter} from '../ai/router.js';
import {loadMedia} from '../video/media.js';
import {aiVideoProviders} from '../video/aigen.js';

/** Data of the pages added for the autopilot, affiliation, campaigns, A/B tests, winners, trends and AI models. */

export function brainPage(db: Db) {
  return {
    stop: stopState(db),
    autopilote: autopilot(db),
    depenses: spent(db),
    budget_restant: budgetLeft(db),
    dernier_passage: db.setting<string | null>('brain.lastTick', null),
    agents: agentBoard(db),
    journal: db.all('SELECT agent, started_at, finished_at, status, summary_json, error FROM agent_runs ORDER BY id DESC LIMIT 40').map((r) => ({...r, resume: parseJson(r.summary_json, null)})),
  };
}

export function affiliatePage(db: Db) {
  const rep = affiliateReport(db);
  return {
    liens_bio: linksOf(db, {scope: 'account'}),
    liens_videos: db.all("SELECT l.sub_id, l.slideshow_id, l.account_id, l.placement, s.hook FROM affiliate_links l LEFT JOIN slideshows s ON s.id = l.slideshow_id WHERE l.scope = 'video' ORDER BY l.created_at DESC LIMIT 60"),
    rapport: rep,
    evenements: db.all('SELECT * FROM affiliate_events ORDER BY day DESC, created_at DESC LIMIT 80'),
    regles: [
      'Un filleul n’existe que s’il crée un compte gratuit Systeme.io par ton lien (contrat d’affiliation).',
      'Une commission n’est acquise qu’après 30 jours sans remboursement ; tes propres achats ne comptent pas.',
      'Les clics, inscriptions, ventes et commissions viennent de ton tableau de bord affilié (pas d’API publique pour les affiliés) : importe-les ou saisis-les ici.',
      'Le sub-ID (&sub=…) sépare les chiffres par compte dans ton tableau de bord Systeme.io. Mets le lien de chaque compte dans sa bio.',
    ],
  };
}

export function campaignsPage(db: Db) {
  return {campagnes: campaignBoard(db), categories: categoryBoard(db), objectifs: OBJECTIVES, types: CONTENT_CATEGORIES};
}

export function experimentsPage(db: Db) {
  return {tests: listExperiments(db)};
}

export function winnersPage(db: Db) {
  const tiers = db.all("SELECT COALESCE(perf_tier, 'non classée') AS tier, COUNT(*) AS n FROM slideshows WHERE kind = 'video' AND status IN ('scheduled', 'published') GROUP BY 1");
  return {
    paliers: tiers.map((t) => ({palier: t.tier, libelle: (TIER_LABEL as any)[t.tier] ?? 'Pas encore classée', videos: t.n})),
    gagnantes: winners(db, undefined, 20),
    classees: db.all("SELECT s.id, s.account_id, s.hook, s.perf_tier, s.perf_score, (SELECT MAX(views) FROM posts p WHERE p.is_own = 1 AND p.slideshow_id = s.id) AS views FROM slideshows s WHERE s.kind = 'video' AND s.perf_tier IS NOT NULL ORDER BY s.perf_score DESC NULLS LAST LIMIT 50"),
    classe_le: db.setting<string | null>('tiers.classifiedAt', null),
  };
}

export function trendsPage(db: Db) {
  return {tendances: loadTrends(db, 60)};
}

export async function modelsPage(db: Db, cfg: AppConfig) {
  const router = new AiRouter(db, cfg);
  return {
    texte: router.status(),
    voix: loadMedia().voices.map((v) => ({id: v.id, voix: v.label, moteur: v.engine, langue: v.language, genre: v.gender, licence: v.license, commercial: (v as any).commercial ?? null})),
    video: aiVideoProviders(),
  };
}

/** Extra figures for the overview: real affiliate totals, best campaigns, best videos. */
export function overviewExtra(db: Db) {
  const rep = affiliateReport(db);
  const camps = campaignBoard(db)
    .filter((c) => c.affiliation || c.vues !== null)
    .sort((a, b) => (b.affiliation?.ventes ?? 0) - (a.affiliation?.ventes ?? 0) || (b.vues ?? 0) - (a.vues ?? 0))
    .slice(0, 5);
  const videos = db.all("SELECT s.id, s.account_id, s.hook, s.perf_tier, s.perf_score, (SELECT MAX(views) FROM posts p WHERE p.is_own = 1 AND p.slideshow_id = s.id) AS views FROM slideshows s WHERE s.kind = 'video' AND s.status IN ('scheduled', 'published') ORDER BY COALESCE(s.perf_score, -1) DESC, views DESC LIMIT 5");
  const vstat = Object.fromEntries(db.all("SELECT status, COUNT(*) AS n FROM slideshows WHERE kind = 'video' GROUP BY status").map((r) => [r.status, r.n]));
  return {
    stop: stopState(db),
    autopilote: autopilot(db).enabled,
    videos: {generees: Object.values(vstat).reduce((a: number, b) => a + (b as number), 0), publiees: db.get<{n: number}>("SELECT COUNT(*) AS n FROM schedule h JOIN slideshows s ON s.id = h.slideshow_id WHERE s.kind = 'video' AND h.status = 'published'")!.n, en_attente: (vstat.draft ?? 0) + (vstat.approved ?? 0) + (vstat.scheduled ?? 0)},
    affiliation: rep.total,
    sources: rep.sources,
    meilleures_campagnes: camps,
    meilleures_videos: videos,
  };
}

/** Video library: every finished video with its status, tier, real views and its tracking identifier. */
export function libraryPage(db: Db) {
  return {
    videos: db.all(
      `SELECT s.id, s.account_id, s.platform, s.hook, s.status, s.perf_tier, s.perf_score, s.qc_score, s.campaign_id, s.content_category, s.parent_id, s.created_at,
              (SELECT MAX(p.views) FROM posts p WHERE p.is_own = 1 AND p.slideshow_id = s.id) AS views,
              (SELECT l.sub_id FROM affiliate_links l WHERE l.slideshow_id = s.id AND l.scope = 'video') AS sub_id,
              (SELECT h.scheduled_for FROM schedule h WHERE h.slideshow_id = s.id AND h.status != 'cancelled' ORDER BY h.scheduled_for LIMIT 1) AS creneau,
              (SELECT h.permalink FROM schedule h WHERE h.slideshow_id = s.id AND h.permalink IS NOT NULL LIMIT 1) AS lien
         FROM slideshows s WHERE s.kind = 'video' AND s.status IN ('approved', 'scheduled', 'published') ORDER BY s.created_at DESC LIMIT 300`,
    ),
  };
}

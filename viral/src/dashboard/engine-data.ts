import fs from 'node:fs';
import path from 'node:path';
import type {Db} from '../core/db.js';
import type {AppConfig} from '../core/config.js';
import {PATHS} from '../core/paths.js';
import {parseJson} from '../core/util.js';
import {autopilot, generations} from '../core/control.js';
import {openAlerts} from '../core/alerts.js';
import {commercialLedger, commercialRanking, rankings} from '../affiliate/rankings.js';
import {winnerLibrary, WINNER_LABEL} from '../experiments/winners.js';
import {partName} from '../video/narrative.js';

/**
 * Data of the engine's dashboard pages: the three rankings (general, commercial, creative) with the six commercial
 * rankings, the winners' library (player, script, storyboard, statistics, history, variants, test results) and
 * the engine page (composition, engines, autopilot steps and caps, alerts).
 */

const mediaUrl = (rel: string | null | undefined) => {
  if (!rel) return null;
  const abs = path.join(PATHS.var, rel);
  return fs.existsSync(abs) ? `/media/${rel.split(path.sep).map(encodeURIComponent).join('/')}` : null;
};

function cardOf(db: Db, slideshowId: string): any | null {
  const r = db.get('SELECT card_json FROM video_analysis WHERE slideshow_id = ? ORDER BY analyzed_at DESC LIMIT 1', slideshowId);
  return parseJson<any>(r?.card_json, null);
}

/** Montage score of a cinema video, from its quality measures (shots per 10 s, share of moving pictures). */
function editScore(qc: any, spec: any): number | null {
  const m = qc?.measures;
  if (!spec?.production?.shots) return spec ? 30 : null;
  if (!m || typeof m.plans_par_10s !== 'number') return null;
  return Math.round(Math.min(1, m.plans_par_10s / 3) * 50 + Math.min(100, (m.part_video ?? 0) + (m.part_animation ?? 0)) * 0.5);
}

export function rankingsPage(db: Db, cfg: AppConfig) {
  const ledger = commercialLedger(db, cfg);
  const rows = db.all("SELECT s.id, s.hook, s.title, s.account_id, s.platform, s.status, s.winner_status, s.video_json, v.qc_json FROM slideshows s LEFT JOIN videos v ON v.slideshow_id = s.id WHERE s.kind = 'video' AND s.status IN ('approved', 'scheduled', 'published', 'awaiting_approval')");
  const general = rows
    .map((s) => {
      const c = cardOf(db, s.id);
      const l = ledger.find((x) => x.video === s.id);
      return {
        video: s.id,
        nom: s.hook ?? s.title,
        compte: s.account_id,
        plateforme: s.platform,
        vues: l?.vues ?? null,
        retention: l?.retention ?? null,
        engagement: l?.engagement ?? null,
        clics: l?.clics ?? null,
        conversions: l && (l.ventes !== null || l.inscriptions !== null) ? (l.ventes ?? 0) + (l.inscriptions ?? 0) : null,
        score: c?.global ?? null,
        qualite_avant_publication: c?.prePublication ?? null,
        confiance: c?.confidence ?? null,
        statut: s.winner_status ? `${s.winner_status} (${WINNER_LABEL[s.winner_status as keyof typeof WINNER_LABEL] ?? ''})` : s.status,
        categories: c?.categories ?? [],
      };
    })
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || (b.vues ?? -1) - (a.vues ?? -1))
    .map((x, i) => ({position: i + 1, ...x}));
  const creatif = rows
    .map((s) => {
      const c = cardOf(db, s.id);
      const spec = parseJson<any>(s.video_json, null);
      const qc = parseJson<any>(s.qc_json, null);
      const sc = c?.scores ?? {};
      const v = (k: string) => sc[k]?.value ?? null;
      const montage = editScore(qc, spec);
      const parts = [v('hook'), v('storytelling'), v('visual'), v('audio'), montage, v('retention')].filter((x): x is number => x !== null);
      return {video: s.id, nom: s.hook ?? s.title, compte: s.account_id, moteur: spec?.format === 'cinema' ? ((spec?.script?.beats ?? []).some((b: string) => ['story', 'payoff', 'bridge'].includes(b)) ? 'cinéma 7 temps (ancien)' : 'cinéma 6 temps') : 'ancien (cartes)', hook: v('hook'), storytelling: v('storytelling'), visuel: v('visual'), audio: v('audio'), montage, retention: v('retention'), moyenne: parts.length ? Math.round(parts.reduce((a, b) => a + b, 0) / parts.length) : null};
    })
    .sort((a, b) => (b.moyenne ?? -1) - (a.moyenne ?? -1))
    .map((x, i) => ({position: i + 1, ...x}));
  return {
    general,
    commercial: commercialRanking(ledger).slice(0, 50),
    six: rankings(ledger, 10),
    creatif,
    note: 'Les vues, la rétention et l’engagement viennent des statistiques réelles des réseaux ; les clics, ventes et commissions seulement des données affiliées importées (sinon « — », jamais 0). Les scores « estimés » (accroche, storytelling) sont signalés comme tels dans la fiche de chaque vidéo.',
  };
}

export function winnersLibraryPage(db: Db) {
  const lib = winnerLibrary(db).map((w: any) => {
    const spec = parseJson<any>(db.get('SELECT video_json FROM slideshows WHERE id = ?', w.slideshow_id)?.video_json, null);
    const posts = db.all('SELECT platform, url, published_at, views, likes, comments, shares, saves, avg_watch_s, completion_rate FROM posts WHERE is_own = 1 AND slideshow_id = ?', w.slideshow_id);
    return {
      video: w.slideshow_id,
      compte: w.account_id,
      titre: w.hook ?? w.title,
      entree: {statut: w.entered_status, le: w.entered_at},
      statut: w.last_status,
      score: w.score,
      lecteur: mediaUrl(w.path),
      affiche: mediaUrl(w.poster_path),
      script: (spec?.script?.scenes ?? []).map((s: any) => ({partie: s.beat ? partName(s.beat, s.part) : s.role, narration: s.narration})),
      storyboard: spec?.script?.storyboard ?? null,
      caracteristiques: w.traits,
      statistiques: {mesures: w.metrics, publications: posts},
      historique: w.history,
      variantes: w.variants,
      tests: db.all('SELECT id, status, winner, decision_json, created_at, decided_at FROM experiments WHERE base_slideshow_id = ?', w.slideshow_id).map((e) => ({...e, decision: parseJson(e.decision_json, null), decision_json: undefined})),
      replications: w.replications,
      raison: w.note,
    };
  });
  return {
    bibliotheque: lib,
    statuts: db.all('SELECT winner_status AS statut, COUNT(*) AS n FROM slideshows WHERE winner_status IS NOT NULL GROUP BY winner_status'),
    regle: 'Gagnante : performance ≥ 80/100 face aux vidéos du même compte ET au moins deux signaux autres que les vues dans le meilleur quart (rétention, partages, commentaires, clics, conversions, commissions), après un volume minimum de vues et 72 h. Les vidéos gagnantes restent dans la bibliothèque même si elles redescendent.',
  };
}

export async function enginePage(db: Db) {
  const {compositionGuide, HOOK_LABEL, allConcepts} = await import('../video/narrative.js');
  const {engineStatus} = await import('../engine/engines.js');
  const {AUTOPILOT_STEPS} = await import('../brain/brain.js');
  const {currentOpportunities} = await import('../engine/opportunities.js');
  const ap = autopilot(db);
  const g = generations(db);
  const all = allConcepts('tableau', 45);
  return {
    composition: compositionGuide(),
    accroches: Object.values(HOOK_LABEL),
    concepts_disponibles: all.length,
    moteurs: await engineStatus(db, {live: false}),
    autopilote: {
      etapes: AUTOPILOT_STEPS,
      actif: ap.enabled,
      reglages: ap,
      generations: {aujourd_hui: g.day, ce_mois: g.month, plafond_jour: ap.maxGenerationsPerDay, plafond_mois: ap.maxGenerationsPerMonth},
    },
    opportunites: currentOpportunities(db),
    alertes: openAlerts(db, 30),
    categories: db.all('SELECT categories_json FROM video_analysis').reduce((m: Record<string, number>, r) => {
      for (const c of parseJson<string[]>(r.categories_json, [])) m[c] = (m[c] ?? 0) + 1;
      return m;
    }, {}),
    analysees: db.get<{n: number; own: number}>('SELECT COUNT(*) AS n, SUM(is_own) AS own FROM video_analysis'),
  };
}

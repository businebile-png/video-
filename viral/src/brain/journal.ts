import type {Db} from '../core/db.js';
import {nowIso} from '../core/util.js';
import {raiseAlert} from '../core/alerts.js';

/**
 * The twelve agents of the machine. Each one has a defined role and writes what it did in the shared journal
 * (table agent_runs), next to the data it produced in the common database. The central brain reads that journal
 * to decide what comes next.
 */

export interface AgentDef {
  id: AgentId;
  nom: string;
  role: string;
  entrees: string;
  sorties: string;
}

export type AgentId =
  | 'competitor-research'
  | 'viral-trend'
  | 'script-writer'
  | 'video-director'
  | 'voice-generation'
  | 'music-selection'
  | 'video-editor'
  | 'quality-control'
  | 'affiliate-marketing'
  | 'publishing'
  | 'analytics'
  | 'optimization';

export const AGENTS: AgentDef[] = [
  {id: 'competitor-research', nom: 'Competitor Research Agent', role: 'Collecte les publications publiques de la niche (sources autorisées, exports des connecteurs) et les analyse.', entrees: 'exports Firecrawl / ScrapeCreators, Metricool, Zernio déposés dans var/imports', sorties: 'table posts (concurrents), motifs du marché'},
  {id: 'viral-trend', nom: 'Viral Trend Agent', role: 'Repère les sujets, accroches et formats qui montent dans la niche.', entrees: 'posts des 120 derniers jours', sorties: 'table trends'},
  {id: 'script-writer', nom: 'Script Writer Agent', role: 'Écrit le script original (accroche, scènes, appel à l’action) à partir de faits vérifiés uniquement.', entrees: 'bibliothèque vérifiée, faits Systeme.io, apprentissage', sorties: 'projet vidéo (slideshows.video_json)'},
  {id: 'video-director', nom: 'Video Director Agent', role: 'Choisit format, durée, plans, visuels sous licence et mouvements de caméra.', entrees: 'script, formats, banques d’images', sorties: 'plans et visuels du projet'},
  {id: 'voice-generation', nom: 'Voice Generation Agent', role: 'Produit la narration (voix locales ou payantes autorisées), la réécoute et la recale mot à mot.', entrees: 'narration du script, identité vocale du compte', sorties: 'voice.wav, minutage des mots'},
  {id: 'music-selection', nom: 'Music Selection Agent', role: 'Choisit ou compose la musique selon l’ambiance, avec droits vérifiés, et place les effets sonores.', entrees: 'ambiance, frise du montage', sorties: 'music.wav, effets'},
  {id: 'video-editor', nom: 'Video Editor Agent', role: 'Monte la vidéo (scènes 3D, transitions, sous-titres animés, mixage −14 LUFS) et exporte le MP4.', entrees: 'voix, visuels, musique', sorties: 'video.mp4 (9:16, 1:1, 16:9)'},
  {id: 'quality-control', nom: 'Quality Control Agent', role: 'Vérifie que la vidéo est réellement finie et publiable : fichier, durée, son, sous-titres, droits, mention.', entrees: 'MP4, script, licences', sorties: 'rapport de contrôle, statut approuvé ou refusé'},
  {id: 'affiliate-marketing', nom: 'Affiliate Marketing Agent', role: 'Crée les liens affiliés suivis (sub-ID par compte et par vidéo) et rassemble clics, inscriptions, ventes et commissions réels.', entrees: 'lien Systeme.io, tableau de bord affilié, liens suivis', sorties: 'tables affiliate_links et affiliate_events'},
  {id: 'publishing', nom: 'Publishing Agent', role: 'Programme et confie les vidéos aux réseaux dans les limites de chaque compte (Zernio, Metricool, Meta) ou prépare un paquet manuel.', entrees: 'vidéos approuvées, calendrier, limites', sorties: 'table schedule, posts programmés'},
  {id: 'analytics', nom: 'Analytics Agent', role: 'Relit les publications parties et leurs statistiques (vues, rétention, interactions).', entrees: 'API Zernio, Meta, exports Metricool', sorties: 'table posts (nos publications)'},
  {id: 'optimization', nom: 'Optimization Agent', role: 'Classe les vidéos, décide les tests A/B quand les données suffisent et oriente les prochaines productions.', entrees: 'statistiques, tests, apprentissage', sorties: 'paliers, décisions de tests, préférences apprises'},
];

/** Factory step → agent responsible for it. */
export const STEP_AGENT: Record<string, AgentId> = {script: 'script-writer', visuels: 'video-director', voix: 'voice-generation', musique: 'music-selection', montage: 'video-editor', controle: 'quality-control'};

export function agentLog(db: Db, agent: AgentId, status: 'ok' | 'erreur' | 'ignore', summary: unknown, error?: string, startedAt = nowIso()): void {
  try {
    db.run('INSERT INTO agent_runs (agent, started_at, finished_at, status, summary_json, error) VALUES (?, ?, ?, ?, ?, ?)', agent, startedAt, nowIso(), status, JSON.stringify(summary ?? null), error ?? null);
  } catch {
    // An older database without the journal: production goes on without it.
  }
  if (status === 'erreur') raiseAlert(db, {level: 'erreur', source: agent, message: error ?? 'erreur sans message', ref: (summary as any)?.video ?? null, data: summary});
}

/** Runs one agent's task and records it (never throws: a failing agent is reported, the others go on). */
export async function runAgent<T>(db: Db, agent: AgentId, fn: () => Promise<T> | T): Promise<{agent: AgentId; ok: boolean; result?: T; error?: string}> {
  const t0 = nowIso();
  try {
    const result = await fn();
    agentLog(db, agent, 'ok', result, undefined, t0);
    return {agent, ok: true, result};
  } catch (e) {
    agentLog(db, agent, 'erreur', null, (e as Error).message, t0);
    return {agent, ok: false, error: (e as Error).message};
  }
}

export function lastRun(db: Db, agent: AgentId): {started_at: string; status: string} | undefined {
  return db.get("SELECT started_at, status FROM agent_runs WHERE agent = ? AND status = 'ok' ORDER BY id DESC LIMIT 1", agent);
}

export function agentBoard(db: Db) {
  return AGENTS.map((a) => {
    const last = db.get<any>('SELECT started_at, finished_at, status, summary_json, error FROM agent_runs WHERE agent = ? ORDER BY id DESC LIMIT 1', a.id);
    const n = db.get<{n: number; ok: number}>("SELECT COUNT(*) AS n, SUM(status = 'ok') AS ok FROM agent_runs WHERE agent = ? AND started_at >= ?", a.id, new Date(Date.now() - 7 * 86_400_000).toISOString());
    return {...a, dernier_passage: last ?? null, sept_jours: {passages: n?.n ?? 0, reussis: n?.ok ?? 0}};
  });
}

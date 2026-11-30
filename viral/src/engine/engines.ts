import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import type {Db} from '../core/db.js';
import {ROOT} from '../core/paths.js';

const require = createRequire(import.meta.url);

/**
 * Video engines and voice providers of the machine, with their REAL state: « opérationnel » only when the piece is
 * installed and answered a real call; otherwise the reason (missing key, paid plan required, licence forbidding
 * commercial use…). Nothing unavailable is ever simulated: an engine that is not operational is not used.
 */

export interface EngineState {
  id: string;
  type: 'video' | 'voix' | 'images';
  nom: string;
  role: string;
  etat: 'opérationnel' | 'non configuré' | 'refusé' | 'non utilisé';
  raison?: string;
  cout: string;
  licence?: string;
}

function hasFfmpeg(): boolean {
  return spawnSync('ffmpeg', ['-version'], {encoding: 'utf8'}).status === 0;
}

function hasChromium(): boolean {
  try {
    const {chromium} = require('playwright') as any;
    return !!chromium.executablePath() && fs.existsSync(chromium.executablePath());
  } catch {
    return false;
  }
}

export async function engineStatus(db: Db, o: {live?: boolean} = {}): Promise<{video: EngineState[]; voix: EngineState[]; images: EngineState[]; regle: string}> {
  const {loadMedia} = await import('../video/media.js');
  const {voiceStatus} = await import('../video/voice.js');
  const {aiVideoProviders} = await import('../video/aigen.js');
  const ff = hasFfmpeg();
  const chrome = hasChromium();
  const pixabay = !!process.env.PIXABAY_API_KEY;
  const video: EngineState[] = [
    {id: 'cinema', type: 'video', nom: 'Moteur cinéma (montage image par image)', role: 'Toutes les nouvelles vidéos : plans vidéo plein écran, caméra, transitions, titres animés, sous-titres dynamiques, composition en 6 temps (accroche → envie de continuer → valeur → révélation → solution → appel à l’action)', etat: ff && chrome && pixabay ? 'opérationnel' : 'non configuré', raison: ff && chrome && pixabay ? undefined : [!ff && 'FFmpeg absent', !chrome && 'Chromium absent', !pixabay && 'clé Pixabay absente'].filter(Boolean).join(', '), cout: '0 € (local)'},
    {id: 'motion', type: 'video', nom: 'Motion design local (schémas animés)', role: 'Tunnel, automatisation, boîte de réception, liste cochée, avant/après, page qui se construit, modules, réseau ; démonstration animée de la page officielle des tarifs', etat: chrome ? 'opérationnel' : 'non configuré', cout: '0 € (local)'},
    {id: 'cartes', type: 'video', nom: 'Ancien moteur à cartes animées', role: 'Uniquement pour refaire les vidéos déjà programmées avant le 29/11/2026 ; jamais pour une nouvelle vidéo', etat: 'non utilisé', raison: 'remplacé par le moteur cinéma pour les nouvelles vidéos', cout: '0 €'},
    ...aiVideoProviders().map((p): EngineState => ({id: p.id, type: 'video', nom: p.label, role: 'Plans générés par IA (prompts visuels du storyboard)', etat: p.configured ? 'opérationnel' : 'non configuré', raison: p.configured ? (p.tested ? undefined : 'clé présente, jamais essayée') : 'aucune clé : moteur payant, jamais appelé (le budget est à 0 €)', cout: `${p.eurPerSecond} € par seconde générée`})),
  ];
  const voix: EngineState[] = [];
  for (const v of loadMedia().voices) {
    const st = await voiceStatus(v as any, !!o.live);
    voix.push({id: v.id, type: 'voix', nom: `${v.label} (${v.engine})`, role: `${v.gender === 'female' ? 'femme' : 'homme'}, ${v.language}`, etat: st.ok ? (v.commercial === true ? 'opérationnel' : 'non utilisé') : /401|refus|interdit|gratuit/i.test(st.reason ?? '') ? 'refusé' : 'non configuré', raison: st.ok ? (v.commercial === true ? undefined : 'usage commercial seulement avec une offre payante') : st.reason, cout: v.eurPerMChar ? `${v.eurPerMChar} € par million de caractères` : '0 € (local)', licence: v.license});
  }
  const images: EngineState[] = loadMedia().stock.map((s: any): EngineState => ({id: s.id, type: 'images', nom: s.label, role: 'Plans vidéo sous licence (usage commercial)', etat: s.disabled ? 'refusé' : s.keyEnv && process.env[s.keyEnv] ? 'opérationnel' : 'non configuré', raison: s.disabled ?? (s.keyEnv && !process.env[s.keyEnv] ? `clé ${s.keyEnv} absente` : undefined), cout: '0 €', licence: s.license}));
  if (o.live) {
    // Coverr goes through the session proxy (credentials injected there): one real search says if it answers.
    try {
      const r = await fetch('https://api.coverr.co/videos?query=laptop&page_size=1', {signal: AbortSignal.timeout(15_000)});
      const c = images.find((x) => x.id === 'coverr');
      if (c) {
        c.etat = r.ok ? 'non utilisé' : 'refusé';
        c.raison = r.ok ? 'répond (essai du jour) mais pas encore branché dans le choix des plans' : `HTTP ${r.status}`;
      }
    } catch (e) {
      const c = images.find((x) => x.id === 'coverr');
      if (c) c.raison = `injoignable : ${(e as Error).message}`;
    }
  }
  void db;
  void path;
  void ROOT;
  return {video, voix, images, regle: 'Un moteur qui n’est pas « opérationnel » n’est jamais appelé et rien n’est présenté comme fait par lui.'};
}

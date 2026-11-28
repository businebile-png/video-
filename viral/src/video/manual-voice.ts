import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import type {Db} from '../core/db.js';
import {nowIso, parseJson} from '../core/util.js';
import {PATHS, ensureDir} from '../core/paths.js';
import {spokenTokens, ttsText} from './voice.js';
import type {VideoSpec} from './types.js';

/**
 * Voices made by hand on ttsmaker.com (free plan: no API, a captcha, 500 characters per conversion, 20,000 per week).
 * The machine prepares, for each video, the text to paste in pieces of at most 480 characters (whole scenes when
 * possible); the user generates them with the same voice and sends the MP3 files back in any order. Each file is
 * recognised by listening to it (transcription compared with every piece waiting), then joined in script order.
 */

export const TTSMAKER_MAX = 480;

export interface Piece {
  n: number;
  text: string;
  scenes: number[];
}

/** Pieces of a narration: consecutive scenes joined up to the limit, a too long scene cut between sentences. */
export function piecesFor(narrations: string[], max = TTSMAKER_MAX): Piece[] {
  const units: Array<{text: string; scene: number}> = [];
  narrations.forEach((t, scene) => {
    const said = ttsText(t).trim();
    if (!said) return;
    if (said.length <= max) units.push({text: said, scene});
    else {
      let cur = '';
      for (const sentence of said.split(/(?<=[.!?…])\s+/)) {
        if (cur && (cur + ' ' + sentence).length > max) {
          units.push({text: cur, scene});
          cur = sentence;
        } else cur = cur ? `${cur} ${sentence}` : sentence;
      }
      if (cur) units.push({text: cur, scene});
    }
  });
  const pieces: Piece[] = [];
  for (const u of units) {
    const last = pieces[pieces.length - 1];
    if (last && (last.text + ' ' + u.text).length <= max) {
      last.text = `${last.text} ${u.text}`;
      if (!last.scenes.includes(u.scene)) last.scenes.push(u.scene);
    } else pieces.push({n: pieces.length + 1, text: u.text, scenes: [u.scene]});
  }
  return pieces;
}

interface Pending {
  id: string;
  account: string;
  slot: string | null;
  pieces: Piece[];
  received: Record<string, string>;
  since: string;
}

const KEY = 'voice.pending';
const store = (db: Db) => db.setting<Record<string, Pending>>(KEY, {});

/** Registers videos waiting for their hand-made voice, with the pieces to generate (the script must be final). */
export function addToPack(db: Db, ids: string[]): Pending[] {
  const all = store(db);
  for (const id of ids) {
    const row = db.get('SELECT id, account_id, video_json FROM slideshows WHERE id = ?', id);
    if (!row) throw new Error(`Vidéo inconnue : ${id}`);
    const spec = parseJson<VideoSpec>(row.video_json, null as any);
    const narr = spec.script.scenes.map((s) => s.narration || '');
    const slot = db.get<{t: string}>("SELECT scheduled_for AS t FROM schedule WHERE slideshow_id = ? AND status NOT IN ('cancelled', 'failed') ORDER BY scheduled_for LIMIT 1", id)?.t ?? null;
    const prev = all[id];
    const pieces = piecesFor(narr);
    // Files already received stay valid only if the text of their piece did not change.
    const received: Record<string, string> = {};
    if (prev) for (const p of pieces) if (prev.received[p.n] && prev.pieces.find((q) => q.n === p.n)?.text === p.text) received[p.n] = prev.received[p.n];
    all[id] = {id, account: row.account_id, slot, pieces, received, since: prev?.since ?? nowIso()};
  }
  db.setSetting(KEY, all);
  return ids.map((id) => all[id]);
}

export function pending(db: Db): Pending[] {
  return Object.values(store(db)).sort((a, b) => (a.slot ?? '9999').localeCompare(b.slot ?? '9999'));
}

export function dropFromPack(db: Db, id: string): void {
  const all = store(db);
  delete all[id];
  db.setSetting(KEY, all);
}

function similarity(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const prev = new Array(b.length + 1).fill(0).map((_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return 1 - prev[b.length] / Math.max(a.length, b.length);
}

/** Which video and piece a transcription is (best similarity), or null when nothing waiting is close enough. */
export function matchTranscript(db: Db, heard: string, min = 0.6): {id: string; n: number; score: number} | null {
  const h = spokenTokens(heard);
  let best: {id: string; n: number; score: number} | null = null;
  for (const p of pending(db))
    for (const piece of p.pieces) {
      const score = similarity(spokenTokens(piece.text), h);
      if (!best || score > best.score) best = {id: p.id, n: piece.n, score};
    }
  return best && best.score >= min ? {...best, score: Math.round(best.score * 1000) / 1000} : null;
}

/** Keeps a received file for a piece; returns the joined voice file when the video has all its pieces. */
export function receive(db: Db, id: string, n: number, file: string): {complete: boolean; joined?: string; missing: number[]} {
  const all = store(db);
  const p = all[id];
  if (!p) throw new Error(`${id} n’attend pas de voix`);
  const dir = ensureDir(path.join(PATHS.var, 'voices', 'ttsmaker', id));
  const kept = path.join(dir, `morceau-${n}${path.extname(file) || '.mp3'}`);
  fs.copyFileSync(file, kept);
  p.received[n] = kept;
  db.setSetting(KEY, all);
  const missing = p.pieces.map((x) => x.n).filter((x) => !p.received[x]);
  if (missing.length) return {complete: false, missing};
  // Joined in script order, a short breath between pieces.
  const joined = path.join(dir, 'voix-complete.wav');
  const inputs = p.pieces.flatMap((x) => ['-i', p.received[x.n]]);
  const filter = p.pieces.map((_, i) => `[${i}:a]aresample=24000,aformat=channel_layouts=mono,apad=pad_dur=0.25[a${i}]`).join(';') + ';' + p.pieces.map((_, i) => `[a${i}]`).join('') + `concat=n=${p.pieces.length}:v=0:a=1[out]`;
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', filter, '-map', '[out]', '-ac', '1', '-ar', '24000', joined]);
  if (r.status !== 0) throw new Error(`assemblage impossible : ${r.stderr?.toString().slice(0, 300)}`);
  return {complete: true, joined, missing: []};
}

/** The page the user follows on the phone: each video, its pieces, a copy button each. */
export function packHtml(list: Pending[], voiceHint: string): string {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]!);
  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('fr-FR', {timeZone: 'Europe/Paris', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}) : 'pas encore programmée');
  const cards = list
    .map(
      (p, i) => `<section class="v"><h2>Vidéo ${i + 1} <small>${esc(p.account)} · ${esc(when(p.slot))}</small></h2>${p.pieces
        .map((x) => `<div class="piece${p.received[x.n] ? ' done' : ''}"><div class="h"><b>Morceau ${x.n}/${p.pieces.length}</b><span>${x.text.length} caractères</span>${p.received[x.n] ? '<em>reçu ✓</em>' : `<button data-t="${esc(x.text)}">Copier</button>`}</div><p>${esc(x.text)}</p></div>`)
        .join('')}</section>`,
    )
    .join('');
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Voix à générer</title>
<style>:root{--bg:#f6f6f7;--card:#fff;--fg:#111;--muted:#666;--line:#e3e3e6;--ok:#0a7d3c}@media (prefers-color-scheme:dark){:root{--bg:#111;--card:#1b1b1e;--fg:#f2f2f2;--muted:#a0a0a8;--line:#2c2c31;--ok:#4ad38a}}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.45 system-ui,-apple-system,sans-serif;padding:16px}main{max-width:720px;margin:auto}h1{font-size:22px;margin:4px 0 8px}
.steps{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 16px;margin-bottom:16px}.steps li{margin:4px 0}
.v{margin:18px 0}.v h2{font-size:17px;margin:0 0 8px}.v small{color:var(--muted);font-weight:400}
.piece{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin:8px 0}.piece.done{opacity:.55}
.h{display:flex;gap:10px;align-items:center}.h span{color:var(--muted);font-size:13px;flex:1}.h em{color:var(--ok);font-style:normal;font-weight:600}
button{font:inherit;font-weight:600;border:1px solid var(--line);background:var(--fg);color:var(--bg);border-radius:8px;padding:6px 14px}p{margin:8px 0 0;white-space:pre-wrap}</style></head>
<body><main><h1>Voix à générer sur TTSMaker</h1><ol class="steps"><li>Ouvre <b>ttsmaker.com</b>, langue <b>Français</b>, voix : <b>${esc(voiceHint)}</b> (toujours la même).</li><li>Pour chaque morceau : <b>Copier</b>, coller dans TTSMaker, convertir, télécharger le MP3.</li><li>Envoie les MP3 dans la conversation, dans n'importe quel ordre : chaque fichier est reconnu à l'écoute.</li></ol>${cards || '<p>Aucune voix en attente.</p>'}</main>
<script>document.addEventListener('click',async e=>{const b=e.target.closest('button[data-t]');if(!b)return;try{await navigator.clipboard.writeText(b.dataset.t);b.textContent='Copié ✓'}catch{const r=document.createRange();r.selectNodeContents(b.closest('.piece').querySelector('p'));const s=getSelection();s.removeAllRanges();s.addRange(r);b.textContent='Sélectionné'}});</script></body></html>`;
}

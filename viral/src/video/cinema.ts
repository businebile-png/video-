import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {Db} from '../core/db.js';
import type {AppConfig} from '../core/config.js';
import {PATHS, ensureDir} from '../core/paths.js';
import {nowIso, rng, sha256} from '../core/util.js';
import {wordCount} from '../core/text.js';
import {linkAsset, recordAsset} from './media.js';
import {composeMusic} from './music.js';
import {extractFrames, mixAudio, renderFrames, writeSubtitles} from './render.js';
import {downloadClip, pickClip, searchStock} from './stock.js';
import {sfxFile, type SfxName} from './sfx.js';
import {buildCaptions, type Caption} from './timeline.js';
import {buildCinemaPage, CINEMA_LOOKS} from './cinema-page.js';
import {loadSpec, saveSpec} from './produce.js';
import {beatOf, type Beat, type GraphicKind, type ShotIntent} from './narrative.js';
import type {SceneText, VideoSpec, VoiceTrack, WordTiming} from './types.js';

/**
 * Cinema engine: a real short-form edit, not a slideshow.
 *  - every scene of the 6-part composition is cut into several shots (a new picture every ~1.5 to 3 s, by part
 *    and by pace), cuts placed on word starts;
 *  - each shot is full-screen licensed FOOTAGE (moving clip), an animated DIAGRAM (motion design: funnel,
 *    automation flow, inbox, checklist, split, page being built, course modules, network) or the official product
 *    capture ANIMATED in a browser frame (zoom, highlight, cursor);
 *  - every shot has a camera move (push-in, pull-out, pans, tilts, drift) and enters with a transition (hard cut on
 *    the word, whip pan, zoom-through, flash, glitch, push, dissolve, light leak), with the matching sound effect;
 *  - the hook, the reveal and the call to action are kinetic titles synced word by word with the voice; the other
 *    parts have dynamic captions (the spoken word lit up);
 *  - one colour grade per video (look), grain, vignette, the « Publicité » mention and the handle on screen.
 * A video made only of still pictures is impossible here: the quality check measures the share of moving shots.
 */

export type CameraMove = 'push-in' | 'pull-out' | 'pan-left' | 'pan-right' | 'tilt-up' | 'tilt-down' | 'drift' | 'static';
export type CinemaTransition = 'cut' | 'whip' | 'zoom' | 'flash' | 'glitch' | 'slide' | 'dissolve' | 'leak';
export type Pace = 'calme' | 'normal' | 'dynamique';
export const PACES: Pace[] = ['calme', 'normal', 'dynamique'];

export interface ShotPlan {
  scene: number;
  beat: Beat;
  index: number;
  start: number;
  end: number;
  kind: 'footage' | 'graphic' | 'product';
  graphic?: GraphicKind;
  query?: string;
  prompt?: string;
  people?: boolean;
  camera: CameraMove;
  transition: CinemaTransition;
  assetId?: string;
  file?: string;
  offset?: number;
  vertical?: boolean;
  /** Why this shot is not what the storyboard asked (no clip found…). */
  fallback?: string;
  clip?: string;
}

const VOICE_OFFSET = 0.15;
const LEAD = 0.2;
/** Seconds per shot by part, at the « normal » pace. */
const TARGET: Record<Beat, number> = {hook: 1.4, curiosity: 1.9, value: 2.2, reveal: 2.4, solution: 3.4, cta: 3.2};
/** The told example inside « Apporter de la valeur » breathes a little more than the explained items. */
const TARGET_STORY = 2.5;
const PACE_K: Record<Pace, number> = {calme: 1.3, normal: 1, dynamique: 0.72};
const BEAT_TRANSITIONS: Record<Beat, CinemaTransition[]> = {
  hook: ['cut'],
  curiosity: ['whip', 'zoom', 'glitch'],
  value: ['slide', 'whip', 'zoom', 'flash'],
  reveal: ['flash', 'leak', 'zoom'],
  solution: ['zoom', 'whip'],
  cta: ['zoom', 'dissolve'],
};
const STORY_TRANSITIONS: CinemaTransition[] = ['dissolve', 'leak', 'whip'];
/** Scene of the told example (6 parts: value + part « story »; 7 parts: the old « story » beat). */
const isStory = (sc: {beat?: string; part?: string}) => sc.part === 'story' || sc.beat === 'story';
const INNER: Record<Pace, {cut: number; pool: CinemaTransition[]}> = {
  calme: {cut: 0.82, pool: ['dissolve']},
  normal: {cut: 0.68, pool: ['whip', 'zoom']},
  dynamique: {cut: 0.45, pool: ['whip', 'zoom', 'glitch', 'flash']},
};
const MOVES: CameraMove[] = ['push-in', 'pan-right', 'pull-out', 'pan-left', 'drift', 'tilt-up', 'push-in', 'tilt-down'];
/** How long each transition takes (seconds); the cut itself is at the shot start. */
export const TRANSITION_SECONDS: Record<CinemaTransition, number> = {cut: 0, whip: 0.32, zoom: 0.36, flash: 0.24, glitch: 0.26, slide: 0.34, dissolve: 0.5, leak: 0.55};

const round = (x: number) => Math.round(x * 1000) / 1000;

/** Scene boundaries from the narration: each scene starts just before its first word, the video ends 1.6 s after the last one. */
export function sceneTimes(voice: VoiceTrack, n: number): {starts: number[]; speech: number[]; duration: number; words: WordTiming[]} {
  const parts = voice.parts.map((p) => ({start: p.start + VOICE_OFFSET, end: p.end + VOICE_OFFSET}));
  const words = voice.words.map((w) => ({text: w.text, start: round(w.start + VOICE_OFFSET), end: round(w.end + VOICE_OFFSET)}));
  const starts: number[] = [];
  const speech: number[] = [];
  for (let i = 0; i < n; i++) {
    speech[i] = parts[i]?.start ?? (parts[i - 1]?.end ?? 0) + 0.3;
    if (i === 0) {
      starts[i] = 0;
      continue;
    }
    const prevEnd = parts[i - 1]?.end ?? speech[i] - 0.3;
    starts[i] = round(Math.max(prevEnd + 0.02, speech[i] - LEAD));
  }
  const lastEnd = parts[parts.length - 1]?.end ?? 3;
  return {starts, speech: speech.map(round), duration: round(lastEnd + 1.6), words};
}

/**
 * The shot list of a video: how many shots each scene gets (from its real spoken length, its part and the pace),
 * where the cuts fall (on a word start), what each shot shows (the storyboard's intents, in turn), its camera move
 * and the transition into it.
 */
export function planShots(spec: VideoSpec, voice: VoiceTrack, pace: Pace, seed: string): ShotPlan[] {
  const scenes = spec.script.scenes;
  const rand = rng(`${seed}:shots`);
  const {starts, duration, words} = sceneTimes(voice, scenes.length);
  const out: ShotPlan[] = [];
  let lastMove: CameraMove | null = null;
  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i];
    const beat = beatOf(sc.beat) ?? 'value';
    const story = isStory(sc);
    const s0 = starts[i];
    const s1 = i < scenes.length - 1 ? starts[i + 1] : duration;
    const d = s1 - s0;
    const intents: ShotIntent[] = sc.shots?.length ? sc.shots : [{kind: 'footage', query: sc.visual.query ?? 'laptop desk'}];
    let k = Math.max(1, Math.round(d / ((story ? TARGET_STORY : TARGET[beat]) * PACE_K[pace])));
    if (beat === 'cta' || beat === 'solution') k = Math.min(k, 2);
    k = Math.min(k, Math.max(1, Math.floor(d / 0.9)), 5);
    // Cuts: evenly spread, then moved to the nearest word start (never closer than 0.8 s to another cut).
    const cuts = [s0];
    // The product demo needs time: it takes 60 % of the solution.
    const share = (j: number) => (beat === 'solution' && k === 2 ? (j === 1 ? 0.6 : 1) : j / k);
    for (let j = 1; j < k; j++) {
      let t = s0 + d * share(j);
      const near = words.filter((w) => Math.abs(w.start - t) <= 0.35 && w.start > cuts[cuts.length - 1] + 0.8 && w.start < s1 - 0.8).sort((a, b) => Math.abs(a.start - t) - Math.abs(b.start - t))[0];
      if (near) t = near.start - 0.04;
      if (t > cuts[cuts.length - 1] + 0.8 && t < s1 - 0.8) cuts.push(round(t));
    }
    cuts.forEach((c, j) => {
      const end = j < cuts.length - 1 ? cuts[j + 1] : s1;
      const intent = intents[j % intents.length];
      let camera: CameraMove = 'static';
      if (intent.kind === 'footage') {
        const options = MOVES.filter((m) => m !== lastMove);
        camera = options[Math.floor(rand() * options.length)];
        lastMove = camera;
      } else if (intent.kind === 'product') camera = 'push-in';
      let transition: CinemaTransition;
      if (i === 0 && j === 0) transition = 'cut';
      else if (j === 0) {
        const pool = story ? STORY_TRANSITIONS : BEAT_TRANSITIONS[beat];
        transition = pool[Math.floor(rand() * pool.length)];
      } else transition = rand() < INNER[pace].cut ? 'cut' : INNER[pace].pool[Math.floor(rand() * INNER[pace].pool.length)];
      out.push({scene: i, beat, index: j, start: round(c), end: round(end), kind: intent.kind, graphic: intent.graphic, query: intent.query, prompt: intent.prompt, people: intent.people, camera, transition});
    });
  }
  return out;
}

/** Wider searches when a storyboard query finds nothing usable (objects and places, no people). */
const FALLBACK_QUERIES = ['laptop typing', 'laptop desk', 'keyboard typing', 'notebook pen', 'coffee laptop', 'desk workspace', 'smartphone hand', 'computer screen'];

const CAPTURES = path.join(PATHS.root, 'data', 'assets', 'systeme');

/** The official product capture, with its rights record (public page of the promoted product, shown as captured). */
function captureAsset(db: Db, which: 'tarifs-page' | 'tarifs-mobile-startup'): {assetId: string; file: string; width: number; height: number} {
  const manifest = JSON.parse(fs.readFileSync(path.join(CAPTURES, 'manifest.json'), 'utf8'));
  const c = manifest.captures.find((x: any) => x.id === which);
  const file = path.join(CAPTURES, c.file);
  const assetId = recordAsset(db, {
    kind: 'image',
    provider: 'systeme.io',
    sourceId: c.id,
    sourceUrl: c.sourceUrl,
    file,
    license: `Capture de la page publique officielle ${c.sourceUrl} (produit promu par le lien affilié), montrée sans retouche avec sa date (${String(c.capturedAt).slice(0, 10)}) ; aucune donnée personnelle`,
    commercialOk: true,
    meta: {title: c.title, capturedAt: c.capturedAt, width: c.width, height: c.height},
  });
  return {assetId, file, width: c.width, height: c.height};
}

/**
 * Step « visuels » of the cinema engine: the shot list, then a licensed clip for every footage shot (never the
 * same clip twice in a video, nor one used in the account's recent videos), the official capture for the product
 * demo. Diagrams need no file (drawn and animated at the edit).
 */
export async function stepCinemaVisuals(db: Db, _cfg: AppConfig, id: string): Promise<string> {
  const {spec, account} = loadSpec(db, id);
  const prod = spec.production!;
  if (!prod.voice) throw new Error('Moteur cinéma : la voix doit être faite avant les plans (étape « voix »)');
  const pace = ((spec as any).pace as Pace) ?? 'normal';
  const plan = planShots(spec, prod.voice, pace, id);
  // A filmed person never illustrates a mistake or a myth: the « Erreur » or « Idée reçue » card over the shot would
  // describe them (the Pixabay licence forbids showing a filmed person in a degrading light).
  const angle = spec.script.concept?.angle;
  const labelled = (scene: number) => {
    const sc = spec.script.scenes[scene];
    if (!sc) return false;
    // An opening that says « C'est une erreur » or names a myth labels whoever is on screen too.
    if (/\b(erreurs?|idées? reçues?|mythes?)\b/i.test(sc.narration ?? '')) return true;
    return (angle === 'erreurs' || angle === 'mythe') && beatOf(sc.beat) === 'value' && sc.part !== 'story';
  };
  db.run("DELETE FROM slideshow_assets WHERE slideshow_id = ? AND (role LIKE 'plan %' OR role = 'capture produit')", id);
  const recent = new Set(
    db
      .all(
        "SELECT a.provider || ':' || a.source_id AS k FROM slideshow_assets sa JOIN media_assets a ON a.id = sa.asset_id JOIN slideshows s ON s.id = sa.slideshow_id WHERE s.account_id = ? AND a.kind = 'stock-video' AND s.id != ? ORDER BY s.created_at DESC LIMIT 120",
        account.id,
        id,
      )
      .map((r) => r.k as string),
  );
  const used = new Set<string>();
  const rand = rng(`${id}:clips`);
  let footage = 0;
  let fallbacks = 0;
  for (const [n, shot] of plan.entries()) {
    if (shot.kind === 'product') {
      const cap = captureAsset(db, 'tarifs-page');
      shot.assetId = cap.assetId;
      shot.file = cap.file;
      linkAsset(db, id, cap.assetId, 'capture produit');
      continue;
    }
    if (shot.kind !== 'footage') continue;
    const seconds = shot.end - shot.start + 0.6;
    const specific = [...new Set([shot.query, ...plan.filter((p) => p.scene === shot.scene && p.query && p.query !== shot.query).map((p) => p.query)].filter(Boolean) as string[])];
    // The storyboard's own searches first (every word in the clip's main tags, then a looser match), and only then
    // the generic fallbacks: a scene keeps its own picture rather than one more keyboard.
    const tries: Array<[string, number]> = [...specific.flatMap((q) => [[q, 1], [q, 0.66]] as Array<[string, number]>), ...FALLBACK_QUERIES.filter((q) => !specific.includes(q)).flatMap((q) => [[q, 1], [q, 0.66]] as Array<[string, number]>)];
    let done = false;
    search: {
      for (const [q, minRelevance] of tries) {
        try {
          const clips = await searchStock(db, q, {ref: id});
          const noPeople = !shot.people || labelled(shot.scene);
          const clip =
            pickClip(clips, {minSeconds: seconds, aspect: spec.aspect, noPeople, avoid: new Set([...recent, ...used]), rand, query: q, minRelevance}) ??
            pickClip(clips, {minSeconds: seconds, aspect: spec.aspect, noPeople, avoid: used, rand, query: q, minRelevance});
          if (!clip) continue;
          used.add(`${clip.provider}:${clip.id}`);
          const {file, assetId} = await downloadClip(db, clip, id);
          linkAsset(db, id, assetId, `plan ${n + 1}`);
          shot.assetId = assetId;
          shot.file = file;
          shot.clip = `${clip.provider}:${clip.id}`;
          shot.vertical = clip.height > clip.width;
          shot.offset = round(Math.max(0, Math.min(clip.duration - seconds - 0.2, rand() * Math.max(0, clip.duration - seconds - 0.2))));
          if (q !== shot.query) {
            shot.fallback = `« ${shot.query} » introuvable, plan « ${q} »`;
            fallbacks++;
          }
          shot.query = q;
          footage++;
          done = true;
          break search;
        } catch (e) {
          prod.notes.push(`Plan ${n + 1} : ${(e as Error).message}`);
        }
      }
    }
    if (!done) {
      // Nothing licensed fits: an animated diagram takes the shot (motion design, never a still).
      shot.kind = 'graphic';
      shot.graphic = 'checklist';
      shot.fallback = `aucun plan vidéo sous licence pour « ${shot.query} » : animation à la place`;
      fallbacks++;
    }
  }
  prod.shots = plan;
  // Rights check per shot (the quality check reads one entry per picture used).
  prod.visuals = plan.map((s) => ({kind: s.kind === 'footage' ? 'stock' : s.kind === 'product' ? 'image' : 'motion', assetId: s.assetId, file: s.file, offset: s.offset, vertical: s.vertical, fallbackFrom: s.fallback ? 'stock' : undefined}));
  prod.steps.visuals = {at: nowIso(), note: `${plan.length} plans : ${footage} vidéos sous licence, ${plan.filter((p) => p.kind === 'graphic').length} animations, ${plan.filter((p) => p.kind === 'product').length} démonstration produit${fallbacks ? `, ${fallbacks} replis` : ''}`};
  saveSpec(db, id, spec);
  return prod.steps.visuals.note!;
}

export interface CinemaScene {
  i: number;
  beat: Beat;
  /** Inside « Apporter de la valeur »: the told example (story) or an explained item. */
  part?: 'story' | 'item';
  start: number;
  end: number;
  speechStart: number;
  text: SceneText;
  /** Words of this scene with their times (kinetic titles). */
  words: WordTiming[];
}

export interface CinemaShot extends ShotPlan {
  media?: {dir: string; count: number; fps: number};
  image?: string;
  iw?: number;
  ih?: number;
}

export interface CinemaTimeline {
  fps: number;
  width: number;
  height: number;
  duration: number;
  voiceOffset: number;
  scenes: CinemaScene[];
  shots: CinemaShot[];
  captions: Array<Caption & {mode?: 'title'}>;
  sfx: Array<{name: SfxName; file: string; at: number; gain: number; bed?: boolean; seconds?: number}>;
  beats: number[];
  look: string;
  pace: Pace;
  /** Diagram content: the items of the video, the topic, the product focus. */
  items: Array<{title: string; left?: string; right?: string; leftLabel?: string; rightLabel?: string}>;
  topic: string;
  topicLabel: string;
  /** Angle of the concept: lists of errors and of myths are marked ✕ (to avoid), never ✓. */
  angle?: string;
}

/** Sound effects placed on the edit: transitions, the hook hit, the riser and hit of the reveal, product shimmer, list pops. */
export function cinemaSfx(shots: ShotPlan[], scenes: CinemaScene[], words: WordTiming[], duration: number, volume = 1): CinemaTimeline['sfx'] {
  const cues: Array<{name: SfxName; at: number; gain: number}> = [];
  cues.push({name: 'impact-cine', at: 0.03, gain: 0.34});
  const byT: Record<CinemaTransition, SfxName | null> = {cut: null, whip: 'swoosh', zoom: 'whoosh-up', flash: 'impact-light', glitch: 'glitch', slide: 'whoosh-down', dissolve: null, leak: 'shimmer'};
  for (const s of shots) {
    const fx = byT[s.transition];
    if (fx && s.start > 0.2) cues.push({name: fx, at: Math.max(0, s.start - TRANSITION_SECONDS[s.transition] * 0.6), gain: 0.3});
  }
  for (const sc of scenes) {
    if (sc.beat === 'value' && sc.text.number !== undefined) cues.push({name: 'pop-soft', at: sc.start + 0.25, gain: 0.28});
    if (sc.beat === 'reveal') {
      cues.push({name: 'riser-cine', at: Math.max(0, sc.start - 1.5), gain: 0.2});
      cues.push({name: 'impact-cine', at: sc.speechStart + 0.02, gain: 0.28});
    }
    if (sc.beat === 'solution') cues.push({name: 'shimmer', at: sc.start + 0.5, gain: 0.24});
  }
  cues.sort((a, b) => a.at - b.at);
  const kept: typeof cues = [];
  for (const c of cues) if (!kept.length || c.at - kept[kept.length - 1].at >= 0.55 || c.name === 'riser-cine') kept.push(c);
  const speaking = (t0: number, t1: number) => words.some((w) => w.start < t1 && w.end > t0);
  return kept
    .filter((c) => c.at < duration - 0.3)
    .map((c) => ({name: c.name, file: sfxFile(c.name), at: round(c.at), gain: round(c.gain * volume * (speaking(c.at, c.at + 0.35) ? 0.6 : 1))}));
}

/** A punctuation mark said as its own « word » (« : », « ? ») stays with the word before it (« vu : »). */
export function attachPunctuation(words: WordTiming[]): WordTiming[] {
  const out: WordTiming[] = [];
  for (const w of words) {
    if (/^[:;!?»…,.]+$/.test(w.text.trim()) && out.length) {
      const prev = out[out.length - 1];
      out[out.length - 1] = {...prev, text: `${prev.text}${/^[:;!?»]/.test(w.text.trim()) ? ' ' : ''}${w.text.trim()}`, end: Math.max(prev.end, w.end)};
    } else out.push(w);
  }
  return out;
}

/** Caption lines, with the hook, reveal and call-to-action lines marked as kinetic titles (same words, same times). */
export function cinemaCaptions(words0: WordTiming[], scenes: CinemaScene[]): CinemaTimeline['captions'] {
  const words = attachPunctuation(words0);
  const cuts = scenes.slice(1).map((s) => s.start);
  const base = buildCaptions(words, cuts, 'tiktok');
  const titled = new Set<Beat>(['hook', 'reveal', 'cta']);
  return base.map((c) => {
    const sc = scenes.find((s) => c.start >= s.start - 0.05 && c.start < s.end);
    return sc && titled.has(sc.beat) ? {...c, mode: 'title' as const} : c;
  });
}

export interface CinemaRenderOutput {
  file: string;
  cover: string;
  srt?: string;
  duration: number;
  frames: number;
  ms: number;
  lufs: number;
  peak: number;
}

/** Step « montage » of the cinema engine: timeline, footage frames, original music on the cuts, mix, frame-by-frame render. */
export async function stepCinemaRender(db: Db, cfg: AppConfig, id: string, opts: {fps?: number; workers?: number; draft?: boolean; onProgress?: (d: number, t: number) => void} = {}): Promise<CinemaRenderOutput> {
  const {spec, account} = loadSpec(db, id);
  const prod = spec.production!;
  const voice = prod.voice;
  if (!voice) throw new Error('Moteur cinéma : aucune voix (étape « voix » à faire)');
  if (!prod.shots?.length) throw new Error('Moteur cinéma : aucun plan (étape « visuels » à faire)');
  const size = cfg.platforms.videoSizes[spec.aspect];
  const fps = opts.fps ?? (opts.draft ? 24 : 30);
  const dir = ensureDir(path.join(PATHS.renders, id, 'video'));
  const {starts, speech, duration, words} = sceneTimes(voice, spec.script.scenes.length);
  const scenes: CinemaScene[] = spec.script.scenes.map((s, i) => {
    const end = i < spec.script.scenes.length - 1 ? starts[i + 1] : duration;
    return {i, beat: beatOf(s.beat) ?? 'value', ...(isStory(s) ? {part: 'story' as const} : s.part ? {part: s.part} : {}), start: starts[i], end, speechStart: speech[i], text: s.text, words: words.filter((w) => w.start >= starts[i] - 0.05 && w.start < end)};
  });
  // Shots keep their plan; the last one ends with the video.
  const shots: CinemaShot[] = prod.shots.map((s) => ({...s}));
  if (shots.length) shots[shots.length - 1].end = duration;
  const framesRoot = path.join(dir, 'frames');
  fs.rmSync(framesRoot, {recursive: true, force: true});
  for (const [k, s] of shots.entries()) {
    if (s.kind === 'footage' && s.file && fs.existsSync(s.file)) {
      const pad = TRANSITION_SECONDS[s.transition] + 0.1;
      const out = path.join(framesRoot, `shot${k}`);
      // A little larger than the frame: the camera moves inside the picture without showing its edges.
      const even = (x: number) => Math.round(x / 2) * 2;
      const count = extractFrames(s.file, {offset: s.offset ?? 0, seconds: s.end - s.start + pad + 0.5, fps, width: even(size.width * 1.12), height: even(size.height * 1.12), framed: false, outDir: out});
      s.media = {dir: 'file://' + out, count, fps};
    } else if (s.kind === 'product' && s.file && fs.existsSync(s.file)) {
      s.image = 'file://' + s.file;
      Object.assign(s, /tarifs-mobile/.test(s.file) ? {iw: 1668, ih: 1548} : {iw: 1280, ih: 1100});
    } else if (s.kind === 'footage') {
      s.kind = 'graphic';
      s.graphic = 'checklist';
      s.fallback = 'fichier du plan absent : animation à la place';
    }
  }
  const captions = cinemaCaptions(words, scenes);
  const audio = spec.audio ?? {musicVolume: 0.3, voiceVolume: 1, ducking: 'normal', fadeIn: 0.4, fadeOut: 1.6, sfx: true, sfxVolume: 1, ambience: false, pitch: 0};
  const sfx = audio.sfx ? cinemaSfx(shots, scenes, words, duration, audio.sfxVolume) : [];
  const concept = spec.script.concept;
  const labels = concept?.angle === 'mythe' ? {leftLabel: 'Idée reçue', rightLabel: 'En réalité'} : {leftLabel: 'Avant', rightLabel: 'Après'};
  const items = (concept?.items ?? []).map((it) => ({title: it.title, left: it.left, right: it.right, ...(it.left !== undefined ? labels : {})}));
  const look = CINEMA_LOOKS[spec.template] ? spec.template : 'nuit';
  const pace = ((spec as any).pace as Pace) ?? 'normal';
  const tl: CinemaTimeline = {fps, width: size.width, height: size.height, duration, voiceOffset: VOICE_OFFSET, scenes, shots, captions, sfx, beats: [], look, pace, items, topic: spec.script.topic, topicLabel: spec.script.topicLabel, angle: concept?.angle};
  const html = buildCinemaPage({timeline: tl, safe: size.safe, disclosure: cfg.compliance.disclosure.badge, handle: account.brand.handle, seed: parseInt(sha256(id + ':page').slice(0, 8), 16), productFocus: /formules/.test(spec.script.topic) ? 'startup' : /webinaire/.test(spec.script.topic) || /formule Webinaire/i.test(spec.script.concept?.solution?.text ?? '') ? 'aucun' : 'gratuit'});
  const htmlFile = path.join(dir, 'video.html');
  fs.writeFileSync(htmlFile, html);
  // Original music composed on the real edit: drums when the value starts, accents on part changes, outro under the CTA.
  let music: string | undefined;
  if (spec.music.mode !== 'aucune') {
    const file = path.join(dir, 'music.wav');
    const partCuts = scenes.filter((s, i) => i > 0 && s.beat !== scenes[i - 1].beat).map((s) => s.start);
    const cta = scenes.find((s) => s.beat === 'cta');
    composeMusic(file, {mood: spec.music.mood, seconds: duration + 0.4, seed: parseInt(sha256(id + 'music').slice(0, 8), 16), cues: {drop: scenes.find((s) => s.beat === 'value')?.start ?? scenes[1]?.start ?? 2, cuts: partCuts.filter((c) => c !== cta?.start), outro: cta?.start}, fadeIn: audio.fadeIn, fadeOut: audio.fadeOut});
    const assetId = recordAsset(db, {kind: 'music', provider: 'viral-synth', sourceId: `${id}:music`, file, license: 'Création originale de la machine (synthèse note par note, aucun échantillon ni morceau tiers) : publiable sur tous les réseaux', commercialOk: true, meta: {mood: spec.music.mood, seconds: duration}});
    db.run("DELETE FROM slideshow_assets WHERE slideshow_id = ? AND role = 'musique'", id);
    linkAsset(db, id, assetId, 'musique');
    prod.musicFile = file;
    prod.musicAssetId = assetId;
    music = file;
  }
  const audioFile = path.join(dir, 'audio.wav');
  const {lufs, peak} = mixAudio({out: audioFile, duration, voice: voice.file, voiceOffset: VOICE_OFFSET, music, sfx, musicVolume: audio.musicVolume, voiceVolume: audio.voiceVolume, ducking: audio.ducking});
  const file = path.join(dir, 'video.mp4');
  const cover = path.join(dir, 'cover.jpg');
  const hook = scenes[0];
  const coverAt = Math.min(hook.end - 0.1, Math.max(0.9, (hook.words[hook.words.length - 1]?.end ?? 1.2) + 0.1));
  const r = await renderFrames({html: htmlFile, timeline: tl as any, pageOpt: null, audio: audioFile, out: file, workers: opts.workers ?? Math.max(2, Math.min(4, os.cpus().length)), preset: opts.draft ? 'veryfast' : 'medium', crf: opts.draft ? 26 : 19, coverAt, coverFile: cover, onProgress: opts.onProgress});
  fs.rmSync(framesRoot, {recursive: true, force: true});
  const srt = path.join(dir, 'subtitles.srt');
  writeSubtitles(captions, srt, srt.replace(/\.srt$/, '.vtt'));
  fs.writeFileSync(path.join(dir, 'timeline.json'), JSON.stringify(tl));
  const buf = fs.readFileSync(file);
  db.run('DELETE FROM videos WHERE slideshow_id = ? AND aspect = ?', id, spec.aspect);
  db.upsert('videos', {
    id: `vid_${sha256(id + spec.aspect).slice(0, 12)}`,
    slideshow_id: id,
    aspect: spec.aspect,
    path: path.relative(PATHS.var, file),
    width: size.width,
    height: size.height,
    fps,
    duration_s: duration,
    bytes: buf.length,
    sha256: sha256(buf),
    poster_path: path.relative(PATHS.var, cover),
    subtitles_path: path.relative(PATHS.var, srt),
    public_url: null,
    cover_url: null,
    qc_status: null,
    qc_json: null,
    render_ms: r.ms,
    frame_hashes: null,
    cost_eur: voice.costEur ?? 0,
    created_at: nowIso(),
  });
  prod.steps.render = {at: nowIso(), ms: r.ms, note: `${duration.toFixed(1)} s, ${shots.length} plans, ${r.frames} images, ${(buf.length / 1e6).toFixed(1)} Mo`};
  prod.steps.music = prod.steps.music ?? {at: nowIso(), note: `${spec.music.mood}, composée sur le montage`};
  saveSpec(db, id, spec, {render_dir: path.relative(PATHS.var, dir)});
  db.event('render', `Vidéo cinéma montée (${duration.toFixed(1)} s, ${shots.length} plans, ${(buf.length / 1e6).toFixed(1)} Mo)`, {ref: id});
  return {file, cover, srt, duration, frames: r.frames, ms: r.ms, lufs, peak};
}

/**
 * Motion measure of a cinema video (for the quality check): share of the duration shown by moving shots
 * (footage, animated diagrams), longest shot, number of shots, and the share of the product capture (the only
 * picture that is not moving footage, always animated in its frame).
 */
export function motionReport(shots: Array<Pick<ShotPlan, 'kind' | 'start' | 'end'>>, duration: number) {
  const len = (s: {start: number; end: number}) => Math.max(0, s.end - s.start);
  const footage = shots.filter((s) => s.kind === 'footage').reduce((a, s) => a + len(s), 0);
  const graphic = shots.filter((s) => s.kind === 'graphic').reduce((a, s) => a + len(s), 0);
  const product = shots.filter((s) => s.kind === 'product').reduce((a, s) => a + len(s), 0);
  const longest = shots.reduce((a, s) => Math.max(a, len(s)), 0);
  return {
    plans: shots.length,
    plans_par_10s: Math.round((shots.length / Math.max(1, duration)) * 100) / 10,
    part_video: Math.round((footage / Math.max(0.1, duration)) * 100),
    part_animation: Math.round((graphic / Math.max(0.1, duration)) * 100),
    part_capture: Math.round((product / Math.max(0.1, duration)) * 100),
    plan_le_plus_long: Math.round(longest * 10) / 10,
  };
}

export {wordCount as _wc};

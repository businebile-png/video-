import type {Db} from '../core/db.js';
import type {AppConfig} from '../core/config.js';
import {getAccount, videoSettings} from '../core/accounts.js';
import {nowIso, parseJson, rng, sha256, shuffle} from '../core/util.js';
import {fnv1a, normalize} from '../core/text.js';
import {slideText} from '../generate/composer.js';
import {saveDraft} from '../generate/generate.js';
import {pickHashtags} from '../generate/captions.js';
import type {Slide, SlideshowDraft} from '../generate/types.js';
import {topicLabel} from '../generate/library.js';
import {choose} from '../analytics/learn.js';
import {formatDef} from './formats.js';
import {musicCandidates} from './music.js';
import {profileFor, profileId, videoCaption} from './platforms.js';
import {CINEMA_LOOKS} from './cinema-page.js';
import {BEAT_INFO, HOOK_KINDS, allConcepts, beatOf, buildConcept, hookKindOf, scriptFromConcept, type Angle, type Concept, type HookKind} from './narrative.js';
import type {Pace} from './cinema.js';
import type {AudioSettings, CaptionSettings, DurationTarget, MusicMood, VideoSpec} from './types.js';

/**
 * Concepts → video projects in the 6-part composition (cinema engine).
 * Choice of the next concepts for an account: never a concept this account already made, topics and hook kinds
 * spread across a batch, learned preferences (what retained and converted on this account) with exploration, and,
 * when the account has winners, the mechanisms of those winners first (their hook kind, angle and topic — never
 * their words: a replication is a NEW concept).
 */

export interface ConceptPick {
  concept: Concept;
  reason: string;
}

/** Concepts already used by an account (any status but rejected). */
export function usedConcepts(db: Db, accountId: string): Set<string> {
  const out = new Set<string>();
  for (const r of db.all("SELECT video_json FROM slideshows WHERE account_id = ? AND kind = 'video' AND status != 'rejected' AND video_json LIKE '%\"concept\"%'", accountId)) {
    const id = parseJson<any>(r.video_json, null)?.script?.concept?.id;
    if (id) out.add(id);
  }
  return out;
}

const flat = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Texts already published or waiting on the account's networks (captions read back from the networks and from
 * Zernio): a concept whose hook is in one of them was already made, even by a session whose state was not saved.
 */
export function takenHooks(db: Db, accountId: string): (hook: string) => boolean {
  const texts = [
    ...db.all("SELECT COALESCE(text, '') AS t FROM posts WHERE is_own = 1 AND account_id = ?", accountId).map((r) => r.t as string),
    ...((db.setting<Record<string, string[]>>('remote_texts', {}) ?? {})[accountId] ?? []),
  ]
    .map(flat)
    .filter(Boolean);
  return (hook: string) => {
    const h = flat(hook);
    return h.length >= 12 && texts.some((t) => t.includes(h));
  };
}

export interface PickOptions {
  quantity: number;
  duration?: DurationTarget;
  topics?: string[];
  hookKinds?: HookKind[];
  angles?: Angle[];
  /** Winners whose mechanisms to reuse (hook kind, angle, topic). */
  inspiredBy?: Array<{id: string; hookKind?: string; angle?: string; topic?: string}>;
  seed?: string;
}

export function pickConcepts(db: Db, accountId: string, o: PickOptions): ConceptPick[] {
  const seed = o.seed ?? `${accountId}:${Date.now()}`;
  const rand = rng(`${seed}:pick`);
  const used = usedConcepts(db, accountId);
  const taken = takenHooks(db, accountId);
  let pool = allConcepts(seed, o.duration ?? 45, o.topics).filter((c) => !used.has(c.id) && !taken(c.hook));
  if (o.hookKinds?.length) pool = pool.filter((c) => o.hookKinds!.includes(c.hookKind));
  if (o.angles?.length) pool = pool.filter((c) => o.angles!.includes(c.angle));
  // Recent topics of the account are avoided first (variety from one video to the next).
  const recentTopics = db.all("SELECT topic FROM slideshows WHERE account_id = ? AND kind = 'video' ORDER BY created_at DESC LIMIT 6", accountId).map((r) => r.topic as string);
  const out: ConceptPick[] = [];
  const count = {topic: new Map<string, number>(), hook: new Map<string, number>(), angle: new Map<string, number>()};
  const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  // A winner made with the earlier 7 parts carries an old hook kind: it is read as the closest of the four.
  const wins = (o.inspiredBy ?? []).map((w) => ({...w, hookKind: hookKindOf(w.hookKind) ?? undefined})).filter((w) => w.hookKind || w.angle || w.topic);
  for (let i = 0; i < o.quantity && pool.length; i++) {
    let cands = pool;
    let reason = '';
    const w = wins.length ? wins[i % wins.length] : null;
    if (w) {
      // Replication: same mechanisms as the winner, on another concept (never the same words).
      const same = pool.filter((c) => (!w.hookKind || c.hookKind === w.hookKind) && (!w.angle || c.angle === w.angle) && c.topic !== w.topic);
      const near = same.length ? same : pool.filter((c) => (!w.hookKind || c.hookKind === w.hookKind) || (!w.angle || c.angle === w.angle));
      if (near.length) {
        cands = near;
        reason = `mécanismes de la gagnante ${w.id} (${w.hookKind ?? '?'} · ${w.angle ?? '?'}), sujet différent`;
      }
    }
    // Learned hook kind (Thompson sampling on this account's results), with a penalty for repeats in the batch.
    const kinds = [...new Set(cands.map((c) => c.hookKind))];
    let kind = kinds[0];
    try {
      kind = choose(db, {dimension: 'hook_type', values: kinds, accountId, rand, epsilon: 0.3, penalty: (v) => (count.hook.get(v) ?? 0) * 8}).value as HookKind;
    } catch {
      kind = kinds[Math.floor(rand() * kinds.length)];
    }
    const byKind = cands.filter((c) => c.hookKind === kind);
    const scored = shuffle(rand, byKind).map((c) => ({c, s: -(count.topic.get(c.topic) ?? 0) * 3 - (count.angle.get(c.angle) ?? 0) - (recentTopics.includes(c.topic) ? 2 : 0) + rand()}));
    scored.sort((a, b) => b.s - a.s);
    const pick = scored[0]?.c;
    if (!pick) break;
    out.push({concept: {...pick, inspiredBy: w ? [w.id] : undefined}, reason: reason || `nouveau concept : ${pick.internalTitle}`});
    bump(count.topic, pick.topic);
    bump(count.hook, pick.hookKind);
    bump(count.angle, pick.angle);
    pool = pool.filter((c) => c.id !== pick.id && !(c.topic === pick.topic && c.angle === pick.angle));
  }
  return out;
}

export interface CinemaProjectOptions {
  duration?: DurationTarget;
  pace?: Pace;
  look?: string;
  voice?: string;
  speed?: number;
  intonation?: 'neutre' | 'expressive' | 'calme';
  mood?: MusicMood;
  seed?: string;
  /** Experiment / adaptation: keeps the parent link. */
  parentId?: string;
  /**
   * Recompose an existing video project in place (same id, so the same tracking link and history): only a project
   * of the same account that is neither scheduled nor published. Its production steps start again from the voice.
   */
  existingId?: string;
}

/** The scenes as « slides » (kept for the content checks, the duplicate detector and the dashboards). */
function slidesOf(script: VideoSpec['script']): Slide[] {
  const cap = (x?: string) => (x ? x.charAt(0).toUpperCase() + x.slice(1) : x);
  return script.scenes.map((s0, i): Slide => {
    const s = {...s0, text: {...s0.text, title: cap(s0.text.title), product: s0.text.product ? {...s0.text.product, body: cap(s0.text.product.body)!} : undefined}};
    const beat = beatOf(s.beat) ?? 'value';
    const base = {label: s.text.label ?? BEAT_INFO[beat].label, factIds: s.factIds, note: s.text.note};
    if (i === 0) return {...base, kind: 'cover', title: s.text.title ?? s.narration, label: undefined};
    if (beat === 'cta') return {kind: 'cta', title: s.text.title ?? s.narration, body: s.narration, factIds: s.factIds};
    if (beat === 'value' && s.text.left !== undefined && s.text.right !== undefined) return {...base, kind: 'compare', number: s.text.number, leftLabel: s.text.leftLabel, left: s.text.left, rightLabel: s.text.rightLabel, right: s.text.right};
    if (beat === 'value' && s.text.number !== undefined) return {...base, kind: 'item', number: s.text.number, title: s.text.title, body: s.text.body};
    if (beat === 'solution') return {...base, kind: 'content', title: s.text.product?.body ?? s.narration, label: 'Systeme.io'};
    return {...base, kind: 'content', title: s.text.title ?? s.narration, body: s.text.title && s.text.title !== s.narration ? s.narration : undefined};
  });
}

/** Look of the next video: not the one of the account's previous video. */
function nextLook(db: Db, accountId: string, rand: () => number, wanted?: string): string {
  if (wanted && CINEMA_LOOKS[wanted]) return wanted;
  const last = db.get("SELECT template FROM slideshows WHERE account_id = ? AND kind = 'video' AND video_json LIKE '%\"format\":\"cinema\"%' ORDER BY created_at DESC LIMIT 1", accountId)?.template;
  const looks = Object.keys(CINEMA_LOOKS).filter((l) => l !== last);
  return looks[Math.floor(rand() * looks.length)];
}

/** Creates the video project of a concept (status draft; the production steps follow). */
export function createCinemaProject(db: Db, cfg: AppConfig, accountId: string, concept: Concept, o: CinemaProjectOptions = {}): string {
  const account = getAccount(db, accountId);
  const vs = videoSettings(account);
  const def = formatDef('cinema');
  const profile = profileFor(cfg, account);
  const duration = (o.duration ?? (vs.durations.includes(45) ? 45 : (vs.durations[0] as DurationTarget) ?? 45)) as DurationTarget;
  const seed = o.seed ?? `${concept.id}:${accountId}:${Date.now()}`;
  const rand = rng(seed);
  const t = (concept as any).topic as string;
  const hashtags = pickHashtags(cfg, t, account.platform, true);
  const script = scriptFromConcept(concept, {duration, cta: profile.cta, linkHint: profile.linkHint, hashtags, seed});
  script.topicLabel = topicLabel(cfg, t);
  const text = script.scenes.map((x) => x.narration).join(' ');
  const candidates = musicCandidates('cinema', script.structure, `${concept.hook} ${text}`, def.music);
  const mood = o.mood ?? (choose(db, {dimension: 'music', values: candidates, accountId, rand: rng(seed + ':music'), epsilon: 0.25}).value as MusicMood);
  const audio: AudioSettings = {musicVolume: vs.audio.musicVolume, voiceVolume: vs.audio.voiceVolume, ducking: vs.audio.ducking, fadeIn: vs.audio.fadeIn, fadeOut: vs.audio.fadeOut, sfx: vs.audio.sfx, sfxVolume: vs.audio.sfxVolume, ambience: false, pitch: vs.audio.pitch};
  const captions = {...vs.captions, style: 'tiktok'} as CaptionSettings;
  const look = nextLook(db, accountId, rand, o.look);
  const spec: VideoSpec & {pace: Pace} = {
    format: 'cinema',
    duration,
    aspect: '9:16',
    profile: profileId(cfg, account),
    voice: {mode: 'voix', id: o.voice ?? (vs.voice.id === 'auto' ? 'estelle' : vs.voice.id), gender: vs.voice.gender, speed: (o.speed ?? vs.voice.speed) * def.pace, intonation: o.intonation ?? vs.voice.intonation, language: vs.voice.language, pitch: vs.audio.pitch},
    visuals: 'stock',
    music: {mode: 'original', mood, candidates},
    audio,
    captions,
    template: look,
    transitions: [],
    script,
    production: {steps: {}, notes: [...script.notes]},
    pace: o.pace ?? 'normal',
  };
  const slides = slidesOf(script);
  const draft: SlideshowDraft = {
    accountId,
    platform: account.platform,
    topic: t,
    topicLabel: script.topicLabel,
    structure: script.structure,
    hookType: concept.hookKind,
    hook: concept.hook,
    title: concept.internalTitle,
    template: look,
    format: '9:16',
    tone: 'direct',
    style: look,
    language: 'fr',
    slides,
    caption: '',
    hashtags,
    cta: profile.cta,
    factIds: script.factIds,
    engine: 'composition-6-temps',
  };
  const caption = videoCaption(cfg, account, script, profile);
  const size = cfg.platforms.videoSizes['9:16'];
  if (o.existingId) {
    const row = db.get('SELECT id, account_id, kind, status, parent_id FROM slideshows WHERE id = ?', o.existingId);
    if (!row) throw new Error(`Vidéo inconnue : ${o.existingId}`);
    if (row.account_id !== accountId || row.kind !== 'video') throw new Error(`${o.existingId} n’est pas une vidéo du compte ${accountId}`);
    const booked = db.get<{n: number}>("SELECT COUNT(*) AS n FROM schedule WHERE slideshow_id = ? AND status NOT IN ('cancelled', 'failed')", o.existingId)?.n ?? 0;
    if (['scheduled', 'publishing', 'published'].includes(row.status) || booked > 0) throw new Error(`${o.existingId} est programmée ou publiée : elle ne peut pas être recomposée (crée une nouvelle vidéo à la place)`);
    const text = slideText(slides);
    db.run(
      "UPDATE slideshows SET title = ?, hook = ?, hook_type = ?, structure = ?, topic = ?, template = ?, style = ?, slides_json = ?, caption = ?, hashtags_json = ?, cta = ?, fact_ids_json = ?, content_hash = ?, text_fingerprint = ?, engine = ?, video_json = ?, format = '9:16', width = ?, height = ?, status = 'draft', content_category = ?, updated_at = ? WHERE id = ?",
      draft.title,
      draft.hook,
      draft.hookType,
      draft.structure,
      t,
      look,
      look,
      JSON.stringify(slides),
      caption,
      JSON.stringify(hashtags),
      profile.cta,
      JSON.stringify(draft.factIds),
      sha256(normalize(text)),
      fnv1a(normalize(text)),
      draft.engine,
      JSON.stringify(spec),
      size.width,
      size.height,
      concept.angle,
      nowIso(),
      o.existingId,
    );
    db.event('concept', `Vidéo ${o.existingId} recomposée : concept « ${concept.internalTitle} » (composition en 6 temps)`, {ref: o.existingId, data: {concept: concept.id, hook: concept.hook, hookKind: concept.hookKind, angle: concept.angle, previousStatus: row.status}});
    return o.existingId;
  }
  const id = saveDraft(db, cfg, {...draft, caption}, `video-${new Date().toISOString().slice(0, 10)}`);
  db.run(
    "UPDATE slideshows SET kind = 'video', video_json = ?, format = '9:16', width = ?, height = ?, template = ?, caption = ?, status = 'draft', parent_id = ?, content_category = ?, updated_at = ? WHERE id = ?",
    JSON.stringify(spec),
    size.width,
    size.height,
    look,
    caption,
    o.parentId ?? null,
    concept.angle,
    nowIso(),
    id,
  );
  db.event('concept', `Concept « ${concept.internalTitle} » → vidéo ${id} (composition en 6 temps)`, {ref: id, data: {concept: concept.id, hook: concept.hook, hookKind: concept.hookKind, angle: concept.angle, inspiredBy: concept.inspiredBy ?? null}});
  return id;
}

/** One concept by its parts (topic, angle, hook kind), for the CLI and the end-to-end test. */
export function conceptFor(topic: string, angle?: Angle, hookKind?: HookKind, duration: DurationTarget = 45, seed = 'manuel'): Concept {
  const c = buildConcept({topic, angle, hookKind, duration, seed});
  if (!c) throw new Error(`Aucun concept honnête pour ${topic}${angle ? ` / ${angle}` : ''}${hookKind ? ` / ${hookKind}` : ''} (contenu vérifié insuffisant pour cette combinaison)`);
  return c;
}

export {HOOK_KINDS};

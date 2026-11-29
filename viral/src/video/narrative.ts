import {wordCount} from '../core/text.js';
import {rng, sha256, shuffle} from '../core/util.js';
import {loadLibrary} from '../generate/library.js';
import type {GenStructure} from '../generate/types.js';
import {speakable} from './script.js';
import type {DurationTarget, SceneLayout, SceneRole, SceneText, VideoScene, VideoScript} from './types.js';

/**
 * The mandatory composition of every new video, in seven parts, always in this order:
 *
 *   1. HOOK            (0–3 s)   attention at once — six kinds of hooks
 *   2. CURIOSITY GAP   (3–7 s)   a reason to keep watching (an open loop, never a fake promise)
 *   3. STORYTELLING    (7–20 s)  a progression: a fictional example (labelled) or an « Imagine… » situation
 *   4. VALUE DELIVERY             concrete steps, fixes, realities or verified facts
 *   5. PAYOFF                     the answer the hook promised
 *   6. PRODUCT BRIDGE             Systeme.io, only with verified facts
 *   7. CTA                        the affiliate link (bio / channel), with the advertising disclosure
 *
 * Durations are indicative and adapt to each video. The words come from the verified library (topics, steps,
 * mistakes, myths, before/after, fictional stories, verified facts) and from original sentence frames written for
 * this composition: nothing is copied from competitors, no figure is invented, a fictional character is always
 * labelled as such, and the product line always rests on verified facts.
 */

export const BEATS = ['hook', 'curiosity', 'story', 'value', 'payoff', 'bridge', 'cta'] as const;
export type Beat = (typeof BEATS)[number];

export const BEAT_INFO: Record<Beat, {name: string; label: string; seconds: string; role: SceneRole; layout: SceneLayout}> = {
  hook: {name: 'HOOK', label: 'Accroche', seconds: '0 à 3 s', role: 'hook', layout: 'title'},
  curiosity: {name: 'CURIOSITY GAP', label: 'Raison de rester', seconds: '3 à 7 s', role: 'intro', layout: 'statement'},
  story: {name: 'STORYTELLING', label: 'Histoire', seconds: '7 à 20 s', role: 'story', layout: 'statement'},
  value: {name: 'VALUE DELIVERY', label: 'Valeur concrète', seconds: 'selon le contenu', role: 'point', layout: 'number'},
  payoff: {name: 'PAYOFF', label: 'La réponse promise', seconds: 'selon le contenu', role: 'twist', layout: 'statement'},
  bridge: {name: 'PRODUCT BRIDGE', label: 'Passage au produit', seconds: 'selon le contenu', role: 'product', layout: 'product'},
  cta: {name: 'CTA', label: 'Appel à l’action', seconds: 'fin', role: 'cta', layout: 'cta'},
};

export const HOOK_KINDS = ['question', 'surprise', 'probleme', 'demonstration', 'contraste', 'affirmation'] as const;
export type HookKind = (typeof HOOK_KINDS)[number];
export const HOOK_LABEL: Record<HookKind, string> = {
  question: 'Question intrigante',
  surprise: 'Information surprenante',
  probleme: 'Problème concret',
  demonstration: 'Démonstration visuelle',
  contraste: 'Contraste',
  affirmation: 'Affirmation intéressante',
};

export const ANGLES = ['erreurs', 'methode', 'mythe', 'avant-apres', 'definition', 'astuces', 'faits'] as const;
export type Angle = (typeof ANGLES)[number];
export const ANGLE_LABEL: Record<Angle, string> = {
  erreurs: 'Erreurs et corrections',
  methode: 'Méthode pas à pas',
  mythe: 'Idée reçue / réalité',
  'avant-apres': 'Avant / après',
  definition: 'Notion expliquée',
  astuces: 'Conseils concrets',
  faits: 'Faits vérifiés du produit',
};
const ANGLE_STRUCTURE: Record<Angle, GenStructure> = {erreurs: 'erreurs', methode: 'etapes', mythe: 'mythe-realite', 'avant-apres': 'avant-apres', definition: 'definition', astuces: 'liste', faits: 'faits'};

/** Animated diagrams the cinema engine can draw (motion design, never a still picture). */
export const GRAPHICS = ['funnel', 'flow', 'inbox', 'checklist', 'split', 'browser', 'modules', 'network', 'product', 'endcard'] as const;
export type GraphicKind = (typeof GRAPHICS)[number];

/** What one shot of the storyboard should show. Footage = licensed clip; graphic = animated diagram; product = official capture animated in a device frame. */
export interface ShotIntent {
  kind: 'footage' | 'graphic' | 'product';
  /** Stock search words (English, objects and places; never a brand, never wealth). */
  query?: string;
  /** Prompt for an AI video engine (used only when one is configured and paid for; otherwise documentation). */
  prompt?: string;
  graphic?: GraphicKind;
  /** People may appear (never in the story, bridge or call to action: nobody filmed may seem to recommend the product). */
  people?: boolean;
}

export interface ConceptItem {
  title: string;
  body: string;
  /** Second side of a before/after or myth/reality item. */
  left?: string;
  right?: string;
  factIds?: string[];
}

export interface Concept {
  id: string;
  internalTitle: string;
  topic: string;
  topicLabel: string;
  angle: Angle;
  hookKind: HookKind;
  hook: string;
  /** Verified facts the hook itself states (empty for a question or a problem). */
  hookFactIds: string[];
  /** What the hook promises; the payoff must deliver it. */
  promise: string;
  curiosity: string;
  story: {kind: 'fictif' | 'imagine'; name?: string; lines: string[]; label?: string} | null;
  items: ConceptItem[];
  payoff: string;
  payoffFactIds?: string[];
  bridge: {text: string; factIds: string[]};
  demo: GraphicKind | null;
  mechanisms: string[];
  factIds: string[];
  /** Winning videos whose mechanisms (never their words) inspired this concept. */
  inspiredBy?: string[];
}

const NUM = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix'];
const ORD_F = ['', 'première', 'deuxième', 'troisième', 'quatrième', 'cinquième'];
const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
/** Lower-cases the first letter unless the word is a name or an acronym (Systeme.io, CRM, A/B). */
export function lc(s: string): string {
  const t = s.trim();
  const first = t.split(/\s+/)[0] ?? '';
  if (/^systeme/i.test(first) || /^[A-ZÀ-Ý0-9]{2,}/.test(first) || /^[A-Z]\//.test(first) || /^\S+\s+:/.test(t)) return t;
  return t.charAt(0).toLowerCase() + t.slice(1);
}
const noEnd = (s: string) => s.trim().replace(/[.!?…:;,]+$/, '');
const sentence = (s: string) => {
  const t = s.trim();
  return !t ? '' : /[.!?…]$/.test(t) ? t : `${t}.`;
};
const firstSentence = (s: string) => (s.trim().match(/^.*?[.!?…](?=\s|$)/)?.[0] ?? s.trim()).trim();
const words = (s: string) => wordCount(speakable(s));

/** Per-topic visual vocabulary: hero shots, shots for the problem, for the method, a demo diagram and its sentence. */
const TOPIC_VISUALS: Record<string, {hero: string[]; problem: string[]; work: string[]; demo: GraphicKind; demoLine: string}> = {
  'tunnel-de-vente': {hero: ['online shopping', 'laptop website', 'shopping cart'], problem: ['empty store', 'laptop night', 'closed sign'], work: ['laptop typing', 'credit card', 'email laptop'], demo: 'funnel', demoLine: 'le chemin d’un visiteur jusqu’à l’achat'},
  'page-de-capture': {hero: ['laptop website', 'web design'], problem: ['empty mailbox', 'laptop night'], work: ['laptop typing', 'smartphone scrolling', 'keyboard typing'], demo: 'browser', demoLine: 'une page de capture se construire'},
  'idees-cadeau': {hero: ['gift box', 'notebook pen'], problem: ['empty mailbox', 'rain window'], work: ['notebook pen', 'tablet reading', 'checklist paper'], demo: 'flow', demoLine: 'ce qui se passe quand quelqu’un s’inscrit'},
  'liste-email': {hero: ['email laptop', 'email smartphone'], problem: ['empty mailbox', 'smartphone notification'], work: ['laptop typing', 'coffee laptop', 'keyboard typing'], demo: 'inbox', demoLine: 'ce qui se passe quand quelqu’un s’inscrit'},
  'formation-en-ligne': {hero: ['online learning', 'video camera'], problem: ['notebook study', 'camera tripod'], work: ['microphone podcast', 'notebook pen', 'laptop typing'], demo: 'modules', demoLine: 'une formation en ligne prendre forme'},
  'produit-numerique': {hero: ['tablet reading', 'laptop design'], problem: ['empty desk', 'laptop night'], work: ['notebook pen', 'laptop typing', 'graphic tablet'], demo: 'checklist', demoLine: 'les étapes d’un produit numérique'},
  automatisation: {hero: ['computer code', 'gears machine'], problem: ['clock time', 'paper stack'], work: ['laptop typing', 'computer network', 'keyboard typing'], demo: 'flow', demoLine: 'ce qui se passe quand quelqu’un s’inscrit'},
  contenu: {hero: ['video camera', 'notebook pen'], problem: ['smartphone scrolling', 'laptop night'], work: ['coffee laptop', 'microphone podcast', 'camera tripod'], demo: 'flow', demoLine: 'le chemin d’un post jusqu’à ta liste'},
  webinaire: {hero: ['video call', 'microphone podcast'], problem: ['empty chairs', 'clock time'], work: ['camera tripod', 'notebook pen', 'laptop typing'], demo: 'checklist', demoLine: 'les étapes d’un webinaire'},
  copywriting: {hero: ['notebook pen', 'typewriter keys'], problem: ['crumpled paper', 'laptop night'], work: ['keyboard typing', 'coffee laptop', 'writing paper'], demo: 'split', demoLine: 'deux versions du même texte'},
  'systeme-io-gratuit': {hero: ['laptop desk', 'desk workspace'], problem: ['calculator desk', 'wallet empty'], work: ['laptop typing', 'web design', 'keyboard typing'], demo: 'product', demoLine: 'ce que contient le plan gratuit'},
  'systeme-io-formules': {hero: ['laptop desk', 'desk workspace'], problem: ['calculator desk', 'notebook planning'], work: ['laptop typing', 'analytics chart', 'keyboard typing'], demo: 'product', demoLine: 'les formules côte à côte'},
  'systeme-io-fonctions': {hero: ['laptop desk', 'computer network'], problem: ['messy desk', 'paper stack'], work: ['laptop typing', 'keyboard typing', 'computer code'], demo: 'network', demoLine: 'tout ce que réunit Systeme.io'},
  affiliation: {hero: ['smartphone hand', 'network connection'], problem: ['empty desk', 'smartphone scrolling'], work: ['computer network', 'laptop typing', 'handshake'], demo: 'network', demoLine: 'comment une recommandation circule'},
  debuter: {hero: ['desk workspace', 'notebook planning'], problem: ['blank paper', 'laptop night'], work: ['laptop typing', 'coffee laptop', 'notebook pen'], demo: 'checklist', demoLine: 'les premières étapes d’un lancement'},
};
const DEFAULT_VISUALS = {hero: ['laptop desk', 'notebook pen'], problem: ['laptop night'], work: ['laptop typing'], demo: 'checklist' as GraphicKind, demoLine: 'les étapes, une par une'};
/** Shots for the open loop, the reveal and the end: still about work and screens, never landscapes off topic. */
const MOOD_SHOTS = {open: ['clock time', 'question mark', 'light bulb'], payoff: ['light bulb', 'sunrise office', 'desk workspace'], cta: ['smartphone hand', 'laptop coffee', 'smartphone desk']};

/** « Imagine… » situations for topics without a fictional story in the library (original frames, second person). */
const IMAGINE: Record<string, string[]> = {
  'idees-cadeau': ['Imagine : tu proposes « ma newsletter » en échange d’un e-mail.', 'Résultat : ton cadeau n’attire personne.', 'Puis tu offres une checklist qui règle un petit problème précis.'],
  'produit-numerique': ['Imagine : tu passes des semaines à créer ton produit numérique.', 'Le jour du lancement, il ne trouve pas d’acheteurs.', 'La fois suivante, tu demandes d’abord à ton audience ce qui la bloque.'],
  automatisation: ['Imagine : chaque nouvel inscrit attend que tu lui envoies son cadeau à la main.', 'Le soir, tu rattrapes tout ce qui a pris du retard.', 'Puis tu crées une seule règle : à l’inscription, l’e-mail part tout seul.'],
  contenu: ['Imagine : tu publies tous les jours depuis des semaines.', 'Des vues, mais aucun client.', 'Puis chaque post invite à récupérer un guide offert.'],
  webinaire: ['Imagine : ton webinaire commence par vingt minutes sur toi.', 'À la moitié, la salle s’est vidée.', 'La fois suivante, tu commences par le problème de ton public.'],
  copywriting: ['Imagine : ta page de vente liste toutes les fonctions de ton offre.', 'Personne ne réagit.', 'Tu la réécris en partant du problème de ton client.'],
  'systeme-io-gratuit': ['Imagine : tu veux tester une idée sans sortir ta carte bancaire.', 'Tu hésites à payer un outil avant d’avoir vendu.', 'Tu cherches donc de quoi démarrer sans payer.'],
  'systeme-io-formules': ['Imagine : ton activité grandit et ton plan gratuit devient trop petit.', 'Tu hésites entre les formules.', 'Alors tu compares ce que chacune inclut.'],
  'systeme-io-fonctions': ['Imagine : une appli pour tes pages, une autre pour tes e-mails, une troisième pour tes cours.', 'Tu jongles entre plusieurs outils.', 'Puis tu réunis tout au même endroit.'],
  affiliation: ['Imagine : tes clients sont contents, mais tu es le seul à parler de ton produit.', 'Tes ventes dépendent de tes seuls posts.', 'Puis tu proposes à tes clients de le recommander, avec une commission.'],
};

/**
 * Open loops. Each one only promises what the video really delivers (a payoff, a fix per mistake, the steps in
 * order): no « most people… » statistic, no « this changes everything » claim.
 */
const CURIOSITY: Record<Angle | 'story' | 'any', string[]> = {
  erreurs: ['Il y en a {n}. Je te donne la correction de chacune.', 'Il y a un piège. Je te le montre juste après.'],
  methode: ['{N} étapes, dans l’ordre. La réponse arrive à la fin.', 'Suis-les dans l’ordre. Je te donne la clé à la fin.'],
  mythe: ['{N} idées reçues. Et ce qui est vrai à la place.', 'On démêle le vrai du faux. La réponse arrive à la fin.'],
  'avant-apres': ['Regarde bien la différence, point par point.', 'Même sujet, deux façons de faire. La clé arrive à la fin.'],
  definition: ['En moins d’une minute, tu vas comprendre.', 'Je te l’explique simplement. La clé arrive à la fin.'],
  astuces: ['{N} conseils. Garde le dernier en tête.', 'Note-les. La clé arrive à la fin.'],
  faits: ['Tout est vérifié sur le site officiel. Regarde bien le dernier point.', 'Uniquement des faits vérifiés. La réponse arrive à la fin.'],
  story: ['Mais avant la réponse, regarde ce qui est arrivé à {name}.', 'Pour comprendre, regarde l’histoire de {name}.'],
  any: ['La réponse tient en une phrase. Elle arrive à la fin.', 'Reste jusqu’au bout : la clé est à la fin.'],
};
// Claims about what « most people » do are statistics nobody measured: any frame saying so is refused.
const UNPROVEN = /presque personne|beaucoup (l’|l')ignorent|on l’entend partout|la plupart|tout le monde|toujours|jamais personne|change tout/i;

const PAYOFF_PREFIX: Record<HookKind, string> = {
  question: 'La réponse :',
  surprise: 'Voilà ce qu’il faut retenir :',
  probleme: 'La solution :',
  demonstration: 'Tu l’as vu :',
  contraste: 'Toute la différence est là :',
  affirmation: 'Retiens ça :',
};

const BRIDGE_LEADS = ['Pour mettre ça en place :', 'Et pour le faire concrètement :', 'Pour construire tout ça :', 'Côté outil :'];
const GENERIC_BRIDGE = {text: 'Systeme.io réunit tunnels de vente, e-mails et formations au même endroit.', factIds: ['feature.funnels', 'feature.email-marketing', 'feature.courses']};
const FREE_LINE = {text: 'Il existe un plan gratuit, sans carte bancaire.', factIds: ['plan.free.exists', 'plan.free.no-card']};

interface TopicLike {
  id: string;
  label: string;
  vars: Record<string, string>;
  definition?: {title: string; body: string};
  steps?: Array<{title: string; body: string}>;
  tips?: Array<{title: string; body: string}>;
  mistakes?: Array<{title: string; fix: string}>;
  myths?: Array<{myth: string; reality: string}>;
  beforeAfter?: Array<{before: string; after: string}>;
  story?: {title: string; setup: string; problem: string; turn: string; lesson: string};
  factItems?: Array<{title: string; body: string; factIds?: string[]}>;
  facts?: string[];
  productLine?: {text: string; factIds: string[]} | null;
}

/** Angles that have enough verified material in a topic (at least two items). */
export function anglesFor(t: TopicLike): Angle[] {
  const out: Angle[] = [];
  if ((t.mistakes?.length ?? 0) >= 2) out.push('erreurs');
  if ((t.steps?.length ?? 0) >= 2) out.push('methode');
  if ((t.myths?.length ?? 0) >= 2) out.push('mythe');
  if ((t.beforeAfter?.length ?? 0) >= 2) out.push('avant-apres');
  if (t.definition && ((t.steps?.length ?? 0) + (t.tips?.length ?? 0)) >= 2) out.push('definition');
  if ((t.tips?.length ?? 0) >= 2) out.push('astuces');
  if ((t.factItems?.length ?? 0) >= 2) out.push('faits');
  return out;
}

function itemsFor(t: TopicLike, angle: Angle, n: number, rand: () => number): ConceptItem[] {
  // Steps keep their order (the first n steps); other lists are sampled, the order kept as written.
  const sample = <T>(xs: T[]) => {
    if (xs.length <= n) return xs;
    const idx = shuffle(rand, xs.map((_, i) => i)).slice(0, n).sort((a, b) => a - b);
    return idx.map((i) => xs[i]);
  };
  switch (angle) {
    case 'erreurs':
      return sample(t.mistakes ?? []).map((m) => ({title: noEnd(m.title), body: firstSentence(m.fix), factIds: (m as any).factIds}));
    case 'methode':
      return (t.steps ?? []).slice(0, n).map((s) => ({title: noEnd(s.title), body: firstSentence(s.body), factIds: (s as any).factIds}));
    case 'mythe':
      return sample(t.myths ?? []).map((m) => ({title: noEnd(m.myth), body: firstSentence(m.reality), left: noEnd(m.myth), right: firstSentence(m.reality), factIds: (m as any).factIds}));
    case 'avant-apres':
      return sample(t.beforeAfter ?? []).map((b) => ({title: noEnd(b.after), body: '', left: noEnd(b.before), right: noEnd(b.after), factIds: (b as any).factIds}));
    case 'definition': {
      const rest = [...(t.steps ?? []), ...(t.tips ?? [])];
      return [{title: noEnd(t.definition!.title), body: firstSentence(t.definition!.body)}, ...rest.slice(0, n - 1).map((s) => ({title: noEnd(s.title), body: firstSentence(s.body), factIds: (s as any).factIds}))];
    }
    case 'astuces':
      return sample(t.tips ?? []).map((s) => ({title: noEnd(s.title), body: firstSentence(s.body), factIds: (s as any).factIds}));
    case 'faits':
      return (t.factItems ?? []).slice(0, n).map((f) => ({title: noEnd(f.title), body: firstSentence(f.body), factIds: f.factIds}));
  }
}

interface Ctx {
  t: TopicLike;
  v: Record<string, string>;
  angle: Angle;
  items: ConceptItem[];
  n: number;
  demoLine: string;
}

type HookFrame = string | {text: string; factIds: string[]} | null;
const firstClause = (s: string) => noEnd(s.split(/[:;,]/)[0] ?? s);

/** Hook frames by kind. Each returns null when the topic lacks what it needs; hooks longer than 11 spoken words are dropped. */
const HOOK_FRAMES: Record<HookKind, Array<(c: Ctx) => HookFrame>> = {
  question: [
    (c) => `Pourquoi ${c.v.probleme} ?`,
    (c) => (c.angle === 'definition' ? `${cap(c.v.theme)}, tu sais vraiment ce que c’est ?` : null),
    (c) => (c.angle === 'methode' ? `Par où commencer pour ${c.v.action} ?` : null),
    (c) => (c.angle === 'mythe' ? `Et si ce qu’on t’a dit sur ${c.v.theme} était faux ?` : null),
    (c) => (c.angle === 'erreurs' ? `Et si tu faisais cette erreur avec ${c.v.sujet} ?` : null),
    (c) => (c.angle === 'astuces' || c.angle === 'avant-apres' ? `Tu veux ${c.v.action} ?` : null),
    (c) => (c.angle === 'faits' && /gratuit/.test(c.t.id) ? {text: 'Que peux-tu faire avec Systeme.io sans payer ?', factIds: ['plan.free.exists']} : null),
    (c) => (c.angle === 'faits' && /formules/.test(c.t.id) ? 'Combien coûte vraiment Systeme.io ?' : null),
    (c) => (c.angle === 'faits' && /fonctions/.test(c.t.id) ? 'Systeme.io, ça sert à quoi ?' : null),
  ],
  surprise: [
    (c) => (c.angle === 'erreurs' ? `${cap(c.items[0].title)} ? C’est une erreur.` : null),
    (c) => (c.angle === 'faits' && /gratuit/.test(c.t.id) ? {text: 'Systeme.io a un plan à 0 €, sans carte bancaire.', factIds: ['plan.free.price', 'plan.free.no-card']} : null),
    (c) => (c.angle === 'faits' && /formules/.test(c.t.id) ? {text: 'La formule Startup de Systeme.io coûte 17 € par mois.', factIds: ['plan.startup.price']} : null),
    (c) => (c.angle === 'faits' && /fonctions/.test(c.t.id) ? {text: 'Tunnels, e-mails, formations : Systeme.io fait tout ça.', factIds: ['feature.funnels', 'feature.email-marketing', 'feature.courses']} : null),
    (c) => (c.angle === 'mythe' ? `${cap(noEnd(c.items[0].body))}.` : null),
    (c) => (c.angle === 'definition' && c.t.definition && words(firstClause(c.t.definition.body)) <= 6 ? `${cap(c.v.objet)} ? ${cap(firstClause(c.t.definition.body))}.` : null),
  ],
  probleme: [
    (c) => `${cap(c.v.probleme)} ?`,
    (c) => `Si ${c.v.probleme}, regarde ça.`,
    (c) => (c.angle === 'erreurs' ? `${cap(c.v.probleme)} ? Voici pourquoi.` : null),
  ],
  demonstration: [(c) => `Regarde ${c.demoLine}.`, (c) => `Regarde ${c.demoLine}, étape par étape.`],
  contraste: [
    (c) => (c.angle === 'avant-apres' && !/^systeme-io/.test(c.t.id) ? `${cap(c.v.theme)} : deux façons de faire. Regarde la différence.` : null),
    (c) => (c.angle === 'mythe' ? `« ${noEnd(c.items[0].left ?? c.items[0].title)} » Pas forcément.` : null),
    (c) => (c.angle === 'erreurs' ? 'Ce que tu fais, et ce qu’il faudrait faire.' : null),
  ],
  affirmation: [
    (c) => (c.angle === 'erreurs' && words(c.items[0].body) <= 11 ? c.items[0].body : null),
    (c) => (c.angle === 'astuces' || c.angle === 'methode' ? `Mon conseil pour ${c.v.sujet} : ${lc(c.items[0].title)}.` : null),
    (c) => (c.t.story && words(firstSentence(c.t.story.lesson)) <= 12 ? firstSentence(c.t.story.lesson) : null),
    (c) => (c.angle === 'mythe' && words(c.items[0].body) <= 12 ? c.items[0].body : null),
  ],
};

/** « Inscription → e-mail de bienvenue » is said « Déclencheur : inscription. Action : e-mail de bienvenue. » */
export function spokenBody(body: string): string {
  const m = body.match(/^(.+?)\s*→\s*(.+)$/);
  return m ? `Déclencheur : ${lc(noEnd(m[1]))}. Action : ${lc(sentence(m[2]))}` : body;
}

function itemNarration(angle: Angle, it: ConceptItem, k: number, n: number): {spoken: string; text: SceneText; emphasis: string[]} {
  // The last item is announced as the last one, never as « the most important » (nothing measured says so).
  const last = k === n && n >= 3 ? (angle === 'astuces' ? 'Et le dernier. ' : 'Et la dernière. ') : '';
  it = {...it, body: spokenBody(it.body)};
  switch (angle) {
    case 'erreurs':
      return {spoken: `${last}Erreur ${k} : ${lc(it.title)}. ${it.body}`, text: {number: k, label: 'Erreur', title: cap(it.title), body: it.body}, emphasis: []};
    case 'methode':
      return {spoken: `Étape ${k} : ${lc(it.title)}. ${it.body}`, text: {number: k, label: 'Étape', title: cap(it.title), body: it.body}, emphasis: []};
    case 'mythe':
      return {spoken: `« ${sentence(it.left ?? it.title)} » En réalité, ${lc(it.right ?? it.body)}`, text: {number: k, leftLabel: 'Idée reçue', left: cap(it.left ?? it.title), rightLabel: 'En réalité', right: it.right ?? it.body}, emphasis: []};
    case 'avant-apres':
      return {spoken: `Avant, ${lc(it.left ?? '')}. Après, ${lc(it.right ?? it.title)}.`, text: {number: k, leftLabel: 'Avant', left: cap(it.left ?? ''), rightLabel: 'Après', right: cap(it.right ?? it.title)}, emphasis: []};
    case 'definition':
      return k === 1 ? {spoken: `${it.body}`, text: {label: 'Définition', title: cap(it.title), body: it.body}, emphasis: []} : {spoken: `${cap(it.title)}. ${it.body}`, text: {number: k - 1, label: 'Point clé', title: cap(it.title), body: it.body}, emphasis: []};
    case 'astuces':
      return {spoken: `${last}${cap(it.title)}. ${it.body}`, text: {number: k, label: 'Conseil', title: cap(it.title), body: it.body}, emphasis: []};
    case 'faits':
      return {spoken: `${cap(it.title)}. ${it.body}`, text: {number: k, label: 'Vérifié', title: cap(it.title), body: it.body}, emphasis: []};
  }
}

/** One-sentence lessons for the topics whose library entry has no fictional story (original advice, no figure). */
const LESSONS: Record<string, {text: string; factIds?: string[]}> = {
  'idees-cadeau': {text: 'Un bon cadeau règle un petit problème précis, tout de suite.'},
  'produit-numerique': {text: 'Un produit se vend mieux quand il répond à une question que ton audience se pose déjà.'},
  automatisation: {text: 'Automatise d’abord ce que tu répètes chaque jour, une règle à la fois.'},
  contenu: {text: 'Chaque contenu doit mener quelque part : vers ta liste, pas seulement vers des vues.'},
  webinaire: {text: 'Un webinaire doit d’abord aider : l’offre vient à la fin.'},
  copywriting: {text: 'Parle du problème de ton client avant de parler de ton offre.'},
  'systeme-io-gratuit': {text: 'Tu peux démarrer sans payer, et changer de formule plus tard.', factIds: ['plan.free.exists']},
  'systeme-io-formules': {text: 'Choisis la formule selon ce dont tu as besoin aujourd’hui, pas dans un an.'},
  'systeme-io-fonctions': {text: 'Tes pages, tes e-mails et tes formations peuvent tenir dans un seul outil.', factIds: ['feature.funnels', 'feature.email-marketing', 'feature.courses']},
  affiliation: {text: 'Tes clients contents peuvent parler de ton produit à ta place.'},
};

function payoffLine(c: Ctx, hookText: string): {text: string; factIds: string[]} {
  const own = LESSONS[c.t.id];
  let line = c.t.story?.lesson ? {text: lc(firstSentence(c.t.story.lesson)), factIds: [] as string[]} : own ? {text: lc(own.text), factIds: own.factIds ?? []} : {text: sentence(lc(c.items[0].body || c.items[0].title)), factIds: c.items[0].factIds ?? []};
  // The payoff never repeats the hook word for word.
  if (speakable(line.text).toLowerCase() === speakable(hookText).toLowerCase()) line = {text: sentence(lc(c.items[0].body || c.items[0].title)), factIds: c.items[0].factIds ?? []};
  return line;
}

export interface ConceptOptions {
  /** At most this many items (set when the script would be too long for the duration). */
  maxItems?: number;
  topic: string;
  angle?: Angle;
  hookKind?: HookKind;
  duration?: DurationTarget;
  seed: string;
  inspiredBy?: string[];
}

/** Items that fit the duration: 2 for short videos, 3 above 35 s. */
export function itemsForDuration(duration: number): number {
  return duration >= 40 ? 3 : 2;
}

/**
 * One original concept: topic × angle × hook kind, with its items, story, payoff and product bridge. Returns null
 * when the topic cannot honestly support this angle or this kind of hook (missing verified material).
 */
export function buildConcept(o: ConceptOptions): Concept | null {
  const lib = loadLibrary();
  const t = lib.topics.find((x: any) => x.id === o.topic) as TopicLike | undefined;
  if (!t) throw new Error(`Sujet inconnu : ${o.topic}`);
  const rand = rng(`${o.seed}:${o.topic}:${o.angle}:${o.hookKind}`);
  const angles = anglesFor(t);
  const angle = o.angle ?? angles[Math.floor(rand() * angles.length)];
  if (!angle || !angles.includes(angle)) return null;
  const n = Math.min(itemsForDuration(o.duration ?? 45), o.maxItems ?? 3);
  const items = itemsFor(t, angle, n, rand);
  if (items.length < 2) return null;
  const vis = TOPIC_VISUALS[t.id] ?? DEFAULT_VISUALS;
  const ctx: Ctx = {t, v: t.vars, angle, items, n: items.length, demoLine: vis.demoLine};
  const kinds = o.hookKind ? [o.hookKind] : shuffle(rand, [...HOOK_KINDS]);
  let hookKind: HookKind | null = null;
  let hook = '';
  let hookFacts: string[] = [];
  for (const k of kinds) {
    const frames = shuffle(
      rand,
      HOOK_FRAMES[k]
        .map((f) => f(ctx))
        .map((x) => (typeof x === 'string' ? {text: x, factIds: [] as string[]} : x))
        .filter((x): x is {text: string; factIds: string[]} => !!x && words(x.text) <= 11 && !UNPROVEN.test(x.text)),
    );
    if (frames.length) {
      hookKind = k;
      hook = frames[0].text;
      hookFacts = frames[0].factIds;
      break;
    }
  }
  if (!hookKind) return null;
  // A fact the hook already states is not said again as the first item (verified facts topics).
  if (angle === 'faits' && hookFacts.length && (items[0]?.factIds ?? []).some((f) => hookFacts.includes(f))) {
    const more = itemsFor(t, angle, items.length + 1, rand).slice(1);
    if (more.length >= 2) items.splice(0, items.length, ...more);
  }
  // Story: the library's fictional character when there is one, else an « Imagine… » situation.
  let story: Concept['story'] = null;
  if (t.story) {
    const name = /:\s*([A-ZÀ-Ý][a-zà-ÿ]+)/.exec(t.story.setup)?.[1];
    story = {kind: 'fictif', name, label: 'Exemple fictif', lines: [sentence(`${noEnd(t.story.setup)}`), firstSentence(t.story.problem), firstSentence(t.story.turn)]};
  } else if (IMAGINE[t.id]) story = {kind: 'imagine', lines: IMAGINE[t.id]};
  const fill = (x: string) => x.replace('{n}', NUM[items.length] ?? String(items.length)).replace('{N}', cap(NUM[items.length] ?? String(items.length))).replace('{ordLast}', ORD_F[items.length] ?? 'dernière');
  const curiosityPool = [
    ...(story?.kind === 'fictif' && story.name ? CURIOSITY.story.map((x) => x.replace('{name}', story!.name!)) : []),
    ...CURIOSITY[angle].map(fill),
    ...CURIOSITY.any,
  ].filter((x) => !UNPROVEN.test(x));
  const curiosity = curiosityPool[Math.floor(rand() * curiosityPool.length)];
  const pay = payoffLine(ctx, hook);
  const payoff = `${PAYOFF_PREFIX[hookKind]} ${pay.text}`;
  // The bridge does not repeat the hook's fact (« 0 €, sans carte bancaire » said once is enough).
  const product = t.productLine && !t.productLine.factIds.some((f) => hookFacts.includes(f)) ? t.productLine : GENERIC_BRIDGE;
  const lead = BRIDGE_LEADS[Math.floor(rand() * BRIDGE_LEADS.length)];
  const mentionsFree = /gratuit/i.test(product.text) || hookFacts.some((f) => f.startsWith('plan.free'));
  // After a colon the sentence goes on in lower case; a product line that does not name Systeme.io gets the name first.
  const productSentence = /systeme/i.test(product.text) ? lc(product.text) : `Systeme.io. ${cap(product.text)}`;
  const bridgeText = `${lead} ${productSentence}${mentionsFree ? '' : ` ${FREE_LINE.text}`}`;
  const bridgeFacts = [...product.factIds, ...(mentionsFree ? [] : FREE_LINE.factIds)];
  const factIds = [...new Set([...hookFacts, ...items.flatMap((i) => i.factIds ?? []), ...pay.factIds, ...bridgeFacts])];
  const mechanisms = [
    `accroche : ${HOOK_LABEL[hookKind].toLowerCase()}`,
    'boucle ouverte (la réponse arrive à la fin)',
    story ? (story.kind === 'fictif' ? 'histoire d’un personnage fictif signalé' : 'situation imaginée à la deuxième personne') : 'pas d’histoire (contenu court)',
    `${ANGLE_LABEL[angle].toLowerCase()} (${items.length} éléments)`,
    hookKind === 'demonstration' ? `démonstration animée (${vis.demo})` : 'plans vidéo et animations sur chaque idée',
    'réponse explicite à l’accroche',
    'produit présenté avec des faits vérifiés',
  ];
  // Length: about 2.55 spoken words per second; a script clearly too long for its duration loses one item.
  const budget = Math.round((o.duration ?? 45) * 0.88 * 2.55);
  const estimate = words(hook) + words(curiosity) + (story ? words(`${story.lines[0]} ${story.lines[1] ?? ''}`) : 0) + items.reduce((a, it, i) => a + words(itemNarration(angle, it, i + 1, items.length).spoken), 0) + words(payoff) + words(bridgeText) + 6;
  if (estimate > budget * 1.15 && items.length > 2) return buildConcept({...o, angle, hookKind, maxItems: items.length - 1});
  const id = `cpt_${sha256([t.id, angle, hookKind, hook, items.map((i) => i.title).join('|')].join('§')).slice(0, 12)}`;
  return {
    id,
    internalTitle: `${t.label} · ${ANGLE_LABEL[angle]} · ${HOOK_LABEL[hookKind]}`,
    topic: t.id,
    topicLabel: t.label,
    angle,
    hookKind,
    hook,
    hookFactIds: hookFacts,
    promise: hookKind === 'question' ? `répondre à « ${hook} »` : hookKind === 'probleme' ? `résoudre : ${noEnd(t.vars.probleme)}` : hookKind === 'demonstration' ? `montrer ${vis.demoLine}` : `expliquer « ${noEnd(hook)} »`,
    curiosity,
    story,
    items,
    payoff,
    payoffFactIds: pay.factIds,
    bridge: {text: bridgeText, factIds: bridgeFacts},
    demo: hookKind === 'demonstration' || angle === 'avant-apres' ? (angle === 'avant-apres' ? 'split' : vis.demo) : null,
    mechanisms,
    factIds,
    inspiredBy: o.inspiredBy,
  };
}

/** Every honest concept of the library (topic × angle × hook kind), for planning batches without repeats. */
export function allConcepts(seed: string, duration: DurationTarget = 45, topics?: string[]): Concept[] {
  const lib = loadLibrary();
  const out: Concept[] = [];
  for (const t of lib.topics as TopicLike[]) {
    if (topics?.length && !topics.includes(t.id)) continue;
    for (const angle of anglesFor(t)) for (const hookKind of HOOK_KINDS) {
      const c = buildConcept({topic: t.id, angle, hookKind, duration, seed});
      if (c) out.push(c);
    }
  }
  const seen = new Set<string>();
  return out.filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
}

/**
 * Another hook of a given kind for the SAME concept (same items, story, payoff body): the A/B variants change the
 * hook and nothing else (the payoff keeps its answer, only its lead follows the new hook).
 */
export function alternativeHook(c: Concept, kind: HookKind, seed = 'ab'): {kind: HookKind; hook: string; factIds: string[]; payoff: string; demo: GraphicKind | null} | null {
  const lib = loadLibrary();
  const t = lib.topics.find((x: any) => x.id === c.topic) as TopicLike | undefined;
  if (!t) return null;
  const vis = TOPIC_VISUALS[t.id] ?? DEFAULT_VISUALS;
  const ctx: Ctx = {t, v: t.vars, angle: c.angle, items: c.items, n: c.items.length, demoLine: vis.demoLine};
  const frames = shuffle(
    rng(`${seed}:${kind}`),
    HOOK_FRAMES[kind]
      .map((f) => f(ctx))
      .map((x) => (typeof x === 'string' ? {text: x, factIds: [] as string[]} : x))
      .filter((x): x is {text: string; factIds: string[]} => !!x && words(x.text) <= 11 && !UNPROVEN.test(x.text) && x.text !== c.hook),
  );
  if (!frames.length) return null;
  const body = c.payoff.replace(/^[^:]*:\s*/, '');
  return {kind, hook: frames[0].text, factIds: frames[0].factIds, payoff: `${PAYOFF_PREFIX[kind]} ${body}`, demo: kind === 'demonstration' ? vis.demo : c.angle === 'avant-apres' ? 'split' : null};
}

export interface StoryboardRow {
  scene: number;
  beat: Beat;
  part: string;
  seconds: string;
  narration: string;
  onScreen: string;
  shots: ShotIntent[];
  sound: string;
}

/** Shots wanted for one scene, by beat (the edit decides how many fit the real narration). */
function shotsFor(beat: Beat, c: Concept, k: number): ShotIntent[] {
  const vis = TOPIC_VISUALS[c.topic] ?? DEFAULT_VISUALS;
  const pick = (xs: string[], i: number) => xs[i % xs.length];
  const prompt = (q: string) => `Vertical 9:16 cinematic shot, ${q}, natural light, shallow depth of field, slow camera move, no text, no logo, no recognizable person`;
  const footage = (q: string, people = false): ShotIntent => ({kind: 'footage', query: q, prompt: prompt(q), people});
  switch (beat) {
    case 'hook':
      return c.hookKind === 'demonstration' && c.demo ? [{kind: 'graphic', graphic: c.demo}, footage(pick(vis.hero, k))] : c.hookKind === 'contraste' && c.demo === 'split' ? [{kind: 'graphic', graphic: 'split'}, footage(pick(vis.hero, k))] : [footage(pick(vis.hero, k), true), footage(pick(vis.problem, k), true)];
    case 'curiosity':
      return [footage(pick(vis.hero, k + 1), true), footage(pick(MOOD_SHOTS.open, k))];
    case 'story':
      return [footage(pick(vis.problem, k)), footage(pick(vis.work, k)), footage(pick(vis.problem, k + 1))];
    case 'value':
      return c.angle === 'avant-apres' || c.angle === 'mythe' ? [{kind: 'graphic', graphic: 'split'}, footage(pick(vis.work, k), true)] : [footage(pick(vis.work, k), true), {kind: 'graphic', graphic: k === 1 && c.demo && c.demo !== 'split' ? c.demo : 'checklist'}, footage(pick(vis.hero, k))];
    case 'payoff':
      return [footage(pick(vis.work, k + 1), true), footage(pick(MOOD_SHOTS.payoff, k))];
    case 'bridge':
      return [{kind: 'product', graphic: 'product'}, footage(pick(vis.hero, k + 1))];
    case 'cta':
      // The end card is drawn over a moving shot (never on a still background).
      return [footage(pick(MOOD_SHOTS.cta, k))];
  }
}

export interface NarrativeOptions {
  duration: DurationTarget;
  cta: string;
  linkHint: string;
  hashtags: string[];
  seed: string;
}

/** The full 7-part script of a concept: scenes (one per spoken unit), on-screen texts, shot intents, storyboard. */
export function scriptFromConcept(c: Concept, o: NarrativeOptions): VideoScript & {beats: Beat[]; storyboard: StoryboardRow[]} {
  const scenes: Array<VideoScene & {beat: Beat; shots: ShotIntent[]}> = [];
  const push = (beat: Beat, spoken: string, text: SceneText, emphasis: string[] = [], factIds: string[] = [], layout?: SceneLayout) => {
    const info = BEAT_INFO[beat];
    scenes.push({beat, role: info.role, layout: layout ?? info.layout, narration: speakable(spoken), text, emphasis, visual: {mode: 'stock'}, factIds, shots: shotsFor(beat, c, scenes.length)});
  };
  // 1. HOOK
  push('hook', c.hook, {title: c.hook}, emphasisOf(c.hook), c.hookFactIds ?? []);
  // 2. CURIOSITY GAP
  push('curiosity', c.curiosity, {title: c.curiosity});
  // 3. STORYTELLING — one or two scenes depending on the room left.
  const budget = Math.round(o.duration * 0.88 * 2.55);
  const fixed = words(c.hook) + words(c.curiosity) + words(c.payoff) + words(c.bridge.text) + words(o.cta) + c.items.reduce((a, it, i) => a + words(itemNarration(c.angle, it, i + 1, c.items.length).spoken), 0);
  if (c.story) {
    const [a, b, turn] = c.story.lines;
    const full = `${a} ${b}`;
    const room = budget - fixed;
    const who = c.story.kind === 'fictif' ? `${c.story.name ? `${c.story.name}, ` : ''}personnage fictif` : undefined;
    push('story', full, {label: c.story.label, title: b ?? a, note: who}, [], [], 'statement');
    if (turn && room - words(full) >= words(turn)) push('story', turn, {label: c.story.label, title: turn, note: who}, [], [], 'statement');
  }
  // 4. VALUE DELIVERY
  c.items.forEach((it, i) => {
    const x = itemNarration(c.angle, it, i + 1, c.items.length);
    const compare = it.left !== undefined && it.right !== undefined;
    push('value', x.spoken, x.text, x.emphasis, it.factIds ?? [], compare ? 'compare' : x.text.number ? 'number' : 'statement');
  });
  // 5. PAYOFF
  push('payoff', c.payoff, {label: c.payoff.split(':')[0], title: c.payoff.split(':').slice(1).join(':').trim() || c.payoff}, emphasisOf(c.payoff), c.payoffFactIds ?? []);
  // 6. PRODUCT BRIDGE
  push('bridge', c.bridge.text, {product: {title: 'Systeme.io', body: c.bridge.text.replace(/^[^:]*:\s*/, '')}, note: 'Lien affilié'}, ['Systeme.io'], c.bridge.factIds);
  // 7. CTA
  const ctaSpoken = o.linkHint === 'chaîne' ? 'Le lien est sur ma chaîne.' : 'Le lien est dans ma bio.';
  push('cta', ctaSpoken, {title: o.cta, label: 'Publicité'}, [o.linkHint]);

  const factIds = [...new Set(scenes.flatMap((s) => s.factIds))];
  const total = scenes.reduce((a, s) => a + words(s.narration), 0);
  const storyboard: StoryboardRow[] = scenes.map((s, i) => ({
    scene: i + 1,
    beat: s.beat,
    part: BEAT_INFO[s.beat].name,
    seconds: BEAT_INFO[s.beat].seconds,
    narration: s.narration,
    onScreen: [s.text.label, s.text.title, s.text.left && `${s.text.leftLabel} : ${s.text.left}`, s.text.right && `${s.text.rightLabel} : ${s.text.right}`, s.text.product?.body].filter(Boolean).join(' · '),
    shots: s.shots,
    sound: s.beat === 'hook' ? 'impact au premier mot, musique en retrait' : s.beat === 'story' ? 'musique qui entre (batterie après l’accroche)' : s.beat === 'payoff' ? 'montée avant la révélation, scintillement' : s.beat === 'cta' ? 'fin musicale sous l’appel à l’action' : 'effets de transition dans les pauses',
  }));
  const caption = [c.hook, '', ...c.items.map((it) => `→ ${cap(it.right ?? it.title)}`)].join('\n');
  return {
    format: 'cinema',
    duration: o.duration,
    language: 'fr',
    title: c.internalTitle,
    hook: c.hook,
    hookType: c.hookKind,
    topic: c.topic,
    topicLabel: c.topicLabel,
    structure: ANGLE_STRUCTURE[c.angle],
    scenes,
    caption,
    hashtags: o.hashtags,
    cta: o.cta,
    factIds,
    engine: 'composition-7-temps',
    words: {target: budget, actual: total},
    notes: total > budget * 1.25 ? [`Script de ${total} mots pour ${budget} prévus : la vidéo dépassera un peu ${o.duration} s (rien n’est coupé au milieu d’une idée).`] : [],
    concept: c,
    beats: scenes.map((s) => s.beat),
    storyboard,
  } as any;
}

function emphasisOf(text: string): string[] {
  return text
    .replace(/[^\p{L}\p{N}' -]/gu, ' ')
    .split(/\s+/)
    .filter((x) => x.length >= 5 && !/^(c'est|avec|pour|dans|cette|leurs|votre|notre|quand|comme|toute|tous|faire|parce|regarde)$/i.test(x))
    .sort((a, b) => b.length - a.length)
    .slice(0, 2);
}

/**
 * Composition check: the seven parts present, in order, the hook short enough to be said in about 3 seconds, the
 * curiosity gap before the story, the payoff after the value, the product bridge backed by verified facts and the
 * call to action last. Returns the problems (empty = composition respected).
 */
export function checkComposition(script: {scenes: Array<{narration: string; factIds?: string[]; beat?: Beat}>; beats?: Beat[]}): string[] {
  const beats = (script.beats ?? script.scenes.map((s) => s.beat)).filter(Boolean) as Beat[];
  const problems: string[] = [];
  if (!beats.length) return ['aucune partie de la composition en 7 temps (ancien format)'];
  for (const b of BEATS) if (!beats.includes(b)) problems.push(`partie manquante : ${BEAT_INFO[b].name} (${BEAT_INFO[b].label})`);
  const order = beats.map((b) => BEATS.indexOf(b));
  for (let i = 1; i < order.length; i++) if (order[i] < order[i - 1]) problems.push(`ordre non respecté : ${BEAT_INFO[beats[i]].name} après ${BEAT_INFO[beats[i - 1]].name}`);
  const hook = script.scenes.find((_, i) => beats[i] === 'hook');
  if (hook && wordCount(hook.narration) > 12) problems.push(`accroche de ${wordCount(hook.narration)} mots : trop longue pour être dite en 3 secondes`);
  const bridge = script.scenes.find((_, i) => beats[i] === 'bridge');
  if (bridge && !(bridge.factIds ?? []).length) problems.push('passage au produit sans fait vérifié');
  return problems;
}

/** Plain-language summary of the composition for the dashboard and the reports. */
export function compositionGuide() {
  return BEATS.map((b) => ({partie: BEAT_INFO[b].name, role: BEAT_INFO[b].label, duree: BEAT_INFO[b].seconds}));
}

export const CONCEPT_NUM = NUM;

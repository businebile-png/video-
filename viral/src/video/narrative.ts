import {wordCount} from '../core/text.js';
import {rng, sha256, shuffle} from '../core/util.js';
import {loadLibrary} from '../generate/library.js';
import type {GenStructure} from '../generate/types.js';
import {speakable} from './script.js';
import type {DurationTarget, SceneLayout, SceneRole, SceneText, VideoScene, VideoScript} from './types.js';

/**
 * The mandatory composition of every new video, in six parts, always in this order:
 *
 *   1. L'ACCROCHE                 (0–3 s)  attention at once: a question, a surprise, an intriguing statement or an
 *                                           unexpected situation
 *   2. DONNER ENVIE DE CONTINUER  (3–6 s)  a piece of information that makes the viewer want the rest
 *                                           (« Et pourtant… »), never a promise the video does not keep
 *   3. APPORTER DE LA VALEUR                explain, tell (a labelled fictional example or an « Imagine… »
 *                                           situation), demonstrate or present, with a new shot every 1.5 to 3 s
 *   4. LA RÉVÉLATION                        the most interesting piece: the answer to the hook, with the animated
 *                                           demonstration when the topic has one
 *   5. PRÉSENTER LA SOLUTION                Systeme.io brought in naturally, with the need it answers (verified facts)
 *   6. L'APPEL À L'ACTION                   a clear invitation to check the link in bio to discover the product,
 *                                           with the advertising disclosure on screen
 *
 * Durations are indicative and adapt to each video. The words come from the verified library (topics, steps,
 * mistakes, myths, before/after, fictional stories, verified facts) and from original sentence frames written for
 * this composition: nothing is copied from competitors, no figure is invented, a fictional character is always
 * labelled as such, an intriguing hook never claims what nobody measured (« personne ne te parle de… » is replaced
 * by a statement or a situation the video then explains), and the solution always rests on verified facts.
 */

export const BEATS = ['hook', 'curiosity', 'value', 'reveal', 'solution', 'cta'] as const;
export type Beat = (typeof BEATS)[number];
/** Parts of the earlier 7-part composition (videos made before the 6 parts) and the part they belong to now. */
export type LegacyBeat = 'story' | 'payoff' | 'bridge';
export const LEGACY_BEATS: Record<LegacyBeat, Beat> = {story: 'value', payoff: 'reveal', bridge: 'solution'};
/** The 6-part beat of a scene, whatever composition it was written with (null when it has none). */
export function beatOf(b: string | null | undefined): Beat | null {
  if (!b) return null;
  if ((BEATS as readonly string[]).includes(b)) return b as Beat;
  return (LEGACY_BEATS as Record<string, Beat>)[b] ?? null;
}

/** French name of a scene's part for the dashboards (old 7-part beats included). */
export function partName(b: string | null | undefined, part?: string | null): string {
  const n = beatOf(b);
  if (!n) return b ?? '';
  return `${BEAT_INFO[n].name}${part === 'story' || b === 'story' ? ' — raconter' : ''}`;
}

export const BEAT_INFO: Record<Beat, {name: string; label: string; goal: string; seconds: string; example: string; role: SceneRole; layout: SceneLayout}> = {
  hook: {
    name: 'L’accroche',
    label: 'Accroche',
    goal: 'Attirer immédiatement l’attention avec une question, une surprise, une affirmation intrigante ou une situation inattendue.',
    seconds: '0 à 3 s',
    example: 'Imagine : des visiteurs tous les jours, et aucune vente.',
    role: 'hook',
    layout: 'title',
  },
  curiosity: {
    name: 'Donner envie de continuer',
    label: 'Envie de continuer',
    goal: 'Introduire une information qui donne envie de connaître la suite.',
    seconds: '3 à 6 s',
    example: 'Et pourtant, ça se corrige. Je te montre comment.',
    role: 'intro',
    layout: 'statement',
  },
  value: {
    name: 'Apporter de la valeur',
    label: 'Valeur',
    goal: 'Expliquer, raconter, démontrer ou présenter le sujet avec des changements de plans réguliers.',
    seconds: 'selon le contenu',
    example: 'Erreur 1 : envoyer tes visiteurs directement vers le paiement… (un nouveau plan toutes les 1,5 à 3 s)',
    role: 'point',
    layout: 'number',
  },
  reveal: {
    name: 'La révélation',
    label: 'Révélation',
    goal: 'Présenter l’information la plus intéressante, la démonstration ou le résultat attendu.',
    seconds: 'selon le contenu',
    example: 'La clé : on achète plus facilement à quelqu’un qu’on connaît déjà.',
    role: 'twist',
    layout: 'statement',
  },
  solution: {
    name: 'Présenter la solution',
    label: 'Solution',
    goal: 'Introduire naturellement le produit affilié et expliquer à quel besoin il répond.',
    seconds: 'selon le contenu',
    example: 'Pour construire ton tunnel de vente, tu peux utiliser Systeme.io : tu crées tes tunnels à partir de modèles.',
    role: 'product',
    layout: 'product',
  },
  cta: {
    name: 'L’appel à l’action',
    label: 'Appel à l’action',
    goal: 'Inviter clairement le spectateur à consulter le lien en bio pour découvrir le produit.',
    seconds: 'fin',
    example: 'Pour découvrir Systeme.io, consulte le lien dans ma bio.',
    role: 'cta',
    layout: 'cta',
  },
};

export const HOOK_KINDS = ['question', 'surprise', 'affirmation', 'situation'] as const;
export type HookKind = (typeof HOOK_KINDS)[number];
export const HOOK_LABEL: Record<HookKind, string> = {
  question: 'Question',
  surprise: 'Surprise',
  affirmation: 'Affirmation intrigante',
  situation: 'Situation inattendue',
};
/** Hook kinds of the 7-part composition and the kind of the four they are read as. */
export const LEGACY_HOOK_KINDS: Record<string, HookKind> = {probleme: 'situation', demonstration: 'situation', contraste: 'affirmation'};
export function hookKindOf(k: string | null | undefined): HookKind | null {
  if (!k) return null;
  if ((HOOK_KINDS as readonly string[]).includes(k)) return k as HookKind;
  return LEGACY_HOOK_KINDS[k] ?? null;
}
export function hookLabel(k: string | null | undefined): string {
  const n = hookKindOf(k);
  return n ? HOOK_LABEL[n] : k ?? '';
}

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
  /** People may appear (never in the story, the solution or the call to action: nobody filmed may seem to recommend the product). */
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
  /** Verified facts the hook itself states (empty for a question or a situation). */
  hookFactIds: string[];
  /** Animated diagram shown under the hook (the split screen of a « two ways » hook), or null. */
  hookGraphic: GraphicKind | null;
  /** What the hook promises; the reveal must deliver it. */
  promise: string;
  /** Part 2: the sentence that makes the viewer want the rest. */
  curiosity: string;
  /** Part 3, « raconter »: the fictional example (labelled) or the « Imagine… » situation, or null. */
  story: {kind: 'fictif' | 'imagine'; name?: string; lines: string[]; label?: string} | null;
  /** Part 3, « expliquer / présenter »: the steps, fixes, realities or verified facts. */
  items: ConceptItem[];
  /** Part 4: the answer to the hook (« La réponse : … »). */
  reveal: string;
  revealFactIds: string[];
  /** Part 4: the animated demonstration shown with the reveal, or null. */
  demo: GraphicKind | null;
  /** Part 5: the need, what Systeme.io does for it (spoken sentence and on-screen answer), verified facts. */
  solution: {need: string; text: string; answer: string; factIds: string[]};
  mechanisms: string[];
  factIds: string[];
  /** Winning videos whose mechanisms (never their words) inspired this concept. */
  inspiredBy?: string[];
}

const NUM = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix'];
const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
/** Lower-cases the first letter unless the word is a name or an acronym (Systeme.io, CRM, A/B). */
export function lc(s: string): string {
  const t = s.trim();
  const first = t.split(/\s+/)[0] ?? '';
  if (/^systeme/i.test(first) || /^[A-ZÀ-Ý0-9]{2,}/.test(first) || /^[A-Z]\//.test(first) || /^[A-ZÀ-Ý]$/.test(first) || /^\S+\s+:/.test(t)) return t;
  return t.charAt(0).toLowerCase() + t.slice(1);
}
const noEnd = (s: string) => s.trim().replace(/[.!?…:;,]+$/, '');
const sentence = (s: string) => {
  const t = s.trim();
  return !t ? '' : /[.!?…]$/.test(t) ? t : `${t}.`;
};
const firstSentence = (s: string) => (s.trim().match(/^.*?[.!?…](?=\s|$)/)?.[0] ?? s.trim()).trim();
const words = (s: string) => wordCount(speakable(s));
const sameText = (a: string, b: string) => speakable(a).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() === speakable(b).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Per-topic visual vocabulary: hero shots, shots for the problem, for the method, and the animated demonstration. */
const TOPIC_VISUALS: Record<string, {hero: string[]; problem: string[]; work: string[]; demo: GraphicKind; demoLine: string}> = {
  'tunnel-de-vente': {hero: ['online shopping', 'laptop website', 'shopping cart'], problem: ['empty store', 'laptop night', 'closed sign'], work: ['laptop typing', 'credit card', 'email laptop'], demo: 'funnel', demoLine: 'le chemin d’un visiteur jusqu’à l’achat'},
  'page-de-capture': {hero: ['laptop website', 'web design'], problem: ['empty mailbox', 'laptop night'], work: ['laptop typing', 'smartphone scrolling', 'keyboard typing'], demo: 'browser', demoLine: 'une page de capture se construire'},
  'idees-cadeau': {hero: ['gift box', 'notebook pen'], problem: ['empty mailbox', 'rain window'], work: ['notebook pen', 'tablet reading', 'checklist paper'], demo: 'flow', demoLine: 'ce qui se passe quand quelqu’un s’inscrit'},
  'liste-email': {hero: ['email laptop', 'email smartphone'], problem: ['empty mailbox', 'smartphone notification'], work: ['laptop typing', 'coffee laptop', 'keyboard typing'], demo: 'inbox', demoLine: 'ce qui se passe quand quelqu’un s’inscrit'},
  'formation-en-ligne': {hero: ['online learning', 'video camera'], problem: ['notebook study', 'camera tripod'], work: ['microphone podcast', 'notebook pen', 'laptop typing'], demo: 'modules', demoLine: 'une formation en ligne prendre forme'},
  'produit-numerique': {hero: ['tablet reading', 'laptop design'], problem: ['empty desk', 'laptop night'], work: ['notebook pen', 'laptop typing', 'graphic tablet'], demo: 'checklist', demoLine: 'les étapes d’un produit numérique'},
  automatisation: {hero: ['laptop desk', 'smartphone notification'], problem: ['clock time', 'paper stack'], work: ['laptop typing', 'email laptop', 'keyboard typing'], demo: 'flow', demoLine: 'ce qui se passe quand quelqu’un s’inscrit'},
  contenu: {hero: ['video camera', 'notebook pen'], problem: ['smartphone scrolling', 'laptop night'], work: ['coffee laptop', 'microphone podcast', 'camera tripod'], demo: 'flow', demoLine: 'le chemin d’un post jusqu’à ta liste'},
  webinaire: {hero: ['video call', 'microphone podcast'], problem: ['empty chairs', 'clock time'], work: ['camera tripod', 'notebook pen', 'laptop typing'], demo: 'checklist', demoLine: 'les étapes d’un webinaire'},
  copywriting: {hero: ['notebook pen', 'typewriter keys'], problem: ['crumpled paper', 'laptop night'], work: ['keyboard typing', 'coffee laptop', 'writing paper'], demo: 'split', demoLine: 'deux versions du même texte'},
  'systeme-io-gratuit': {hero: ['laptop desk', 'desk workspace'], problem: ['calculator desk', 'wallet empty'], work: ['laptop typing', 'web design', 'keyboard typing'], demo: 'product', demoLine: 'ce que contient le plan gratuit'},
  'systeme-io-formules': {hero: ['laptop desk', 'desk workspace'], problem: ['calculator desk', 'notebook planning'], work: ['laptop typing', 'analytics chart', 'keyboard typing'], demo: 'product', demoLine: 'les formules côte à côte'},
  'systeme-io-fonctions': {hero: ['laptop desk', 'computer network'], problem: ['messy desk', 'paper stack'], work: ['laptop typing', 'keyboard typing', 'web design'], demo: 'network', demoLine: 'tout ce que réunit Systeme.io'},
  affiliation: {hero: ['smartphone hand', 'network connection'], problem: ['empty desk', 'smartphone scrolling'], work: ['computer network', 'laptop typing', 'handshake'], demo: 'network', demoLine: 'comment une recommandation circule'},
  debuter: {hero: ['desk workspace', 'notebook planning'], problem: ['blank paper', 'laptop night'], work: ['laptop typing', 'coffee laptop', 'notebook pen'], demo: 'checklist', demoLine: 'les premières étapes d’un lancement'},
};
const DEFAULT_VISUALS = {hero: ['laptop desk', 'notebook pen'], problem: ['laptop night'], work: ['laptop typing'], demo: 'checklist' as GraphicKind, demoLine: 'les étapes, une par une'};
/** Shots for the open loop, the reveal and the end: still about work and screens, never landscapes off topic. */
const MOOD_SHOTS = {open: ['clock time', 'question mark', 'light bulb'], payoff: ['light bulb', 'sunrise office', 'desk workspace'], cta: ['smartphone hand', 'laptop coffee', 'smartphone desk']};

/** « ta façon de … » for each topic (part 2 frames in the style « Et pourtant, ça peut changer ta façon de … »). */
const TOPIC_VERB: Record<string, string> = {
  'tunnel-de-vente': 'vendre',
  'page-de-capture': 'récolter des e-mails',
  'idees-cadeau': 'faire grandir ta liste',
  'liste-email': 'écrire à ta liste',
  'formation-en-ligne': 'vendre ta formation',
  'produit-numerique': 'vendre',
  automatisation: 'travailler',
  contenu: 'publier',
  webinaire: 'présenter ton offre',
  copywriting: 'écrire',
  'systeme-io-gratuit': 'démarrer',
  'systeme-io-formules': 'choisir tes outils',
  'systeme-io-fonctions': 'travailler',
  affiliation: 'vendre',
  debuter: 'te lancer',
};

/** « Imagine… » situations told in part 3 for topics without a fictional story in the library (original frames, second person). */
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
 * Part 2 when the hook does not bring its own follow-up. Each one only announces what the video really delivers (a
 * reveal, a fix per mistake, the steps in order): no « most people… » statistic, no « this changes everything ».
 */
const CURIOSITY: Record<Angle | 'story' | 'any', string[]> = {
  erreurs: ['Il y en a {n}. Je te donne la correction de chacune.', 'Il y a un piège. Je te le montre juste après.'],
  methode: ['{N} étapes, dans l’ordre. La réponse arrive à la fin.', 'Je te montre les étapes dans l’ordre. La clé arrive à la fin.'],
  mythe: ['{N} idées reçues. Et ce qui est vrai à la place.', 'On démêle le vrai du faux. La réponse arrive à la fin.'],
  'avant-apres': ['Regarde bien la différence, point par point.', 'Même sujet, deux façons de faire. La clé arrive à la fin.'],
  definition: ['En moins d’une minute, tu vas comprendre.', 'Je te l’explique simplement. La clé arrive à la fin.'],
  astuces: ['{N} conseils. Garde le dernier en tête.', '{N} conseils à noter. La clé arrive à la fin.'],
  faits: ['Tout est vérifié sur le site officiel. Regarde bien le dernier point.', 'Uniquement des faits vérifiés. La réponse arrive à la fin.'],
  story: ['Pour comprendre, regarde l’histoire de {name}.', 'Mais avant la réponse, regarde ce qui est arrivé à {name}.'],
  any: ['La réponse tient en une phrase. Elle arrive à la fin.', 'Reste jusqu’au bout : la clé est à la fin.'],
};
/** Part 2 frames that follow a given kind of hook (the « Et pourtant… » contrast when the hook sets one up). */
const FOLLOW = {
  /** After an unexpected situation: and yet it can be fixed. */
  situation: ['Et pourtant, ça se corrige. Je te montre comment.', 'Et pourtant, tu peux changer ça. Regarde.'],
  /** After a statement that sounds simple: and yet it can change the way you work. */
  evident: ['Ça paraît évident. Et pourtant, ça peut changer ta façon de {verbe}.', 'Ça paraît simple. Et pourtant, ça peut changer ta façon de {verbe}.'],
  /** After a mistake named in the hook. */
  correction: ['Et pourtant, ça se corrige. Je te montre comment.', 'Il y en a {n} comme ça. Et pourtant, chacune se corrige.'],
  /** After a product fact that sounds too good. */
  verifie: ['Ça paraît trop beau. Et pourtant, c’est vérifié sur le site officiel.'],
};
// Claims about what « most people » do are statistics nobody measured: any frame saying so is refused.
const UNPROVEN = /presque personne|personne ne (te )?parle|on n’en parle|on n'en parle|beaucoup (l’|l')ignorent|on l’entend partout|la plupart|tout le monde|toujours|jamais personne|change tout|complètement/i;

/** Unexpected situations (hooks of kind « situation »), hypothetical and in the second person; original frames. */
const SITUATIONS: Record<string, Array<{text: string; factIds?: string[]; follow?: string[]}>> = {
  'tunnel-de-vente': [{text: 'Imagine : des visiteurs tous les jours, et aucune vente.'}],
  'page-de-capture': [{text: 'Imagine : ta page est vue, mais personne ne s’inscrit.'}],
  'idees-cadeau': [{text: 'Imagine : tu offres un cadeau, et personne n’en veut.'}],
  'liste-email': [{text: 'Imagine : tu écris à ta liste, et personne n’ouvre.'}],
  'formation-en-ligne': [{text: 'Imagine : des mois à créer ta formation, et aucune vente.'}],
  'produit-numerique': [{text: 'Imagine : des semaines sur ton produit, et aucun acheteur.'}],
  automatisation: [{text: 'Imagine : chaque inscrit attend son cadeau, envoyé à la main.'}],
  contenu: [{text: 'Imagine : des vues tous les jours, mais aucun client.'}],
  webinaire: [{text: 'Imagine : à la moitié de ton webinaire, la salle est vide.'}],
  copywriting: [{text: 'Imagine : ta page de vente est lue, et personne ne réagit.'}],
  'systeme-io-gratuit': [{text: 'Imagine : créer ton premier tunnel sans payer un centime.', factIds: ['plan.free.price', 'plan.free.limits'], follow: ['C’est possible. Et c’est vérifié sur le site officiel.']}],
  'systeme-io-formules': [{text: 'Imagine : ton plan gratuit devient trop petit.', follow: ['Alors, quelle formule choisir ? Je te montre.']}],
  'systeme-io-fonctions': [{text: 'Imagine : une appli pour tes pages, une autre pour tes e-mails.', follow: ['Et pourtant, tout peut tenir au même endroit. Regarde.']}],
  affiliation: [{text: 'Imagine : des clients contents, mais toi seul parles de ton produit.'}],
  debuter: [{text: 'Imagine : tu as l’idée, mais tu n’arrives pas à te lancer.'}],
};

const REVEAL_PREFIX: Record<HookKind, string> = {
  question: 'La réponse :',
  surprise: 'Ce qu’il faut retenir :',
  affirmation: 'Retiens ça :',
  situation: 'La clé :',
};

/**
 * Part 5 by topic: the need (an infinitive: « Pour construire ton tunnel de vente… ») and what Systeme.io does for
 * it, each sentence backed by verified facts only (never a feature whose fact is not verified). The first option
 * whose facts were not already said in the video is used.
 */
interface SolutionOption {
  need: string;
  text: string;
  factIds: string[];
  /** The free plan does not include what this sentence talks about: no « plan gratuit » line after it. */
  noFree?: boolean;
}
const SOLUTIONS: Record<string, SolutionOption[]> = {
  'tunnel-de-vente': [{need: 'construire ton tunnel de vente', text: 'tu crées tes tunnels à partir de modèles.', factIds: ['feature.funnels']}],
  'page-de-capture': [
    {need: 'récolter des e-mails', text: 'chaque inscription sur ta page de capture peut déclencher un e-mail automatique.', factIds: ['feature.auto-email-on-subscribe']},
    {need: 'améliorer ta page de capture', text: 'tu peux tester deux versions de ta page et garder la meilleure.', factIds: ['feature.ab-testing']},
  ],
  'idees-cadeau': [{need: 'envoyer ton cadeau à chaque nouvel inscrit', text: 'une règle d’automatisation l’envoie dès l’inscription.', factIds: ['feature.auto-email-on-subscribe']}],
  'liste-email': [{need: 'écrire à ta liste', text: 'les e-mails envoyés sont illimités, même avec le plan gratuit.', factIds: ['feature.email-marketing', 'plan.table.emails-sent']}],
  'formation-en-ligne': [{need: 'mettre ta formation en ligne', text: 'tu crées tes cours et tu les vends au même endroit.', factIds: ['feature.courses']}],
  'produit-numerique': [{need: 'vendre ton produit', text: 'il n’ajoute aucun frais sur tes paiements, hors frais du processeur de paiement.', factIds: ['feature.payments', 'plan.transaction-fees']}],
  automatisation: [{need: 'automatiser tout ça', text: 'il propose des règles d’automatisation et des workflows.', factIds: ['feature.automations']}],
  contenu: [{need: 'faire passer ton audience vers ta liste', text: 'chaque inscription peut déclencher un e-mail automatique.', factIds: ['feature.auto-email-on-subscribe']}],
  webinaire: [{need: 'diffuser ton webinaire automatiquement', text: 'les webinaires automatiques sont inclus dès la formule Webinaire.', factIds: ['feature.webinars', 'plan.table.webinars'], noFree: true}],
  copywriting: [{need: 'mettre ces textes en ligne', text: 'tes tunnels de vente et tes e-mails sont au même endroit.', factIds: ['feature.funnels', 'feature.email-marketing']}],
  // Product topics: the items already detail the plans, so the solution says what the product is for.
  'systeme-io-gratuit': [
    {need: 'vendre en ligne', text: 'tunnels de vente, e-mails et formations sont au même endroit.', factIds: ['feature.funnels', 'feature.email-marketing', 'feature.courses']},
    {need: 'vendre en ligne', text: 'il gère tes contacts, tes e-mails et tes paiements.', factIds: ['feature.contacts', 'feature.email-marketing', 'feature.payments']},
  ],
  'systeme-io-formules': [
    {need: 'choisir ta formule sans risque', text: 'tu peux commencer avec le plan gratuit, sans carte bancaire.', factIds: ['plan.free.exists', 'plan.free.no-card']},
    {need: 'vendre en ligne', text: 'tunnels de vente, e-mails et formations sont au même endroit.', factIds: ['feature.funnels', 'feature.email-marketing', 'feature.courses']},
  ],
  'systeme-io-fonctions': [
    {need: 'tout gérer au même endroit', text: 'tunnels de vente, e-mails et formations sont au même endroit.', factIds: ['feature.funnels', 'feature.email-marketing', 'feature.courses']},
    {need: 'tout gérer au même endroit', text: 'il gère aussi tes contacts, ton blog et tes paiements.', factIds: ['feature.contacts', 'feature.blog', 'feature.payments']},
    {need: 'tout gérer au même endroit', text: 'il existe un plan gratuit, sans carte bancaire.', factIds: ['plan.free.exists', 'plan.free.no-card']},
  ],
  affiliation: [{need: 'faire recommander ton produit', text: 'tu crées ton propre programme d’affiliation, relié à tes tunnels.', factIds: ['feature.affiliate-program', 'feature.affiliate-funnels']}],
  debuter: [{need: 'lancer ton activité en ligne', text: 'tunnels de vente, e-mails et formations sont au même endroit.', factIds: ['feature.funnels', 'feature.email-marketing', 'feature.courses']}],
};
const GENERIC_SOLUTIONS: SolutionOption[] = [
  {need: '', text: 'tunnels de vente, e-mails et formations sont au même endroit.', factIds: ['feature.funnels', 'feature.email-marketing', 'feature.courses']},
  {need: '', text: 'il gère tes contacts, tes e-mails et tes paiements.', factIds: ['feature.contacts', 'feature.email-marketing', 'feature.payments']},
];
const deOf = (x: string) => (/^[aeiouyéèêëàâîïôûh]/i.test(x) ? `d’${x}` : `de ${x}`);
/** Ways to bring the product in naturally, each naming the need first. */
const SOLUTION_LEADS = [
  (need: string, text: string) => `Pour ${need}, tu peux utiliser Systeme.io : ${text}`,
  (need: string, text: string) => `Si tu as besoin ${deOf(need)}, regarde Systeme.io : ${text}`,
  (need: string, text: string) => `Pour ${need}, il y a un outil : Systeme.io. ${cap(text)}`,
];
const FREE_LINE = {text: 'Et il existe un plan gratuit, sans carte bancaire.', factIds: ['plan.free.exists', 'plan.free.no-card']};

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
}

/** A hook: its words, the verified facts it states, the part-2 lines that follow it, the diagram shown under it. */
interface HookFrameOut {
  text: string;
  factIds?: string[];
  follow?: string[];
  graphic?: GraphicKind;
}
type HookFrame = string | HookFrameOut | null;
const firstClause = (s: string) => noEnd(s.split(/[:;,]/)[0] ?? s);

/** Hook frames by kind. Each returns null when the topic lacks what it needs; hooks longer than 11 spoken words are dropped. */
const HOOK_FRAMES: Record<HookKind, Array<(c: Ctx) => HookFrame>> = {
  question: [
    (c) => `Pourquoi ${c.v.probleme} ?`,
    (c) => `${cap(c.v.probleme)} ?`,
    (c) => (c.angle === 'definition' ? `${cap(c.v.theme)}, tu sais vraiment ce que c’est ?` : null),
    (c) => (c.angle === 'methode' ? `Par où commencer pour ${c.v.action} ?` : null),
    (c) => (c.angle === 'mythe' ? `Et si ce qu’on t’a dit sur ${c.v.theme} était faux ?` : null),
    (c) => (c.angle === 'erreurs' ? `Et si tu faisais ${c.n > 1 ? 'ces erreurs' : 'cette erreur'} avec ${c.v.sujet} ?` : null),
    (c) => (c.angle === 'erreurs' ? `${cap(c.v.probleme)} ? Voici pourquoi.` : null),
    (c) => (c.angle === 'astuces' || c.angle === 'avant-apres' ? `Tu veux ${c.v.action} ?` : null),
    (c) => (c.angle === 'faits' && /gratuit/.test(c.t.id) ? {text: 'Que peux-tu faire avec Systeme.io sans payer ?', factIds: ['plan.free.exists']} : null),
    (c) => (c.angle === 'faits' && /formules/.test(c.t.id) ? 'Combien coûte vraiment Systeme.io ?' : null),
    (c) => (c.angle === 'faits' && /fonctions/.test(c.t.id) ? 'Systeme.io, ça sert à quoi ?' : null),
  ],
  surprise: [
    (c) => (c.angle === 'erreurs' ? {text: `${cap(c.items[0].title)} ? C’est une erreur.`, follow: FOLLOW.correction} : null),
    (c) => (c.angle === 'faits' && /gratuit/.test(c.t.id) ? {text: 'Systeme.io a un plan à 0 €, sans carte bancaire.', factIds: ['plan.free.price', 'plan.free.no-card'], follow: FOLLOW.verifie} : null),
    (c) => (c.angle === 'faits' && /formules/.test(c.t.id) ? {text: 'La formule Startup de Systeme.io coûte 17 € par mois.', factIds: ['plan.startup.price']} : null),
    (c) => (c.angle === 'faits' && /fonctions/.test(c.t.id) ? {text: 'Tunnels, e-mails, formations : Systeme.io fait tout ça.', factIds: ['feature.funnels', 'feature.email-marketing', 'feature.courses'], follow: ['Ça fait beaucoup pour un seul outil. Et pourtant, c’est vérifié sur le site officiel.']} : null),
    (c) => (c.angle === 'mythe' ? `${cap(noEnd(c.items[0].body))}.` : null),
    (c) => (c.angle === 'definition' && c.t.definition && words(firstClause(c.t.definition.body)) <= 6 ? `${cap(c.v.objet)} ? ${cap(firstClause(c.t.definition.body))}.` : null),
  ],
  affirmation: [
    (c) => (c.angle === 'erreurs' && words(c.items[0].body) <= 11 ? {text: c.items[0].body, follow: FOLLOW.evident} : null),
    (c) => (c.angle === 'astuces' || c.angle === 'methode' ? {text: `Mon conseil pour ${c.v.sujet} : ${lc(c.items[0].title)}.`, follow: FOLLOW.evident} : null),
    (c) => (c.t.story && words(firstSentence(c.t.story.lesson)) <= 12 ? {text: firstSentence(c.t.story.lesson), follow: FOLLOW.evident} : null),
    (c) => (c.angle === 'methode' ? {text: `Il existe une méthode pour ${c.v.action}.`, follow: ['Je te la montre en {n} étapes. Elle peut changer ta façon de {verbe}.']} : null),
    (c) => (c.angle === 'mythe' && words(c.items[0].body) <= 12 ? c.items[0].body : null),
    (c) => (c.angle === 'mythe' ? `« ${noEnd(c.items[0].left ?? c.items[0].title)} » Pas forcément.` : null),
    (c) => (c.angle === 'avant-apres' && !/^systeme-io/.test(c.t.id) ? {text: `${cap(c.v.theme)} : deux façons de faire. Regarde la différence.`, follow: ['Point par point. La clé arrive à la fin.'], graphic: 'split'} : null),
    (c) => (c.angle === 'erreurs' ? 'Ce que tu fais, et ce qu’il faudrait faire.' : null),
  ],
  situation: [
    (c) => (SITUATIONS[c.t.id]?.[0] ? {follow: FOLLOW.situation, ...SITUATIONS[c.t.id][0]} : null),
    (c) => ({text: `Imagine : ${c.v.probleme}.`, follow: FOLLOW.situation}),
    (c) => `Si ${c.v.probleme}, regarde ça.`,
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

/**
 * One-sentence lessons (original advice, no figure): the reveal of the topics without a fictional story, and the
 * reveal of the others when the hook already said the story's lesson.
 */
const LESSONS: Record<string, {text: string; factIds?: string[]}> = {
  'tunnel-de-vente': {text: 'Avant de vendre, crée un lien avec un cadeau, puis quelques e-mails utiles.'},
  'page-de-capture': {text: 'Ton cadeau doit promettre un résultat précis, pas seulement « des nouvelles ».'},
  'liste-email': {text: 'La confiance se construit entre les ventes, alors écris à ta liste régulièrement.'},
  'formation-en-ligne': {text: 'Commence par une promesse précise, pas par un programme qui parle de tout.'},
  debuter: {text: 'Lance une version simple, puis améliore-la avec les premiers retours.'},
  'idees-cadeau': {text: 'Un bon cadeau règle un petit problème précis, tout de suite.'},
  'produit-numerique': {text: 'Un produit se vend mieux quand il répond à une question que ton audience se pose déjà.'},
  automatisation: {text: 'Automatise d’abord ce que tu répètes chaque jour, une règle à la fois.'},
  contenu: {text: 'Chaque contenu doit mener vers ta liste, pas seulement vers des vues.'},
  webinaire: {text: 'Un webinaire doit d’abord aider, et l’offre vient à la fin.'},
  copywriting: {text: 'Parle du problème de ton client avant de parler de ton offre.'},
  'systeme-io-gratuit': {text: 'Tu peux démarrer sans payer, et changer de formule plus tard.', factIds: ['plan.free.exists']},
  'systeme-io-formules': {text: 'Choisis la formule selon ce dont tu as besoin aujourd’hui, pas dans un an.'},
  'systeme-io-fonctions': {text: 'Tes pages, tes e-mails et tes formations peuvent tenir dans un seul outil.', factIds: ['feature.funnels', 'feature.email-marketing', 'feature.courses']},
  affiliation: {text: 'Tes clients contents peuvent parler de ton produit à ta place.'},
};

/**
 * The most interesting piece of the video: the fictional example's lesson, else the topic's lesson. It never repeats
 * the hook nor an item word for word (the last resort is the last item's title, said as the thing to remember).
 */
function revealLine(c: Ctx, hookText: string): {text: string; factIds: string[]} {
  const own = LESSONS[c.t.id];
  const candidates = [
    ...(c.t.story?.lesson ? [{text: lc(firstSentence(c.t.story.lesson)), factIds: [] as string[]}] : []),
    ...(own ? [{text: lc(own.text), factIds: own.factIds ?? []}] : []),
  ];
  const said = [hookText, ...c.items.flatMap((i) => [i.body, i.title, i.right ?? ''])].filter(Boolean);
  // A colon inside the lesson would follow the reveal's own « La réponse : » (two colons in one sentence).
  const fresh = candidates.find((x) => !said.some((y) => sameText(x.text, y)));
  if (fresh) return {...fresh, text: fresh.text.replace(/\s:\s/g, ', ')};
  const last = c.items[c.items.length - 1];
  return {text: sentence(lc(last.right ?? last.title)), factIds: last.factIds ?? []};
}

/**
 * Part 5: the need and what Systeme.io does for it, with facts not already said in the video; the free plan is
 * mentioned once (unless the video already said it, or the sentence is about a paid feature).
 */
function solutionFor(c: Ctx, said: string[], rand: () => number, saidTexts: string[]): Concept['solution'] {
  const options = [...(SOLUTIONS[c.t.id] ?? []), ...GENERIC_SOLUTIONS.map((g) => ({...g, need: c.v.action}))];
  const fresh = options.find((o) => !o.factIds.some((f) => said.includes(f)) && !saidTexts.some((t) => sameText(t, o.text))) ?? options[0];
  const spoken = SOLUTION_LEADS[Math.floor(rand() * SOLUTION_LEADS.length)](fresh.need, fresh.text);
  const freeSaid = [...said, ...fresh.factIds].some((f) => f.startsWith('plan.free')) || /gratuit/i.test(fresh.text);
  const free = !fresh.noFree && !freeSaid;
  return {need: fresh.need, answer: fresh.text, text: `${spoken}${free ? ` ${FREE_LINE.text}` : ''}`, factIds: [...fresh.factIds, ...(free ? FREE_LINE.factIds : [])]};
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

const fillFrame = (x: string, o: {n: number; verb: string; name?: string}) =>
  x
    .replace('{n}', NUM[o.n] ?? String(o.n))
    .replace('{N}', cap(NUM[o.n] ?? String(o.n)))
    .replace('de {verbe}', deOf(o.verb))
    .replace('{verbe}', o.verb)
    .replace('de {name}', deOf(o.name ?? ''))
    .replace('{name}', o.name ?? '');

/** Hook frames of one kind for a topic, with their part-2 follow-ups (refused when too long or unproven). */
function framesOf(kind: HookKind, ctx: Ctx, rand: () => number): HookFrameOut[] {
  return shuffle(
    rand,
    HOOK_FRAMES[kind]
      .map((f) => f(ctx))
      .map((x) => (typeof x === 'string' ? {text: x} : x))
      // A hook opening on a pronoun (« Elle doit… ») has nothing to refer to in the first second.
      .filter((x): x is HookFrameOut => !!x && words(x.text) <= 11 && !UNPROVEN.test(x.text) && !/^(elle|elles|ils|ça|cela)\b/i.test(x.text)),
  );
}

/** Part 2 for a hook: the hook's own follow-up when it has one, else the angle's open loops. */
function curiosityFor(frame: HookFrameOut, ctx: Ctx, story: Concept['story'], rand: () => number): string {
  const o = {n: ctx.items.length, verb: TOPIC_VERB[ctx.t.id] ?? 'travailler', name: story?.name};
  const pool = (frame.follow?.length ? frame.follow : [...(story?.kind === 'fictif' && story.name ? CURIOSITY.story : []), ...CURIOSITY[ctx.angle], ...CURIOSITY.any]).map((x) => fillFrame(x, o)).filter((x) => !UNPROVEN.test(x) && !x.includes('{'));
  return pool[Math.floor(rand() * pool.length)];
}

/**
 * One original concept: topic × angle × hook kind, with its six parts. Returns null when the topic cannot honestly
 * support this angle or this kind of hook (missing verified material).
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
  const ctx: Ctx = {t, v: t.vars, angle, items, n: items.length};
  // 1. L'accroche
  const kinds = o.hookKind ? [o.hookKind] : shuffle(rand, [...HOOK_KINDS]);
  let hookKind: HookKind | null = null;
  let frame: HookFrameOut | null = null;
  for (const k of kinds) {
    const frames = framesOf(k, ctx, rand);
    if (frames.length) {
      hookKind = k;
      frame = frames[0];
      break;
    }
  }
  if (!hookKind || !frame) return null;
  const hook = frame.text;
  const hookFacts = frame.factIds ?? [];
  // A fact the hook already states is not said again as the first item (verified facts topics).
  if (angle === 'faits' && hookFacts.length && (items[0]?.factIds ?? []).some((f) => hookFacts.includes(f))) {
    const more = itemsFor(t, angle, items.length + 1, rand).slice(1);
    if (more.length >= 2) items.splice(0, items.length, ...more);
  }
  // 3. Apporter de la valeur — raconter: the library's fictional character when there is one, else an « Imagine… »
  // situation (not after a hook that is itself an imagined situation).
  let story: Concept['story'] = null;
  if (t.story) {
    const name = /:\s*([A-ZÀ-Ý][a-zà-ÿ]+)/.exec(t.story.setup)?.[1];
    story = {kind: 'fictif', name, label: 'Exemple fictif', lines: [sentence(`${noEnd(t.story.setup)}`), firstSentence(t.story.problem), firstSentence(t.story.turn)]};
  } else if (IMAGINE[t.id] && hookKind !== 'situation') story = {kind: 'imagine', lines: IMAGINE[t.id]};
  // 2. Donner envie de continuer
  const curiosity = curiosityFor(frame, ctx, story, rand);
  // 4. La révélation
  const rev = revealLine(ctx, hook);
  const reveal = `${REVEAL_PREFIX[hookKind]} ${rev.text}`;
  const demo = vis.demo !== 'product' && vis.demo !== 'split' ? vis.demo : null;
  // 5. Présenter la solution — facts not already said in the hook, the items or the reveal.
  const said = [...hookFacts, ...items.flatMap((i) => i.factIds ?? []), ...rev.factIds];
  const solution = solutionFor(ctx, said, rand, [hook, rev.text, ...items.map((i) => i.body)]);
  const factIds = [...new Set([...said, ...solution.factIds])];
  const mechanisms = [
    `accroche : ${HOOK_LABEL[hookKind].toLowerCase()}`,
    /pourtant/i.test(curiosity) ? 'envie de continuer : contraste « Et pourtant… »' : 'envie de continuer : la suite annoncée (sans fausse promesse)',
    story ? (story.kind === 'fictif' ? 'valeur racontée : personnage fictif signalé' : 'valeur racontée : situation imaginée à la deuxième personne') : 'valeur expliquée directement',
    `${ANGLE_LABEL[angle].toLowerCase()} (${items.length} éléments), un nouveau plan toutes les 1,5 à 3 s`,
    demo ? `révélation avec démonstration animée (${demo})` : 'révélation : la réponse explicite à l’accroche',
    'solution : Systeme.io et le besoin auquel il répond, faits vérifiés',
    'appel à l’action : consulter le lien en bio pour découvrir le produit',
  ];
  // Length: about 2.55 spoken words per second; a script clearly too long for its duration loses one item.
  const budget = Math.round((o.duration ?? 45) * 0.88 * 2.55);
  const estimate =
    words(hook) +
    words(curiosity) +
    (story ? words(`${story.lines[0]} ${story.lines[1] ?? ''}`) : 0) +
    items.reduce((a, it, i) => a + words(itemNarration(angle, it, i + 1, items.length).spoken), 0) +
    words(reveal) +
    words(solution.text) +
    9;
  if (estimate > budget * 1.15 && items.length > 2) return buildConcept({...o, angle, hookKind, maxItems: items.length - 1});
  // Still too long with two items: an imagined situation gives way (a labelled fictional example is kept).
  if (estimate > budget * 1.1 && story?.kind === 'imagine') {
    story = null;
    mechanisms[2] = 'valeur expliquée directement (situation imaginée retirée : vidéo trop longue)';
  }
  const id = `cpt_${sha256(['6', t.id, angle, hookKind, hook, items.map((i) => i.title).join('|')].join('§')).slice(0, 12)}`;
  return {
    id,
    internalTitle: `${t.label} · ${ANGLE_LABEL[angle]} · ${HOOK_LABEL[hookKind]}`,
    topic: t.id,
    topicLabel: t.label,
    angle,
    hookKind,
    hook,
    hookFactIds: hookFacts,
    hookGraphic: frame.graphic ?? null,
    promise: hookKind === 'question' ? `répondre à « ${hook} »` : hookKind === 'situation' ? `résoudre : ${noEnd(t.vars.probleme)}` : `expliquer « ${noEnd(hook)} »`,
    curiosity,
    story,
    items,
    reveal,
    revealFactIds: rev.factIds,
    demo,
    solution,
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
 * A concept written with the earlier 7-part composition (payoff, bridge, six hook kinds), read in the 6 parts: the
 * payoff is the reveal, the bridge the solution, the hook kind the closest of the four. New concepts pass unchanged.
 */
export function upgradeConcept(c: any): Concept {
  if (c?.reveal !== undefined && c?.solution !== undefined) return c as Concept;
  const oldKind = String(c?.hookKind ?? '');
  const bridge = c?.bridge ?? {text: '', factIds: []};
  return {
    ...c,
    hookKind: hookKindOf(oldKind) ?? 'affirmation',
    hookFactIds: c?.hookFactIds ?? [],
    hookGraphic: oldKind === 'demonstration' && c?.demo ? c.demo : oldKind === 'contraste' && c?.demo === 'split' ? 'split' : null,
    reveal: c?.payoff ?? '',
    revealFactIds: c?.payoffFactIds ?? [],
    demo: c?.demo && c.demo !== 'split' ? c.demo : null,
    solution: {need: '', text: bridge.text, answer: String(bridge.text).replace(/^[^:]*:\s*/, ''), factIds: bridge.factIds ?? []},
  } as Concept;
}

/**
 * Another hook of a given kind for the SAME concept (same items, story, reveal body, solution): the A/B variants
 * change the hook and nothing else. The reveal keeps its answer (only its lead follows the new hook), and the
 * part-2 sentence changes only when the old one no longer follows (« Et pourtant… » after a question, for instance).
 */
export function alternativeHook(c0: Concept, kind: HookKind, seed = 'ab'): {kind: HookKind; hook: string; factIds: string[]; reveal: string; curiosity: string; hookGraphic: GraphicKind | null} | null {
  const c = upgradeConcept(c0);
  const lib = loadLibrary();
  const t = lib.topics.find((x: any) => x.id === c.topic) as TopicLike | undefined;
  if (!t) return null;
  const ctx: Ctx = {t, v: t.vars, angle: c.angle, items: c.items, n: c.items.length};
  const rand = rng(`${seed}:${kind}`);
  const frames = framesOf(kind, ctx, rand).filter((x) => x.text !== c.hook);
  if (!frames.length) return null;
  const f = frames[0];
  const body = c.reveal.replace(/^[^:]*:\s*/, '');
  const standalone = !/pourtant|ça paraît|c’est possible|alors, quelle/i.test(c.curiosity);
  const curiosity = f.follow?.length || !standalone ? curiosityFor(f, ctx, c.story, rand) : c.curiosity;
  return {kind, hook: f.text, factIds: f.factIds ?? [], reveal: `${REVEAL_PREFIX[kind]} ${body}`, curiosity, hookGraphic: f.graphic ?? null};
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

/** Shots wanted for one scene, by part (the edit decides how many fit the real narration). */
function shotsFor(beat: Beat, c: Concept, k: number, part?: 'story' | 'item', item = 0): ShotIntent[] {
  const vis = TOPIC_VISUALS[c.topic] ?? DEFAULT_VISUALS;
  const pick = (xs: string[], i: number) => xs[i % xs.length];
  const prompt = (q: string) => `Vertical 9:16 cinematic shot, ${q}, natural light, shallow depth of field, slow camera move, no text, no logo, no recognizable person`;
  const footage = (q: string, people = false): ShotIntent => ({kind: 'footage', query: q, prompt: prompt(q), people});
  switch (beat) {
    case 'hook':
      return c.hookGraphic ? [{kind: 'graphic', graphic: c.hookGraphic}, footage(pick(vis.hero, k))] : [footage(pick(vis.hero, k), true), footage(pick(vis.problem, k), true)];
    case 'curiosity':
      return [footage(pick(vis.hero, k + 1), true), footage(pick(MOOD_SHOTS.open, k))];
    case 'value':
      if (part === 'story') return [footage(pick(vis.problem, k)), footage(pick(vis.work, k)), footage(pick(vis.problem, k + 1))];
      if (c.angle === 'avant-apres' || c.angle === 'mythe') return [{kind: 'graphic', graphic: 'split'}, footage(pick(vis.work, k), true)];
      return item % 2 === 0 ? [footage(pick(vis.work, k), true), {kind: 'graphic', graphic: 'checklist'}, footage(pick(vis.hero, k))] : [footage(pick(vis.hero, k + 1), true), footage(pick(vis.work, k + 1)), {kind: 'graphic', graphic: 'checklist'}];
    case 'reveal':
      // « La démonstration ou le résultat attendu »: the topic's animated diagram when it has one.
      return c.demo ? [{kind: 'graphic', graphic: c.demo}, footage(pick(MOOD_SHOTS.payoff, k))] : [footage(pick(vis.work, k + 1), true), footage(pick(MOOD_SHOTS.payoff, k))];
    case 'solution':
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

/** The spoken call to action: a clear invitation to check the link to discover the product. */
export function ctaLine(linkHint: string): string {
  return linkHint === 'chaîne' ? 'Pour découvrir Systeme.io, consulte le lien sur ma chaîne.' : 'Pour découvrir Systeme.io, consulte le lien dans ma bio.';
}

/** The full 6-part script of a concept: scenes (one per spoken unit), on-screen texts, shot intents, storyboard. */
export function scriptFromConcept(c0: Concept, o: NarrativeOptions): VideoScript & {beats: Beat[]; storyboard: StoryboardRow[]} {
  const c = upgradeConcept(c0);
  const scenes: Array<VideoScene & {beat: Beat; shots: ShotIntent[]}> = [];
  let itemNo = 0;
  const push = (beat: Beat, spoken: string, text: SceneText, emphasis: string[] = [], factIds: string[] = [], layout?: SceneLayout, part?: 'story' | 'item') => {
    const info = BEAT_INFO[beat];
    const shots = shotsFor(beat, c, scenes.length, part, part === 'item' ? itemNo++ : 0);
    scenes.push({beat, ...(part ? {part} : {}), role: part === 'story' ? 'story' : info.role, layout: layout ?? info.layout, narration: speakable(spoken), text, emphasis, visual: {mode: 'stock'}, factIds, shots});
  };
  const ctaSpoken = ctaLine(o.linkHint);
  // 1. L'accroche
  push('hook', c.hook, {title: c.hook}, emphasisOf(c.hook), c.hookFactIds ?? []);
  // 2. Donner envie de continuer
  push('curiosity', c.curiosity, {title: c.curiosity});
  // 3. Apporter de la valeur — raconter (one or two scenes depending on the room left), puis expliquer / démontrer.
  const budget = Math.round(o.duration * 0.88 * 2.55);
  const fixed = words(c.hook) + words(c.curiosity) + words(c.reveal) + words(c.solution.text) + words(ctaSpoken) + c.items.reduce((a, it, i) => a + words(itemNarration(c.angle, it, i + 1, c.items.length).spoken), 0);
  if (c.story) {
    const [a, b, turn] = c.story.lines;
    const full = `${a} ${b ?? ''}`.trim();
    const room = budget - fixed;
    const who = c.story.kind === 'fictif' ? `${c.story.name ? `${c.story.name}, ` : ''}personnage fictif` : undefined;
    push('value', full, {label: c.story.label, title: b ?? a, note: who}, [], [], 'statement', 'story');
    if (turn && room - words(full) >= words(turn)) push('value', turn, {label: c.story.label, title: turn, note: who}, [], [], 'statement', 'story');
  }
  c.items.forEach((it0, i) => {
    // An item whose explanation IS the hook (« On quitte une liste qui ne fait que vendre. ») is not said twice.
    const it = c.angle !== 'mythe' && c.angle !== 'avant-apres' && it0.body && sameText(it0.body, c.hook) ? {...it0, body: ''} : it0;
    const x = itemNarration(c.angle, it, i + 1, c.items.length);
    const compare = it.left !== undefined && it.right !== undefined;
    push('value', x.spoken, x.text, x.emphasis, it.factIds ?? [], compare ? 'compare' : x.text.number ? 'number' : 'statement', 'item');
  });
  // 4. La révélation
  push('reveal', c.reveal, {label: c.reveal.split(':')[0].trim(), title: c.reveal.split(':').slice(1).join(':').trim() || c.reveal}, emphasisOf(c.reveal), c.revealFactIds ?? []);
  // 5. Présenter la solution
  push('solution', c.solution.text, {label: c.solution.need ? `Pour ${c.solution.need}` : 'La solution', product: {title: 'Systeme.io', body: cap(c.solution.answer)}, note: 'Lien affilié'}, ['Systeme.io'], c.solution.factIds);
  // 6. L'appel à l'action
  push('cta', ctaSpoken, {title: o.cta, label: 'Publicité'}, [o.linkHint]);

  const factIds = [...new Set(scenes.flatMap((s) => s.factIds))];
  const total = scenes.reduce((a, s) => a + words(s.narration), 0);
  const firstValue = scenes.findIndex((s) => s.beat === 'value');
  const storyboard: StoryboardRow[] = scenes.map((s, i) => ({
    scene: i + 1,
    beat: s.beat,
    part: `${BEAT_INFO[s.beat].name}${s.part === 'story' ? ' — raconter' : s.part === 'item' ? ' — expliquer, démontrer' : s.beat === 'reveal' && c.demo ? ' — démonstration animée' : ''}`,
    seconds: BEAT_INFO[s.beat].seconds,
    narration: s.narration,
    onScreen: [s.text.label, s.text.title, s.text.left && `${s.text.leftLabel} : ${s.text.left}`, s.text.right && `${s.text.rightLabel} : ${s.text.right}`, s.text.product?.body].filter(Boolean).join(' · '),
    shots: s.shots,
    sound: s.beat === 'hook' ? 'impact au premier mot, musique en retrait' : i === firstValue ? 'la musique entre (batterie après l’accroche)' : s.beat === 'reveal' ? 'montée avant la révélation, scintillement' : s.beat === 'solution' ? 'scintillement à l’apparition du produit' : s.beat === 'cta' ? 'fin musicale sous l’appel à l’action' : 'effets de transition dans les pauses',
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
    engine: 'composition-6-temps',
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
    .filter((x) => x.length >= 5 && !/^(c'est|avec|pour|dans|cette|leurs|votre|notre|quand|comme|toute|tous|faire|parce|regarde|imagine)$/i.test(x))
    .sort((a, b) => b.length - a.length)
    .slice(0, 2);
}

/**
 * Composition check: the six parts present, in order, the hook short enough to be said in about 3 seconds, the
 * solution naming the product with verified facts, and the call to action last, inviting to check the link.
 * Videos written with the earlier 7 parts are read through beatOf(). Returns the problems (empty = respected).
 */
export function checkComposition(script: {scenes: Array<{narration: string; factIds?: string[]; beat?: string}>; beats?: string[]}): string[] {
  const raw = ((script.beats as string[] | undefined) ?? script.scenes.map((s) => s.beat as string)).filter(Boolean) as string[];
  if (!raw.length) return ['aucune partie de la composition en 6 temps (ancien format)'];
  const beats = raw.map(beatOf);
  const problems: string[] = [];
  raw.forEach((b, i) => {
    if (!beats[i]) problems.push(`partie inconnue : ${b}`);
  });
  for (const b of BEATS) if (!beats.includes(b)) problems.push(`partie manquante : ${BEAT_INFO[b].name}`);
  const order = beats.map((b) => (b ? BEATS.indexOf(b) : -1));
  for (let i = 1; i < order.length; i++) if (order[i] >= 0 && order[i - 1] >= 0 && order[i] < order[i - 1]) problems.push(`ordre non respecté : ${BEAT_INFO[beats[i]!].name} après ${BEAT_INFO[beats[i - 1]!].name}`);
  const at = (b: Beat) => script.scenes.filter((_, i) => beats[i] === b);
  const hook = at('hook')[0];
  if (hook && wordCount(hook.narration) > 12) problems.push(`accroche de ${wordCount(hook.narration)} mots : trop longue pour être dite en 3 secondes`);
  const sol = at('solution');
  if (sol.length && !sol.some((s) => (s.factIds ?? []).length)) problems.push('solution présentée sans fait vérifié');
  if (sol.length && !sol.some((s) => /systeme/i.test(s.narration))) problems.push('la solution ne nomme pas le produit affilié');
  const cta = at('cta');
  if (cta.length && !cta.some((s) => /lien/i.test(s.narration))) problems.push('l’appel à l’action n’invite pas à consulter le lien');
  return problems;
}

/** True when a script was written with the earlier 7 parts (old beat names). */
export function isLegacyComposition(script: {beats?: string[]; scenes?: Array<{beat?: string}>}): boolean {
  const raw = (script.beats ?? script.scenes?.map((s) => s.beat) ?? []).filter(Boolean) as string[];
  return raw.some((b) => b in LEGACY_BEATS);
}

/** Plain-language summary of the composition for the dashboard and the reports. */
export function compositionGuide() {
  return BEATS.map((b, i) => ({numero: i + 1, partie: BEAT_INFO[b].name, role: BEAT_INFO[b].goal, duree: BEAT_INFO[b].seconds, exemple: BEAT_INFO[b].example}));
}

export const CONCEPT_NUM = NUM;

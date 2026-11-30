import type {Db} from '../core/db.js';
import {nowIso, parseJson} from '../core/util.js';
import {HOOK_KINDS, type HookKind} from '../video/narrative.js';

/**
 * Opportunities: what the niche rewards (market patterns measured on competitors' public videos, trends that rise)
 * and what our own accounts convert, turned into preferences for the next concepts (hook kinds, angles, topics).
 * Mechanisms only — never a competitor's words.
 */

/** Competitor hook types (detector vocabulary) → the four hook kinds of the 6-part composition. */
const HOOK_MAP: Record<string, HookKind> = {
  question: 'question',
  curiosite: 'question',
  definition: 'question',
  chiffre: 'surprise',
  statistique: 'surprise',
  erreur: 'surprise',
  'contre-pied': 'affirmation',
  'avant-apres': 'affirmation',
  comparaison: 'affirmation',
  tutoriel: 'affirmation',
  liste: 'affirmation',
  affirmation: 'affirmation',
  probleme: 'situation',
  histoire: 'situation',
  demonstration: 'situation',
};
const STRUCT_MAP: Record<string, string> = {erreurs: 'erreurs', etapes: 'methode', 'mythe-realite': 'mythe', 'avant-apres': 'avant-apres', definition: 'definition', liste: 'astuces', faits: 'faits'};

export interface Opportunity {
  dimension: 'hook_kind' | 'angle' | 'topic';
  value: string;
  score: number;
  source: string;
}

export function detectOpportunities(db: Db, limit = 8): Opportunity[] {
  const out: Opportunity[] = [];
  const pat = db.all("SELECT platform, dimension, value, n, shrunk_score, lift FROM patterns WHERE dimension IN ('hook_type', 'structure', 'topic') AND n >= 3 ORDER BY shrunk_score DESC");
  for (const p of pat) {
    if (p.dimension === 'hook_type' && HOOK_MAP[p.value]) out.push({dimension: 'hook_kind', value: HOOK_MAP[p.value], score: p.shrunk_score, source: `niche ${p.platform} : accroche « ${p.value} » ${Math.round(p.shrunk_score)}/100 sur ${p.n} publications`});
    if (p.dimension === 'structure' && STRUCT_MAP[p.value]) out.push({dimension: 'angle', value: STRUCT_MAP[p.value], score: p.shrunk_score, source: `niche ${p.platform} : structure « ${p.value} » ${Math.round(p.shrunk_score)}/100 sur ${p.n} publications`});
    if (p.dimension === 'topic') out.push({dimension: 'topic', value: p.value, score: p.shrunk_score, source: `niche ${p.platform} : sujet « ${p.value} » ${Math.round(p.shrunk_score)}/100 sur ${p.n} publications`});
  }
  for (const t of db.all("SELECT kind, label, growth FROM trends WHERE status IN ('rising', 'en hausse', 'hausse') ORDER BY growth DESC LIMIT 5")) {
    if (t.kind === 'topic') out.push({dimension: 'topic', value: t.label, score: 60 + Math.min(30, (t.growth ?? 0) * 10), source: `tendance en hausse (${t.label})`});
  }
  // Our own commercial results: topics whose videos brought clicks on their own link.
  for (const r of db.all("SELECT s.topic AS topic, SUM(e.quantity) AS clics FROM affiliate_events e JOIN affiliate_links l ON l.sub_id = e.sub_id JOIN slideshows s ON s.id = l.slideshow_id WHERE e.kind = 'click' GROUP BY s.topic HAVING clics > 0 ORDER BY clics DESC LIMIT 3")) {
    out.push({dimension: 'topic', value: r.topic, score: 90, source: `nos vidéos sur ce sujet ont amené ${r.clics} clic(s) affilié(s)`});
  }
  const best = new Map<string, Opportunity>();
  for (const o of out) {
    if (o.dimension === 'hook_kind' && !(HOOK_KINDS as readonly string[]).includes(o.value)) continue;
    const k = `${o.dimension}:${o.value}`;
    if (!best.has(k) || best.get(k)!.score < o.score) best.set(k, o);
  }
  const list = [...best.values()].sort((a, b) => b.score - a.score).slice(0, limit);
  db.setSetting('opportunities', {at: nowIso(), list});
  return list;
}

export function currentOpportunities(db: Db): Opportunity[] {
  return parseJson<any>(JSON.stringify(db.setting<any>('opportunities', {list: []})), {list: []}).list ?? [];
}

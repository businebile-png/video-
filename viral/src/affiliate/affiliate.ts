import fs from 'node:fs';
import type {Db} from '../core/db.js';
import type {AppConfig} from '../core/config.js';
import {listAccounts, type Account} from '../core/accounts.js';
import {id as newId, nowIso} from '../core/util.js';

/**
 * Affiliate engine (Systeme.io, 60 % on eligible orders).
 *
 * Official mechanisms only (checked on systeme.io on 28/11/2026):
 *  - the affiliate link carries `sa=<id>`, without « www » (help.systeme.io/article/162);
 *  - a sub-ID `&sub=<code>` splits clicks and conversions per source in the affiliate dashboard
 *    (systeme.io/glossary/affiliate-link: « systeme.io/?sa=sa00123abc&sub=youtube-aug »);
 *  - clicks, referrals, sales and commissions are read in that dashboard (no public API for affiliates; the public
 *    API and its webhooks cover the user's own products only). They come in here by import or entry, never estimated;
 *  - the affiliate agreement: a referral exists only once the lead creates a free account through the link; a
 *    commission needs the customer to stay 30 days (a refund within 30 days cancels it); own purchases do not count.
 *
 * Each account gets its bio link (its own sub-ID), each video its own identifier and sub-ID. Attribution is reported
 * at the level it really has: « compte » for a bio link, « vidéo » only when the video's own link was used.
 */

export const SUB_ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const PLATFORM_CODE: Record<string, string> = {tiktok: 'tt', youtube: 'yt', instagram: 'ig', threads: 'th', facebook: 'fb', linkedin: 'li', pinterest: 'pi', x: 'x'};

export type AffiliateKind = 'click' | 'signup' | 'sale' | 'commission';
export type CommissionStatus = 'pending' | 'confirmed' | 'cancelled' | 'refunded';
const KINDS: AffiliateKind[] = ['click', 'signup', 'sale', 'commission'];
const STATUSES: CommissionStatus[] = ['pending', 'confirmed', 'cancelled', 'refunded'];

function slug(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);
}

/** The affiliate link with a sub-ID; refuses a « www » link (the commission would not be tracked). */
export function withSubId(base: string, sub: string): string {
  if (!SUB_ID_RE.test(sub)) throw new Error(`Sub-ID invalide « ${sub} » (lettres minuscules, chiffres et tirets, 40 caractères au plus)`);
  const u = new URL(base);
  if (u.hostname.startsWith('www.')) throw new Error('Lien affilié avec « www » : Systeme.io ne suit pas les commissions de ce format');
  if (!u.searchParams.get('sa')) throw new Error('Lien affilié sans identifiant « sa » : vérifie le lien dans ton tableau de bord Systeme.io');
  u.searchParams.set('sub', sub);
  return u.toString();
}

export function accountSubId(a: Pick<Account, 'platform' | 'handle'>): string {
  return `${PLATFORM_CODE[a.platform] ?? slug(a.platform).slice(0, 3)}-${slug(a.handle)}`.slice(0, 40);
}

export function videoSubId(slideshowId: string): string {
  return `v-${slideshowId.replace(/^ss_/, '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(-12)}`;
}

export function campaignSubId(name: string): string {
  return `c-${slug(name)}`.slice(0, 40);
}

interface LinkRow {
  id: string;
  scope: 'account' | 'video' | 'campaign';
  account_id: string | null;
  slideshow_id: string | null;
  campaign_id: string | null;
  sub_id: string;
  url: string;
  short_url: string | null;
  provider: string;
  provider_link_id: string | null;
  placement: string | null;
  created_at: string;
}

function upsertLink(db: Db, row: Omit<LinkRow, 'id' | 'created_at' | 'short_url' | 'provider' | 'provider_link_id'> & Partial<LinkRow>): LinkRow {
  const existing = db.get<LinkRow>('SELECT * FROM affiliate_links WHERE sub_id = ?', row.sub_id);
  if (existing) {
    if (existing.url !== row.url) db.run('UPDATE affiliate_links SET url = ? WHERE id = ?', row.url, existing.id);
    return {...existing, url: row.url};
  }
  const full: LinkRow = {id: newId('lnk'), created_at: nowIso(), short_url: null, provider: 'direct', provider_link_id: null, ...row} as LinkRow;
  db.upsert('affiliate_links', full as any);
  return full;
}

/** The bio link of every active account (one per account, its own sub-ID). */
export function ensureAccountLinks(db: Db, cfg: AppConfig): LinkRow[] {
  return listAccounts(db)
    .filter((a) => a.active)
    .map((a) => upsertLink(db, {scope: 'account', account_id: a.id, slideshow_id: null, campaign_id: null, sub_id: accountSubId(a), url: withSubId(cfg.compliance.affiliateUrl, accountSubId(a)), placement: 'bio'}));
}

/** The identifier and link of one video: kept even when the video's CTA points to the bio link. */
export function ensureVideoLink(db: Db, cfg: AppConfig, slideshowId: string): LinkRow {
  const ss = db.get<{account_id: string; campaign_id: string | null}>('SELECT account_id, campaign_id FROM slideshows WHERE id = ?', slideshowId);
  if (!ss) throw new Error(`Vidéo inconnue : ${slideshowId}`);
  const sub = videoSubId(slideshowId);
  return upsertLink(db, {scope: 'video', account_id: ss.account_id, slideshow_id: slideshowId, campaign_id: ss.campaign_id, sub_id: sub, url: withSubId(cfg.compliance.affiliateUrl, sub), placement: null});
}

export function linksOf(db: Db, filter: {accountId?: string; slideshowId?: string; scope?: string} = {}): LinkRow[] {
  const w: string[] = [];
  const p: unknown[] = [];
  if (filter.accountId) (w.push('account_id = ?'), p.push(filter.accountId));
  if (filter.slideshowId) (w.push('slideshow_id = ?'), p.push(filter.slideshowId));
  if (filter.scope) (w.push('scope = ?'), p.push(filter.scope));
  return db.all<LinkRow>(`SELECT * FROM affiliate_links ${w.length ? `WHERE ${w.join(' AND ')}` : ''} ORDER BY scope, created_at`, ...p);
}

export interface AffiliateEventInput {
  day: string;
  subId?: string | null;
  kind: AffiliateKind;
  quantity?: number;
  amount?: number | null;
  currency?: string | null;
  status?: CommissionStatus | null;
  source: string;
  externalId?: string | null;
  note?: string | null;
}

/** Records one real figure (from the Systeme.io dashboard, a Zernio link, a Metricool SmartLink…). Idempotent per source + external id. */
export function recordEvent(db: Db, e: AffiliateEventInput): {id: string; created: boolean} {
  if (!KINDS.includes(e.kind)) throw new Error(`Type inconnu « ${e.kind} » (click, signup, sale, commission)`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.day)) throw new Error(`Date invalide « ${e.day} » (AAAA-MM-JJ)`);
  if (!e.source) throw new Error('Source obligatoire (d’où vient ce chiffre ?)');
  if (e.subId && !SUB_ID_RE.test(e.subId)) throw new Error(`Sub-ID invalide « ${e.subId} »`);
  const quantity = e.quantity ?? 1;
  if (!(quantity >= 0)) throw new Error('Quantité négative');
  if (e.amount !== undefined && e.amount !== null && !(e.amount >= 0)) throw new Error('Montant négatif : un remboursement se note avec le statut « refunded »');
  if (e.kind === 'commission') {
    if (e.amount === undefined || e.amount === null) throw new Error('Commission sans montant');
    if (!e.currency) throw new Error('Commission sans devise');
    if (!e.status || !STATUSES.includes(e.status)) throw new Error('Commission sans statut (pending, confirmed, cancelled, refunded)');
  }
  const ext = e.externalId ?? null;
  if (ext) {
    const old = db.get<{id: string}>('SELECT id FROM affiliate_events WHERE source = ? AND external_id = ?', e.source, ext);
    if (old) {
      db.run('UPDATE affiliate_events SET day = ?, sub_id = ?, kind = ?, quantity = ?, amount = ?, currency = ?, status = ?, note = ? WHERE id = ?', e.day, e.subId ?? null, e.kind, quantity, e.amount ?? null, e.currency ?? null, e.status ?? null, e.note ?? null, old.id);
      return {id: old.id, created: false};
    }
  }
  const row = {id: newId('aff'), day: e.day, sub_id: e.subId ?? null, kind: e.kind, quantity, amount: e.amount ?? null, currency: e.currency ?? null, status: e.status ?? null, source: e.source, external_id: ext, note: e.note ?? null, created_at: nowIso()};
  db.upsert('affiliate_events', row);
  return {id: row.id, created: true};
}

/** CSV columns accepted (French or English headers): date, sub, clics, inscriptions, ventes, commission, devise, statut, id. */
const HEADERS: Record<string, string> = {
  date: 'date', day: 'date', jour: 'date',
  sub: 'sub', subid: 'sub', 'sub-id': 'sub', sub_id: 'sub', source: 'sub',
  clicks: 'clicks', clics: 'clicks', clic: 'clicks', visits: 'clicks', visites: 'clicks',
  signups: 'signups', leads: 'signups', inscriptions: 'signups', referrals: 'signups', filleuls: 'signups',
  sales: 'sales', ventes: 'sales', commandes: 'sales', orders: 'sales',
  commission: 'commission', commissions: 'commission', amount: 'commission', montant: 'commission',
  currency: 'currency', devise: 'currency',
  status: 'status', statut: 'status', etat: 'status', état: 'status',
  id: 'id', reference: 'id', référence: 'id', transaction: 'id',
};
const STATUS_WORDS: Record<string, CommissionStatus> = {
  pending: 'pending', 'en attente': 'pending', attente: 'pending', unpaid: 'pending', 'non payée': 'pending',
  confirmed: 'confirmed', confirmée: 'confirmed', confirmee: 'confirmed', approved: 'confirmed', validée: 'confirmed', paid: 'confirmed', payée: 'confirmed', payee: 'confirmed',
  cancelled: 'cancelled', canceled: 'cancelled', annulée: 'cancelled', annulee: 'cancelled',
  refunded: 'refunded', remboursée: 'refunded', remboursee: 'refunded',
};

function parseCsv(text: string): string[][] {
  const sep = (text.split('\n')[0].match(/;/g)?.length ?? 0) > (text.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let cur: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) cur.push(cell.trim()), (cell = '');
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      cur.push(cell.trim());
      if (cur.some((x) => x !== '')) rows.push(cur);
      (cur = []), (cell = '');
    } else cell += c;
  }
  cur.push(cell.trim());
  if (cur.some((x) => x !== '')) rows.push(cur);
  return rows;
}

function num(s: string | undefined): number | null {
  if (s === undefined || s.trim() === '') return null;
  const n = Number(s.replace(/\s/g, '').replace(/[€$£]/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function isoDay(s: string): string {
  const t = s.trim();
  const fr = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (fr) return `${fr[3]}-${fr[2].padStart(2, '0')}-${fr[1].padStart(2, '0')}`;
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  throw new Error(`Date illisible « ${s} »`);
}

/** Import of figures copied or exported from the Systeme.io affiliate dashboard. */
export function importAffiliateCsv(db: Db, file: string, source = 'systeme-dashboard'): {lignes: number; evenements: number; erreurs: string[]} {
  const rows = parseCsv(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
  if (rows.length < 2) return {lignes: 0, evenements: 0, erreurs: ['fichier vide']};
  const head = rows[0].map((h) => HEADERS[h.toLowerCase().trim()] ?? null);
  if (!head.includes('date')) return {lignes: 0, evenements: 0, erreurs: ['colonne « date » introuvable']};
  let events = 0;
  const errors: string[] = [];
  rows.slice(1).forEach((r, i) => {
    const get = (k: string) => {
      const j = head.indexOf(k);
      return j >= 0 ? r[j] : undefined;
    };
    try {
      const day = isoDay(get('date') ?? '');
      const sub = (get('sub') ?? '').trim().toLowerCase() || null;
      const ref = get('id')?.trim() || `${day}:${sub ?? '-'}:${i}`;
      const base = {day, subId: sub, source};
      for (const [k, kind] of [['clicks', 'click'], ['signups', 'signup'], ['sales', 'sale']] as const) {
        const n = num(get(k));
        if (n !== null) (recordEvent(db, {...base, kind, quantity: n, externalId: `${ref}:${kind}`}), events++);
      }
      const amount = num(get('commission'));
      if (amount !== null) {
        const word = (get('status') ?? '').trim().toLowerCase();
        const status = STATUS_WORDS[word];
        if (!status) throw new Error(`statut de commission illisible « ${word || 'vide'} »`);
        recordEvent(db, {...base, kind: 'commission', amount, currency: (get('currency') ?? 'EUR').trim().toUpperCase() || 'EUR', status, externalId: `${ref}:commission`});
        events++;
      }
    } catch (e) {
      errors.push(`ligne ${i + 2} : ${(e as Error).message}`);
    }
  });
  db.event('affiliate', `Import affiliation (${source}) : ${events} chiffres, ${errors.length} erreurs`, {data: {file, errors}});
  return {lignes: rows.length - 1, evenements: events, erreurs: errors};
}

/** Metricool SmartLink rows (buttons or images: destination + clicks), read by a Claude session with the connector. */
export function importSmartlinkRows(db: Db, rows: Array<{id?: string | number; destination?: string; clicks?: number; day?: string}>, day = nowIso().slice(0, 10)): number {
  let n = 0;
  for (const r of rows) {
    if (!r.destination || r.clicks === undefined) continue;
    let sub: string | null = null;
    try {
      sub = new URL(r.destination).searchParams.get('sub');
    } catch {
      continue;
    }
    if (!sub) continue;
    // Totals since the button was created: one row per button, replaced at each reading.
    recordEvent(db, {day: r.day ?? day, subId: sub, kind: 'click', quantity: r.clicks, source: 'metricool-smartlink', externalId: `button:${r.id ?? r.destination}`});
    n++;
  }
  return n;
}

/** Zernio tracking links: real click counts read from Zernio (needs a tracking site in the Zernio workspace). */
export async function syncZernioLinks(db: Db, key = process.env.ZERNIO_API_KEY ?? 'proxy'): Promise<{liens: number; clics: number; erreurs: string[]}> {
  const links = db.all<LinkRow>("SELECT * FROM affiliate_links WHERE provider = 'zernio' AND provider_link_id IS NOT NULL");
  let clicks = 0;
  const errors: string[] = [];
  for (const l of links) {
    const from = new Date(Math.max(Date.parse(l.created_at), Date.now() - 89 * 86_400_000)).toISOString().slice(0, 10);
    const to = nowIso().slice(0, 10);
    const res = await fetch(`https://zernio.com/api/v1/tracking-links/${l.provider_link_id}/stats?fromDate=${from}&toDate=${to}`, {headers: {Authorization: `Bearer ${key}`}, signal: AbortSignal.timeout(30_000)});
    if (!res.ok) {
      errors.push(`${l.sub_id} : HTTP ${res.status}`);
      continue;
    }
    const s: any = await res.json();
    const n = Number(s.clicks ?? s.stats?.clicks ?? 0);
    // One running total per link, replaced at each reading (Zernio keeps clicks 90 days).
    recordEvent(db, {day: to, subId: l.sub_id, kind: 'click', quantity: n, source: 'zernio-link', externalId: `total:${l.provider_link_id}`, note: `clics du ${from} au ${to}`});
    clicks += n;
  }
  return {liens: links.length, clics: clicks, erreurs: errors};
}

export interface AffiliateTotals {
  clics: number;
  inscriptions: number;
  ventes: number;
  commissions: Record<string, {confirmees: number; en_attente: number; annulees: number; remboursees: number}>;
}

function emptyTotals(): AffiliateTotals {
  return {clics: 0, inscriptions: 0, ventes: 0, commissions: {}};
}

function addEvent(t: AffiliateTotals, e: {kind: string; quantity: number; amount: number | null; currency: string | null; status: string | null}): void {
  if (e.kind === 'click') t.clics += e.quantity;
  else if (e.kind === 'signup') t.inscriptions += e.quantity;
  else if (e.kind === 'sale') t.ventes += e.quantity;
  else if (e.kind === 'commission' && e.amount !== null) {
    const c = (t.commissions[e.currency ?? '?'] ??= {confirmees: 0, en_attente: 0, annulees: 0, remboursees: 0});
    const k = e.status === 'confirmed' ? 'confirmees' : e.status === 'pending' ? 'en_attente' : e.status === 'cancelled' ? 'annulees' : 'remboursees';
    c[k] = Math.round((c[k] + e.amount) * 100) / 100;
  }
}

/**
 * Report by sub-ID, account, platform, video and campaign. Click totals of one sub-ID can come from several
 * sources (dashboard, Zernio, SmartLink): the highest source is kept, they are never added together.
 */
export function affiliateReport(db: Db, opts: {from?: string; to?: string} = {}) {
  const from = opts.from ?? '0000-01-01';
  const to = opts.to ?? '9999-12-31';
  const links = new Map(db.all<LinkRow>('SELECT * FROM affiliate_links').map((l) => [l.sub_id, l]));
  const events = db.all<any>('SELECT * FROM affiliate_events WHERE day >= ? AND day <= ? ORDER BY day', from, to);
  const bySub = new Map<string, AffiliateTotals>();
  const clickBySource = new Map<string, Map<string, number>>();
  for (const e of events) {
    const sub = e.sub_id ?? '(sans sub-ID)';
    if (e.kind === 'click') {
      const m = clickBySource.get(sub) ?? new Map<string, number>();
      m.set(e.source, (m.get(e.source) ?? 0) + e.quantity);
      clickBySource.set(sub, m);
      continue;
    }
    const t = bySub.get(sub) ?? emptyTotals();
    addEvent(t, e);
    bySub.set(sub, t);
  }
  for (const [sub, m] of clickBySource) {
    const t = bySub.get(sub) ?? emptyTotals();
    t.clics = Math.max(...m.values());
    bySub.set(sub, t);
  }
  const total = emptyTotals();
  const byAccount: Record<string, AffiliateTotals> = {};
  const byPlatform: Record<string, AffiliateTotals> = {};
  const byVideo: Record<string, AffiliateTotals> = {};
  const byCampaign: Record<string, AffiliateTotals> = {};
  const merge = (into: AffiliateTotals, t: AffiliateTotals) => {
    into.clics += t.clics;
    into.inscriptions += t.inscriptions;
    into.ventes += t.ventes;
    for (const [cur, c] of Object.entries(t.commissions)) {
      const d = (into.commissions[cur] ??= {confirmees: 0, en_attente: 0, annulees: 0, remboursees: 0});
      for (const k of Object.keys(c) as Array<keyof typeof c>) d[k] = Math.round((d[k] + c[k]) * 100) / 100;
    }
  };
  const accounts = new Map(listAccounts(db).map((a) => [a.id, a]));
  const rows = [...bySub].map(([sub, t]) => {
    const l = links.get(sub);
    merge(total, t);
    const acc = l?.account_id ? accounts.get(l.account_id) : undefined;
    if (l?.account_id) merge((byAccount[l.account_id] ??= emptyTotals()), t);
    if (acc) merge((byPlatform[acc.platform] ??= emptyTotals()), t);
    if (l?.scope === 'video' && l.slideshow_id) merge((byVideo[l.slideshow_id] ??= emptyTotals()), t);
    if (l?.campaign_id) merge((byCampaign[l.campaign_id] ??= emptyTotals()), t);
    return {sub_id: sub, attribution: l ? (l.scope === 'video' ? 'vidéo' : l.scope === 'campaign' ? 'campagne' : 'compte') : 'inconnue', compte: l?.account_id ?? null, video: l?.slideshow_id ?? null, ...t};
  });
  return {periode: {du: from, au: to}, total, par_sub_id: rows, par_compte: byAccount, par_plateforme: byPlatform, par_video: byVideo, par_campagne: byCampaign, sources: [...new Set(events.map((e) => e.source))]};
}

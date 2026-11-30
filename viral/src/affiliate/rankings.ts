import type {Db} from '../core/db.js';
import type {AppConfig} from '../core/config.js';
import {id as newId, nowIso, parseJson} from '../core/util.js';
import {ensureVideoLink} from './affiliate.js';

/**
 * Affiliate conversion engine: one commercial line per video — its id, account, platform, campaign, tracking link
 * (the video's own sub-ID), clicks, conversions attributed to that link, confirmed commissions, production cost
 * (recorded calls to paid services, never estimated) and advertising spend (entered or imported) — and the six
 * rankings: views, retention, engagement, clicks, sales, commissions; the commercial ranking is net of costs.
 *
 * Attribution is honest: only events of the video's OWN link are given to the video. Clicks on an account's bio
 * link stay at account level (TikTok, Reels and Shorts have no clickable link in the post itself).
 */

export interface CommercialLine {
  video: string;
  titre: string;
  compte: string;
  plateforme: string;
  campagne: string | null;
  statut: string;
  lien_suivi: string | null;
  sub_id: string | null;
  publie_le: string | null;
  vues: number | null;
  retention: number | null;
  engagement: number | null;
  clics: number | null;
  inscriptions: number | null;
  ventes: number | null;
  commissions_confirmees: number | null;
  commissions_en_attente: number | null;
  cout_production: number;
  depenses_pub: number;
  marge_nette: number | null;
  cout_par_conversion: number | null;
  attribution: 'vidéo' | 'aucune donnée';
}

export function recordAdSpend(db: Db, e: {day: string; amountEur: number; slideshowId?: string; accountId?: string; campaignId?: string; platform?: string; source: string; note?: string}): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.day)) throw new Error(`Date invalide « ${e.day} » (AAAA-MM-JJ)`);
  if (!(e.amountEur >= 0)) throw new Error('Montant négatif');
  if (!e.slideshowId && !e.accountId && !e.campaignId) throw new Error('Dépense sans vidéo, compte ni campagne : à quoi l’attribuer ?');
  if (!e.source) throw new Error('Source obligatoire (facture, tableau de bord publicitaire…)');
  const id = newId('pub');
  db.upsert('ad_spend', {id, day: e.day, slideshow_id: e.slideshowId ?? null, account_id: e.accountId ?? null, campaign_id: e.campaignId ?? null, platform: e.platform ?? null, amount_eur: Math.round(e.amountEur * 100) / 100, source: e.source, note: e.note ?? null, created_at: nowIso()});
  db.event('affiliate', `Dépense publicitaire de ${e.amountEur} € enregistrée${e.slideshowId ? ` pour ${e.slideshowId}` : ''}`, {ref: e.slideshowId ?? e.campaignId ?? e.accountId});
  return id;
}

/** The commercial line of every video of ours (scheduled, published, approved). */
export function commercialLedger(db: Db, cfg?: AppConfig): CommercialLine[] {
  const rows = db.all(
    `SELECT s.id, s.title, s.hook, s.account_id, s.platform, s.campaign_id, s.status, s.winner_status, c.name AS campaign
       FROM slideshows s LEFT JOIN campaigns c ON c.id = s.campaign_id
      WHERE s.kind = 'video' AND s.status IN ('approved', 'scheduled', 'published')
      ORDER BY s.created_at`,
  );
  return rows.map((s) => {
    let link = db.get<{sub_id: string; url: string}>("SELECT sub_id, url FROM affiliate_links WHERE slideshow_id = ? AND scope = 'video'", s.id);
    if (!link && cfg) {
      try {
        const l = ensureVideoLink(db, cfg, s.id);
        link = {sub_id: l.sub_id, url: l.url};
      } catch {
        link = undefined;
      }
    }
    const p = db.get<any>('SELECT MAX(views) AS views, MAX(likes) AS likes, MAX(comments) AS comments, MAX(shares) AS shares, MAX(saves) AS saves, MAX(completion_rate) AS completion, MAX(avg_watch_s) AS avg, MAX(duration_s) AS dur, MIN(published_at) AS published FROM posts WHERE is_own = 1 AND slideshow_id = ?', s.id);
    const ev = (kind: string, field = 'quantity', status?: string) =>
      link ? db.get<{n: number | null; c: number}>(`SELECT SUM(${field}) AS n, COUNT(*) AS c FROM affiliate_events WHERE sub_id = ? AND kind = ?${status ? ' AND status = ?' : ''}`, link.sub_id, kind, ...(status ? [status] : [])) : undefined;
    const val = (x?: {n: number | null; c: number}) => (x && x.c > 0 ? x.n ?? 0 : null);
    const clicks = val(ev('click'));
    const signups = val(ev('signup'));
    const sales = val(ev('sale'));
    const confirmed = val(ev('commission', 'amount', 'confirmed'));
    const pending = val(ev('commission', 'amount', 'pending'));
    const cost = db.get<{c: number | null}>('SELECT SUM(cost_eur) AS c FROM provider_calls WHERE ref = ?', s.id)?.c ?? 0;
    const ads = db.get<{c: number | null}>('SELECT SUM(amount_eur) AS c FROM ad_spend WHERE slideshow_id = ?', s.id)?.c ?? 0;
    const views = p?.views ?? null;
    const inter = views ? (p.likes ?? 0) + (p.comments ?? 0) + (p.shares ?? 0) + (p.saves ?? 0) : null;
    const conversions = (sales ?? 0) + (signups ?? 0);
    const anyData = clicks !== null || sales !== null || signups !== null || confirmed !== null;
    return {
      video: s.id,
      titre: s.hook ?? s.title,
      compte: s.account_id,
      plateforme: s.platform,
      campagne: s.campaign ?? null,
      statut: s.winner_status ?? s.status,
      lien_suivi: link?.url ?? null,
      sub_id: link?.sub_id ?? null,
      publie_le: p?.published ?? null,
      vues: views,
      retention: p?.completion ?? (p?.avg && p?.dur ? Math.round((p.avg / p.dur) * 1000) / 1000 : null),
      engagement: views ? Math.round((inter! / views) * 10000) / 100 : null,
      clics: clicks,
      inscriptions: signups,
      ventes: sales,
      commissions_confirmees: confirmed,
      commissions_en_attente: pending,
      cout_production: Math.round(cost * 100) / 100,
      depenses_pub: Math.round(ads * 100) / 100,
      marge_nette: confirmed !== null ? Math.round((confirmed - cost - ads) * 100) / 100 : null,
      cout_par_conversion: conversions > 0 ? Math.round(((cost + ads) / conversions) * 100) / 100 : null,
      attribution: anyData ? 'vidéo' : 'aucune donnée',
    } as CommercialLine;
  });
}

const RANKINGS = {
  vues: (l: CommercialLine) => l.vues,
  retention: (l: CommercialLine) => l.retention,
  engagement: (l: CommercialLine) => l.engagement,
  clics: (l: CommercialLine) => l.clics,
  ventes: (l: CommercialLine) => l.ventes,
  commissions: (l: CommercialLine) => l.commissions_confirmees,
} as const;
export type RankingKey = keyof typeof RANKINGS;

/** The six rankings (best first). Videos without the figure are listed apart (« sans donnée »), never as 0. */
export function rankings(ledger: CommercialLine[], limit = 20) {
  const out: Record<string, {classement: Array<{position: number; video: string; titre: string; compte: string; valeur: number}>; sans_donnee: number}> = {};
  for (const [k, f] of Object.entries(RANKINGS)) {
    const withData = ledger.filter((l) => f(l) !== null);
    out[k] = {
      classement: withData
        .sort((a, b) => (f(b) as number) - (f(a) as number))
        .slice(0, limit)
        .map((l, i) => ({position: i + 1, video: l.video, titre: l.titre, compte: l.compte, valeur: f(l) as number})),
      sans_donnee: ledger.length - withData.length,
    };
  }
  return out;
}

/**
 * Commercial ranking net of costs: confirmed commissions minus production cost and advertising spend, then sales,
 * then clicks; the cost per conversion is shown when it can be computed.
 */
export function commercialRanking(ledger: CommercialLine[]) {
  return ledger
    .filter((l) => l.attribution === 'vidéo' || l.depenses_pub > 0 || l.cout_production > 0)
    .sort((a, b) => (b.marge_nette ?? -Infinity) - (a.marge_nette ?? -Infinity) || (b.ventes ?? 0) - (a.ventes ?? 0) || (b.clics ?? 0) - (a.clics ?? 0))
    .map((l, i) => ({position: i + 1, ...l}));
}

/** Totals of the commercial engine, with what is known and what is not. */
export function commercialSummary(db: Db, cfg?: AppConfig) {
  const ledger = commercialLedger(db, cfg);
  const sum = (f: (l: CommercialLine) => number | null) => {
    const xs = ledger.map(f).filter((x): x is number => x !== null);
    return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100 : null;
  };
  const accountClicks = db.get<{n: number | null; c: number}>("SELECT SUM(e.quantity) AS n, COUNT(*) AS c FROM affiliate_events e JOIN affiliate_links l ON l.sub_id = e.sub_id WHERE l.scope = 'account' AND e.kind = 'click'");
  return {
    videos: ledger.length,
    avec_donnees_affiliees: ledger.filter((l) => l.attribution === 'vidéo').length,
    clics_videos: sum((l) => l.clics),
    clics_liens_de_bio: accountClicks && accountClicks.c > 0 ? accountClicks.n ?? 0 : null,
    ventes: sum((l) => l.ventes),
    commissions_confirmees: sum((l) => l.commissions_confirmees),
    cout_production: sum((l) => l.cout_production),
    depenses_pub: sum((l) => l.depenses_pub),
    note: 'Seules les données importées du tableau de bord affilié Systeme.io (CSV ou saisie), des liens suivis Zernio ou des SmartLinks Metricool comptent : sans import, les chiffres restent « — », jamais 0.',
    _ledger: ledger,
  };
}

export {parseJson as _pj};

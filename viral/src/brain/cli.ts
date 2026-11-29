import type {Db} from '../core/db.js';
import type {AppConfig} from '../core/config.js';
import {autopilot, budgetLeft, setAutopilot, spent, stopState} from '../core/control.js';

export const BRAIN_HELP = `
  Pilotage      control:stop [--reason "…"] (STOP GLOBAL : plus aucune tâche, posts Zernio suspendus) · control:resume · control:status
                autopilot:status · autopilot:set [--enabled true] [--per-day 1] [--accounts a,b] [--budget-day 0] [--budget-month 0]
                       [--durations 30,45] [--ab true] [--winners true] [--replicate true] [--objective ventes|clics|vues|abonnes]
                       [--validation true] (validation manuelle de chaque vidéo) [--max-generations-day 6] [--max-generations-month 120] [--max-publications-day 8]
                brain:run [--dry-run] [--no-production] (un passage de l'autopilote en 13 étapes) · brain:agents (rôles et journal)
  Affiliation   affiliate:links (liens à mettre en bio, un sub-ID par compte) · affiliate:report [--from AAAA-MM-JJ] [--to …]
                affiliate:import <export.csv> (chiffres du tableau de bord affilié Systeme.io) · affiliate:sync (clics des liens Zernio)
                affiliate:record --date AAAA-MM-JJ --kind click|signup|sale|commission [--sub tt-12eure21] [--quantity 1]
                       [--amount 10.2 --currency EUR --status pending|confirmed|cancelled|refunded] [--id réf] [--source systeme-dashboard]
                affiliate:smartlinks <lignes.json> (clics des boutons SmartLink Metricool) · affiliate:zernio-links --site <url>
  Tests A/B     ab:create <vidéo> [--dims hook,narration,montage,musique,cta] · ab:list · ab:evaluate [test] · ab:produce [--max 2]
  Gagnantes     tiers:classify · winners [--account x]
  Campagnes     campaign:create --name "…" --objective ventes [--category educatif] [--accounts a,b] [--start …] [--end …] [--budget 0]
                campaign:list · campaign:assign <campagne> <vidéo…> [--category comparatif] · campaign:categories`;

type Out = (x: unknown) => void;

const bool = (v: unknown) => (v === undefined ? undefined : v === true || v === 'true' || v === '1' || v === 'oui');
const list = (v: unknown) => (typeof v === 'string' ? v.split(',').map((x) => x.trim()).filter(Boolean) : undefined);

export async function brainCommand(cmd: string, pos: string[], flags: Record<string, string | boolean>, db: Db, cfg: AppConfig, out: Out): Promise<boolean> {
  const log = (l: string) => console.error(l);
  switch (cmd) {
    case 'control:stop': {
      const {stopAll} = await import('./brain.js');
      out(await stopAll(db, (flags.reason as string) ?? 'arrêt demandé'));
      return true;
    }
    case 'control:resume': {
      const {resumeAll} = await import('./brain.js');
      out(resumeAll(db, cfg));
      return true;
    }
    case 'control:status':
      out({stop: stopState(db), autopilote: autopilot(db), depenses: spent(db), budget_restant: budgetLeft(db), dernier_passage: db.setting('brain.lastTick', null)});
      return true;
    case 'autopilot:status':
      out({...autopilot(db), budget_restant: budgetLeft(db)});
      return true;
    case 'autopilot:set': {
      const patch: Record<string, unknown> = {};
      if (bool(flags.enabled) !== undefined) patch.enabled = bool(flags.enabled);
      if (flags['per-day'] !== undefined) patch.videosPerDay = Number(flags['per-day']);
      if (list(flags.accounts)) patch.accounts = list(flags.accounts);
      if (flags['budget-day'] !== undefined) patch.budgetDailyEur = Number(flags['budget-day']);
      if (flags['budget-month'] !== undefined) patch.budgetMonthlyEur = Number(flags['budget-month']);
      if (list(flags.formats)) patch.formats = list(flags.formats);
      if (list(flags.durations)) patch.durations = list(flags.durations)!.map(Number);
      if (list(flags.languages)) patch.languages = list(flags.languages);
      if (list(flags.niches)) patch.niches = list(flags.niches);
      if (bool(flags.ab) !== undefined) patch.abTests = bool(flags.ab);
      if (bool(flags.winners) !== undefined) patch.winners = bool(flags.winners);
      if (flags.objective) patch.objective = flags.objective;
      if (bool(flags.validation) !== undefined) patch.requireValidation = bool(flags.validation);
      if (bool(flags.replicate) !== undefined) patch.replicateWinners = bool(flags.replicate);
      if (flags['max-generations-day'] !== undefined) patch.maxGenerationsPerDay = Number(flags['max-generations-day']);
      if (flags['max-generations-month'] !== undefined) patch.maxGenerationsPerMonth = Number(flags['max-generations-month']);
      if (flags['max-publications-day'] !== undefined) patch.maxPublicationsPerDay = Number(flags['max-publications-day']);
      out(setAutopilot(db, patch as any));
      return true;
    }
    case 'brain:run': {
      const {brainTick} = await import('./brain.js');
      out(await brainTick(db, cfg, {dryRun: !!flags['dry-run'], noProduction: !!flags['no-production'], log}));
      return true;
    }
    case 'brain:agents': {
      const {agentBoard} = await import('./journal.js');
      out(agentBoard(db));
      return true;
    }
    case 'affiliate:links': {
      const {ensureAccountLinks, linksOf} = await import('../affiliate/affiliate.js');
      ensureAccountLinks(db, cfg);
      out(linksOf(db, {scope: 'account'}).map((l) => ({compte: l.account_id, sub_id: l.sub_id, lien_a_mettre_en_bio: l.short_url ?? l.url, lien_direct: l.url})));
      return true;
    }
    case 'affiliate:report': {
      const {affiliateReport} = await import('../affiliate/affiliate.js');
      out(affiliateReport(db, {from: flags.from as string | undefined, to: flags.to as string | undefined}));
      return true;
    }
    case 'affiliate:import': {
      const {importAffiliateCsv} = await import('../affiliate/affiliate.js');
      out(importAffiliateCsv(db, pos[0], (flags.source as string) ?? 'systeme-dashboard'));
      return true;
    }
    case 'affiliate:record': {
      const {recordEvent} = await import('../affiliate/affiliate.js');
      out(
        recordEvent(db, {
          day: String(flags.date ?? new Date().toISOString().slice(0, 10)),
          subId: (flags.sub as string) ?? null,
          kind: flags.kind as any,
          quantity: flags.quantity !== undefined ? Number(flags.quantity) : undefined,
          amount: flags.amount !== undefined ? Number(String(flags.amount).replace(',', '.')) : null,
          currency: (flags.currency as string) ?? null,
          status: (flags.status as any) ?? null,
          source: (flags.source as string) ?? 'systeme-dashboard',
          externalId: (flags.id as string) ?? null,
          note: (flags.note as string) ?? null,
        }),
      );
      return true;
    }
    case 'affiliate:sync': {
      const {syncZernioLinks} = await import('../affiliate/affiliate.js');
      out(await syncZernioLinks(db));
      return true;
    }
    case 'affiliate:smartlinks': {
      const fs = await import('node:fs');
      const {importSmartlinkRows} = await import('../affiliate/affiliate.js');
      out({boutons: importSmartlinkRows(db, JSON.parse(fs.readFileSync(pos[0], 'utf8')))});
      return true;
    }
    case 'affiliate:zernio-links': {
      // Tracking links in front of each account's bio link: real click counts readable by the machine.
      const {ensureAccountLinks} = await import('../affiliate/affiliate.js');
      const {listAccounts} = await import('../core/accounts.js');
      const key = process.env.ZERNIO_API_KEY ?? 'proxy';
      const site = flags.site as string;
      if (!site) throw new Error('--site <url> obligatoire : le site de suivi Zernio (ta page, ou la page Systeme.io de destination)');
      const profileId = listAccounts(db).find((a) => a.provider === 'zernio' && a.providerProfileId)?.providerProfileId;
      if (!profileId) throw new Error('Aucun profil Zernio connu');
      const h = {Authorization: `Bearer ${key}`, 'Content-Type': 'application/json'};
      const sites: any = await (await fetch('https://zernio.com/api/v1/tracking-sites', {headers: h})).json();
      let siteId = (sites.sites ?? []).find((s: any) => (s.domains ?? []).some((d: string) => site.includes(d)) || s.url === site)?._id;
      if (!siteId) {
        const res = await fetch('https://zernio.com/api/v1/tracking-sites', {method: 'POST', headers: {...h, 'Idempotency-Key': `viral-site-${profileId}`}, body: JSON.stringify({profileId, url: site})});
        const body: any = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(`Zernio refuse le site de suivi : HTTP ${res.status} ${JSON.stringify(body).slice(0, 300)}`);
        siteId = body.site?._id ?? body._id ?? body.id;
      }
      const made: unknown[] = [];
      for (const l of ensureAccountLinks(db, cfg)) {
        if (l.provider === 'zernio' && l.provider_link_id) {
          made.push({compte: l.account_id, lien: l.short_url, deja: true});
          continue;
        }
        const res = await fetch('https://zernio.com/api/v1/tracking-links', {method: 'POST', headers: {...h, 'Idempotency-Key': `viral-link-${l.sub_id}`}, body: JSON.stringify({siteId, name: `Bio ${l.account_id}`, destinations: [{url: l.url, weight: 100}]})});
        const body: any = await res.json().catch(() => ({}));
        if (!res.ok) {
          made.push({compte: l.account_id, erreur: `HTTP ${res.status} ${JSON.stringify(body).slice(0, 200)}`});
          continue;
        }
        const link = body.link ?? body;
        db.run("UPDATE affiliate_links SET provider = 'zernio', provider_link_id = ?, short_url = ? WHERE id = ?", link._id ?? link.id, link.shortUrl ?? link.url ?? null, l.id);
        made.push({compte: l.account_id, lien: link.shortUrl ?? link.url ?? null});
      }
      out({site: siteId, liens: made});
      return true;
    }
    case 'ab:create': {
      const {createExperiment} = await import('../experiments/ab.js');
      out(await createExperiment(db, cfg, pos[0], {dimensions: list(flags.dims) as any}));
      return true;
    }
    case 'ab:list': {
      const {listExperiments} = await import('../experiments/ab.js');
      out(listExperiments(db, flags.account as string | undefined));
      return true;
    }
    case 'ab:evaluate': {
      const {evaluateExperiment} = await import('../experiments/ab.js');
      const ids = pos.length ? pos : db.all("SELECT id FROM experiments WHERE status IN ('preparation', 'en_cours')").map((r) => r.id);
      out(ids.map((id) => evaluateExperiment(db, id)));
      return true;
    }
    case 'ab:produce': {
      const {pendingVariants} = await import('../experiments/ab.js');
      const {stepMusic, stepRender, stepVisuals, stepVoice} = await import('../video/produce.js');
      const {runVideoQc} = await import('../video/qc.js');
      const {assertRunning} = await import('../core/control.js');
      const res: unknown[] = [];
      for (const id of pendingVariants(db, Number(flags.max ?? 2))) {
        assertRunning(db, 'production d’une variante');
        await stepVoice(db, id);
        await stepVisuals(db, cfg, id);
        stepMusic(db, id);
        await stepRender(db, cfg, id, {});
        const q = runVideoQc(db, cfg, id);
        res.push({variante: id, ok: q.ok, score: q.score, erreurs: q.errors.map((e) => e.message)});
        log(`${q.ok ? '✓' : '✗'} variante ${id}`);
      }
      out(res);
      return true;
    }
    case 'tiers:classify': {
      const {classifyVideos} = await import('../experiments/tiers.js');
      out(classifyVideos(db));
      return true;
    }
    case 'winners': {
      const {winners} = await import('../experiments/tiers.js');
      out(winners(db, flags.account as string | undefined));
      return true;
    }
    case 'campaign:create': {
      const {createCampaign} = await import('../affiliate/campaigns.js');
      out({id: createCampaign(db, {name: String(flags.name ?? ''), objective: String(flags.objective ?? 'ventes'), category: flags.category as string | undefined, accounts: list(flags.accounts), startsAt: flags.start as string | undefined, endsAt: flags.end as string | undefined, budgetEur: flags.budget !== undefined ? Number(flags.budget) : undefined, notes: flags.notes as string | undefined})});
      return true;
    }
    case 'campaign:list': {
      const {campaignBoard} = await import('../affiliate/campaigns.js');
      out(campaignBoard(db));
      return true;
    }
    case 'campaign:assign': {
      const {assignToCampaign} = await import('../affiliate/campaigns.js');
      out({videos: assignToCampaign(db, pos[0], pos.slice(1), flags.category as string | undefined)});
      return true;
    }
    case 'campaign:categories': {
      const {categoryBoard} = await import('../affiliate/campaigns.js');
      out(categoryBoard(db));
      return true;
    }
    default:
      return false;
  }
}

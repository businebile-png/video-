import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {describe, expect, it} from 'vitest';
import {generate} from '../src/generate/generate.js';
import {runQc} from '../src/qc/qc.js';
import {AiRouter} from '../src/ai/router.js';
import {tmpDb} from './helpers.js';
import {accountSubId, affiliateReport, ensureAccountLinks, ensureVideoLink, importAffiliateCsv, importSmartlinkRows, recordEvent, videoSubId, withSubId} from '../src/affiliate/affiliate.js';
import {getAccount} from '../src/core/accounts.js';
import {probabilityBest} from '../src/experiments/ab.js';

describe('contrôle qualité des vidéos issues de carrousels', () => {
  it('ignore les images de l’ancien carrousel (la vidéo est contrôlée sur son MP4)', async () => {
    const {db, cfg} = tmpDb();
    const r = await generate(db, cfg, {accountId: 'instagram-12eu125', quantity: 1, seed: 'qc-video'}, new AiRouter(db, cfg, {}));
    const id = r.slideshowIds[0];
    db.upsert('images', {id: 'img1', slideshow_id: id, slide_index: 0, path: 'renders/absent/slide-1.jpg', width: 1080, height: 1350, bytes: 1000, sha256: 'x', public_url: null, created_at: new Date().toISOString()});
    expect(runQc(db, cfg, id).errors.some((e) => e.check === 'visuel')).toBe(true);
    db.run("UPDATE slideshows SET kind = 'video', format = '9:16' WHERE id = ?", id);
    const q = runQc(db, cfg, id);
    expect(q.errors.filter((e) => e.check === 'visuel' || e.check === 'dimensions')).toEqual([]);
    expect(q.checks.dimensions).toBe('vidéo (MP4)');
  });
});

describe('affiliation', () => {
  const BASE = 'https://systeme.io/fr?sa=sa0284377331559446b0fd317c047c9b41281fb597';
  it('ajoute le sub-ID officiel et refuse un lien qui ne serait pas suivi', () => {
    expect(withSubId(BASE, 'tt-12eure21')).toBe(`${BASE}&sub=tt-12eure21`);
    expect(() => withSubId('https://www.systeme.io/fr?sa=sa01', 'x')).toThrow(/www/);
    expect(() => withSubId('https://systeme.io/fr', 'x')).toThrow(/sa/);
    expect(() => withSubId(BASE, 'Pas Bon!')).toThrow(/Sub-ID/);
    expect(accountSubId({platform: 'youtube', handle: 'Zzetu_off'})).toBe('yt-zzetu-off');
    expect(videoSubId('ss_mx00q8ja8db1915b')).toBe('v-q8ja8db1915b');
  });
  it('rattache les chiffres réels au bon compte et ne mélange pas les sources de clics', () => {
    const {db, cfg, dir} = tmpDb();
    const links = ensureAccountLinks(db, cfg);
    const tt = links.find((l) => l.account_id === 'tiktok-12eure21')!;
    expect(tt.url).toContain('&sub=tt-12eure21');
    expect(ensureAccountLinks(db, cfg).length).toBe(links.length);
    // The same 40 clicks seen by the dashboard and by a SmartLink: counted once.
    const csv = path.join(dir, 'export.csv');
    fs.writeFileSync(csv, 'Date;Sub-ID;Clics;Inscriptions;Ventes;Commission;Devise;Statut\n03/12/2026;tt-12eure21;40;3;1;10,20;EUR;En attente\n04/12/2026;tt-12eure21;;;;5,00;EUR;Remboursée\n');
    const imp = importAffiliateCsv(db, csv);
    expect(imp.erreurs).toEqual([]);
    expect(importAffiliateCsv(db, csv).evenements).toBe(imp.evenements);
    importSmartlinkRows(db, [{id: 1, destination: tt.url, clicks: 40}]);
    const rep = affiliateReport(db);
    expect(rep.par_compte['tiktok-12eure21']).toMatchObject({clics: 40, inscriptions: 3, ventes: 1, commissions: {EUR: {en_attente: 10.2, remboursees: 5, confirmees: 0}}});
    expect(rep.par_plateforme.tiktok.clics).toBe(40);
    expect(() => recordEvent(db, {day: '2026-12-05', kind: 'commission', amount: 3, source: 'manuel'})).toThrow(/devise/);
    expect(() => recordEvent(db, {day: '2026-12-05', kind: 'sale', amount: -3, source: 'manuel'})).toThrow(/négatif/);
  });
  it('donne à chaque vidéo son identifiant de suivi', async () => {
    const {db, cfg} = tmpDb();
    const r = await generate(db, cfg, {accountId: 'tiktok-12eure21', quantity: 1, seed: 'aff'}, new AiRouter(db, cfg, {}));
    const l = ensureVideoLink(db, cfg, r.slideshowIds[0]);
    expect(l.scope).toBe('video');
    expect(l.url).toContain(`&sub=${videoSubId(r.slideshowIds[0])}`);
    expect(getAccount(db, 'tiktok-12eure21').id).toBe(l.account_id);
  });
});

describe('tests A/B', () => {
  it('ne déclare pas de gagnant sur des écarts que le hasard explique', () => {
    const close = probabilityBest([{successes: 30, trials: 300}, {successes: 33, trials: 300}], 4000, 's');
    expect(Math.max(...close)).toBeLessThan(0.95);
    const clear = probabilityBest([{successes: 30, trials: 1000}, {successes: 90, trials: 1000}], 4000, 's');
    expect(clear[1]).toBeGreaterThan(0.99);
  });
});

export const tmp = os.tmpdir();

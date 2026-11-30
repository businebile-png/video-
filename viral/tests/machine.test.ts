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
import {addDays, zonedInstant, zonedParts} from '../src/core/util.js';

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

import {vi, afterEach} from 'vitest';
import {setStop, isStopped, autopilot, setAutopilot} from '../src/core/control.js';
import {stopAll, resumeAll, brainTick} from '../src/brain/brain.js';
import {runDue} from '../src/publish/runner.js';
import {createExperiment, evaluateExperiment} from '../src/experiments/ab.js';
import {createProject} from '../src/video/produce.js';
import {draftsForVideos} from '../src/video/script.js';
import {classifyVideos} from '../src/experiments/tiers.js';

afterEach(() => vi.unstubAllGlobals());

describe('STOP GLOBAL et autopilote', () => {
  it('suspend les posts Zernio à venir, bloque la file, puis les replanifie à la reprise', async () => {
    const {db, cfg} = tmpDb();
    // A fixed hour far from the reserved video times (10:00 and 20:00), three days ahead.
    const at = zonedInstant(addDays(zonedParts(new Date(), cfg.accounts.timezone).dateKey, 3), '12:30', cfg.accounts.timezone).toISOString();
    const now = new Date().toISOString();
    db.upsert('schedule', {id: 'z1', slideshow_id: 'ss_z1', account_id: 'tiktok-12eure21', platform: 'tiktok', provider: 'zernio', scheduled_for: at, status: 'queued_remote', provider_post_id: 'post-z1', attempts: 1, max_attempts: 3, created_at: now, updated_at: now});
    db.upsert('schedule', {id: 'p1', slideshow_id: 'ss_p1', account_id: 'youtube-zzetu', platform: 'youtube', provider: 'zernio', scheduled_for: new Date(Date.now() + 3_600_000).toISOString(), status: 'planned', attempts: 0, max_attempts: 3, created_at: now, updated_at: now});
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: any) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      return new Response('{}', {status: 200});
    });
    const r = await stopAll(db, 'test');
    expect(isStopped(db)).toBe(true);
    expect(calls).toContain('DELETE https://zernio.com/api/v1/posts/post-z1');
    expect(db.get('SELECT status, provider_post_id FROM schedule WHERE id = ?', 'z1')).toMatchObject({status: 'suspended', provider_post_id: null});
    expect(r.suspendues.length).toBe(2);
    const due = await runDue(db, cfg, {leadMinutes: 400 * 60});
    expect(due.queued + due.published).toBe(0);
    expect((await brainTick(db, cfg)).note).toMatch(/STOP/);
    const back = resumeAll(db, cfg);
    expect(isStopped(db)).toBe(false);
    expect(back.replanifiees.length).toBe(2);
    expect(db.get('SELECT status, scheduled_for FROM schedule WHERE id = ?', 'z1')).toMatchObject({status: 'planned', scheduled_for: at});
  });
  it('valide les réglages et ne prévoit la production que si l’autopilote est actif', async () => {
    const {db, cfg} = tmpDb();
    expect(autopilot(db).enabled).toBe(false);
    expect(() => setAutopilot(db, {videosPerDay: 500})).toThrow();
    let t = await brainTick(db, cfg, {dryRun: true});
    expect(t.plan.some((p) => p.agent === 'script-writer')).toBe(false);
    setAutopilot(db, {enabled: true, videosPerDay: 2, maxGenerationsPerDay: 3});
    t = await brainTick(db, cfg, {dryRun: true});
    // The 13 steps of the engine, in order; production only when the autopilot is on, within the generation caps.
    expect(t.plan.map((p) => p.tache.split('.')[0])).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13']);
    expect(t.plan.find((p) => p.agent === 'script-writer')?.raison).toMatch(/reste 3 génération/);
    setStop(db, false);
  });
});

describe('variantes A/B', () => {
  it('chaque variante ne change qu’un seul critère et reste un projet à produire', async () => {
    const {db, cfg} = tmpDb();
    const account = getAccount(db, 'tiktok-12eure21');
    const {drafts} = await draftsForVideos(db, cfg, {account, format: 'educatif', duration: 30, quantity: 1, seed: 'ab-test', engine: 'composer'});
    const base = createProject(db, cfg, drafts[0], {format: 'educatif', duration: 30, voice: 'claire', visuals: 'motion', seed: 'ab-test'});
    await expect(createExperiment(db, cfg, base)).rejects.toThrow(/validée/);
    db.run("UPDATE slideshows SET status = 'scheduled' WHERE id = ?", base);
    const exp = await createExperiment(db, cfg, base, {dimensions: ['narration', 'montage', 'musique', 'cta']});
    const baseSpec = JSON.parse(db.get('SELECT video_json FROM slideshows WHERE id = ?', base)!.video_json);
    for (const v of exp.variants.filter((x) => x.slideshowId)) {
      const row = db.get('SELECT status, parent_id, video_json FROM slideshows WHERE id = ?', v.slideshowId)!;
      expect(row).toMatchObject({status: 'draft', parent_id: base});
      const s = JSON.parse(row.video_json);
      if (v.dimension === 'narration') expect(s.voice.id).not.toBe(baseSpec.voice.id);
      if (v.dimension === 'montage') expect(s.template).not.toBe(baseSpec.template);
      if (v.dimension === 'musique') expect(s.music.mood).not.toBe(baseSpec.music.mood);
      if (v.dimension === 'cta') expect(s.script.cta).not.toBe(baseSpec.script.cta);
      if (v.dimension !== 'montage') expect(s.template).toBe(baseSpec.template);
      if (v.dimension !== 'narration') expect(s.voice.id).toBe(baseSpec.voice.id);
      expect(s.script.hook).toBe(baseSpec.script.hook);
    }
    await expect(createExperiment(db, cfg, base)).rejects.toThrow(/déjà en cours/);
    const ev = evaluateExperiment(db, exp.id);
    expect(ev.gagnant).toBeNull();
    expect(ev.raison).toMatch(/pas encore publiée/);
    expect(classifyVideos(db)).toEqual([]);
  });
});

import {introFor, recount, speakable as speak} from '../src/video/script.js';

describe('script : ce qui est dit correspond à ce qui est montré', () => {
  it('donne le vrai nombre de points gardés et complète une intro tronquée', () => {
    expect(introFor('Avec la correction pour chacune.', 4, 2, 'erreurs à éviter')).toBe('Deux erreurs à éviter, avec la correction pour chacune.');
    expect(introFor('Voici les 4 erreurs à éviter.', 4, 3, 'erreurs à éviter')).toBe('Voici les 3 erreurs à éviter.');
    expect(recount('Quatre erreurs qui bloquent ta formation', 4, 2)).toBe('Deux erreurs qui bloquent ta formation');
    expect(recount('Ce qui bloque ta formation', 4, 2)).toBe('Ce qui bloque ta formation');
  });
  it('dit « La solution : » au lieu de « À faire : » (entendu « affaire »)', () => {
    expect(speak('Erreur : Créer avant de vendre. À faire : Teste l’intérêt.')).toBe('Erreur : Créer avant de vendre. La solution : Teste l’intérêt.');
    expect(speak('Il reste beaucoup à faire.')).toBe('Il reste beaucoup à faire.');
  });
});

import {piecesFor, addToPack, matchTranscript, pending} from '../src/video/manual-voice.js';
import {boundsFromWords} from '../src/video/voice.js';

describe('voix faites à la main (TTSMaker)', () => {
  it('découpe le texte en morceaux de 480 caractères au plus, sans couper une phrase', () => {
    const long = 'Phrase numéro un, assez longue pour peser dans le compte. '.repeat(12).trim();
    const pieces = piecesFor(['Accroche courte.', long, 'Systeme.io réunit tout. Lien en bio.']);
    for (const p of pieces) expect(p.text.length).toBeLessThanOrEqual(480);
    expect(pieces.map((p) => p.text).join(' ')).toContain('Système point io');
    expect(pieces.at(-1)!.text).toContain('Le lien est dans ma bio');
    expect(pieces.flatMap((p) => p.scenes)).toEqual(expect.arrayContaining([0, 1, 2]));
  });
  it('retrouve à l’écoute à quelle vidéo et quel morceau appartient un fichier', () => {
    const {db} = tmpDb();
    db.setSetting('voice.pending', {
      a: {id: 'a', account: 'tiktok-12eure21', slot: null, received: {}, since: '', pieces: [{n: 1, text: 'Ce qui bloque ta formation en ligne, et comment corriger.', scenes: [0]}, {n: 2, text: 'Le lien est dans ma bio. Enregistre cette vidéo.', scenes: [1]}]},
      b: {id: 'b', account: 'tiktok-12eure21', slot: null, received: {}, since: '', pieces: [{n: 1, text: 'Cinq choses à savoir sur les formules de Systeme.io.', scenes: [0]}]},
    });
    expect(matchTranscript(db, 'le lien est dans ma bio enregistre cette vidéo')).toMatchObject({id: 'a', n: 2});
    expect(matchTranscript(db, '5 choses à savoir sur les formules de système.io')).toMatchObject({id: 'b', n: 1});
    expect(matchTranscript(db, 'une phrase qui ne correspond à rien du tout ici')).toBeNull();
    expect(pending(db).length).toBe(2);
    void addToPack;
  });
  it('place chaque scène entre son premier et son dernier mot entendus', () => {
    const w = (text: string, start: number) => ({text, start, end: start + 0.3});
    const heard = [w('Bonjour', 0.1), w('à', 0.5), w('tous.', 0.8), w('Voici', 1.6), w('la', 1.9), w('suite.', 2.2), w('Fin.', 3.4)];
    const b = boundsFromWords(['Bonjour à tous.', 'Voici la suite.', 'Fin.'], heard, 4);
    expect(b[0]).toEqual({start: 0.1, end: 1.1});
    expect(b[1]).toEqual({start: 1.6, end: 2.5});
    expect(b[2]).toEqual({start: 3.4, end: 3.7});
  });
});

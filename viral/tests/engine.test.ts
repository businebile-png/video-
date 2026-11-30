import {describe, expect, it} from 'vitest';
import {tmpDb} from './helpers.js';
import {BEATS, HOOK_KINDS, allConcepts, alternativeHook, beatOf, buildConcept, checkComposition, isLegacyComposition, scriptFromConcept, spokenBody, upgradeConcept} from '../src/video/narrative.js';
import {attachPunctuation, motionReport, planShots, sceneTimes} from '../src/video/cinema.js';
import {pickClip, type StockClip} from '../src/video/stock.js';
import {createCinemaProject, pickConcepts, takenHooks, usedConcepts} from '../src/video/concepts.js';
import {classifyAll} from '../src/intel/classify.js';
import {detectWinners} from '../src/experiments/winners.js';
import {commercialLedger, commercialRanking, rankings, recordAdSpend} from '../src/affiliate/rankings.js';
import {recordEvent, ensureVideoLink} from '../src/affiliate/affiliate.js';
import {variantSpec, CINEMA_DIMENSIONS} from '../src/experiments/ab.js';
import {generationRoom, setAutopilot} from '../src/core/control.js';
import {raiseAlert, openAlerts, ackAlerts} from '../src/core/alerts.js';
import {savePosts} from '../src/intel/store.js';
import {loadSpec} from '../src/video/produce.js';
import type {VideoSpec, VoiceTrack} from '../src/video/types.js';

const opts = {duration: 45 as const, cta: 'Lien en bio', linkHint: 'bio', hashtags: ['#business'], seed: 't'};

describe('composition en 6 temps', () => {
  const all = allConcepts('test', 45);
  it('des concepts honnêtes pour les quatre types d’accroche', () => {
    expect([...HOOK_KINDS]).toEqual(['question', 'surprise', 'affirmation', 'situation']);
    expect(all.length).toBeGreaterThan(150);
    for (const k of HOOK_KINDS) expect(all.some((c) => c.hookKind === k)).toBe(true);
    expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
  });
  it('chaque script a les 6 parties dans l’ordre : accroche courte, suite annoncée, valeur, révélation, solution vérifiée, lien', () => {
    expect([...BEATS]).toEqual(['hook', 'curiosity', 'value', 'reveal', 'solution', 'cta']);
    for (const c of all) {
      const s = scriptFromConcept(c, opts);
      expect(checkComposition(s)).toEqual([]);
      const order = [...new Set(s.beats)];
      expect(order).toEqual([...BEATS]);
      const text = s.scenes.map((x) => x.narration).join(' ');
      // The machine's own frames (hook, part 2) never claim what nobody measured.
      const frames = s.scenes.filter((x) => x.beat === 'hook' || x.beat === 'curiosity').map((x) => x.narration).join(' ');
      expect(frames).not.toMatch(/presque personne|personne ne (te )?parle|la plupart|tout le monde|change tout|complètement|garanti|argent facile/i);
      if (/\b(Inès|Malik|Sarah|Paul|Léa)\b/.test(text)) expect(text).toMatch(/Exemple fictif/);
      // Part 5 names the need and the product, with verified facts; part 6 invites to check the link to discover it.
      const sol = s.scenes.find((x) => x.beat === 'solution')!;
      expect(sol.factIds.length).toBeGreaterThan(0);
      expect(sol.narration).toMatch(/^(Pour |Si tu as besoin )/);
      expect(sol.narration).toMatch(/Systeme\.io/);
      expect(s.scenes[s.scenes.length - 1].narration).toBe('Pour découvrir Systeme.io, consulte le lien dans ma bio.');
      // The reveal is new information: never an item said again, never two colons.
      const reveal = s.scenes.find((x) => x.beat === 'reveal')!.narration;
      expect((reveal.match(/ :/g) ?? []).length).toBe(1);
      for (const it of c.items) if (it.body) expect(reveal.toLowerCase()).not.toContain(it.body.toLowerCase().replace(/[.!?]$/, ''));
    }
    // Part 2 in the « Et pourtant… » style whenever the hook sets up a contrast.
    expect(all.filter((c) => /Et pourtant/.test(c.curiosity)).length).toBeGreaterThan(40);
    expect(scriptFromConcept(all[0], {...opts, linkHint: 'chaîne'}).scenes.at(-1)!.narration).toBe('Pour découvrir Systeme.io, consulte le lien sur ma chaîne.');
  });
  it('refuse une vidéo sans toutes ses parties, dans le désordre, ou sans invitation à consulter le lien', () => {
    const c = all[0];
    const s = scriptFromConcept(c, opts);
    expect(checkComposition({...s, beats: s.beats.filter((b) => b !== 'reveal')} as any)[0]).toMatch(/La révélation/);
    expect(checkComposition({...s, beats: [...s.beats].reverse()} as any).join(' ')).toMatch(/ordre/);
    expect(checkComposition({scenes: [{narration: 'x'}]} as any)[0]).toMatch(/ancien format/);
    const noLink = {...s, scenes: s.scenes.map((x) => (x.beat === 'cta' ? {...x, narration: 'Abonne-toi.'} : x))};
    expect(checkComposition(noLink as any).join(' ')).toMatch(/lien/);
  });
  it('les vidéos écrites en 7 temps se lisent dans les 6 parties', () => {
    const legacy = ['hook', 'curiosity', 'story', 'value', 'payoff', 'bridge', 'cta'];
    expect(legacy.map(beatOf)).toEqual(['hook', 'curiosity', 'value', 'value', 'reveal', 'solution', 'cta']);
    const scenes = legacy.map((b) => ({beat: b, narration: b === 'bridge' ? 'Côté outil : Systeme.io.' : b === 'cta' ? 'Le lien est dans ma bio.' : 'x', factIds: b === 'bridge' ? ['feature.funnels'] : []}));
    expect(checkComposition({scenes, beats: legacy} as any)).toEqual([]);
    expect(isLegacyComposition({beats: legacy})).toBe(true);
    const old = upgradeConcept({id: 'x', hookKind: 'probleme', hook: 'h', payoff: 'La solution : y.', bridge: {text: 'Côté outil : Systeme.io.', factIds: ['feature.funnels']}, demo: 'split'});
    expect(old.hookKind).toBe('situation');
    expect(old.reveal).toBe('La solution : y.');
    expect(old.solution.factIds).toEqual(['feature.funnels']);
  });
  it('une flèche se dit « déclencheur / action »', () => {
    expect(spokenBody('Inscription → e-mail de bienvenue avec le cadeau promis.')).toBe('Déclencheur : inscription. Action : e-mail de bienvenue avec le cadeau promis.');
  });
  it('une variante d’accroche ne change que l’accroche (et l’annonce de la révélation)', () => {
    const c = buildConcept({topic: 'tunnel-de-vente', angle: 'erreurs', hookKind: 'situation', seed: 'v'})!;
    const alt = alternativeHook(c, 'question', 'v')!;
    expect(alt.kind).toBe('question');
    expect(alt.hook).not.toBe(c.hook);
    expect(alt.reveal.replace(/^[^:]*:/, '')).toBe(c.reveal.replace(/^[^:]*:/, ''));
    // « Et pourtant… » follows a situation, not a question: part 2 adapts with the hook.
    if (/pourtant/i.test(c.curiosity)) expect(alt.curiosity).not.toMatch(/pourtant/i);
  });
});

describe('moteur cinéma', () => {
  // A « two ways of doing it » hook: the split-screen diagram is the first shot.
  const c = allConcepts('test', 45).find((x) => x.hookGraphic === 'split' && x.demo)!;
  const script = scriptFromConcept(c, opts);
  // A fake narration: every scene 3 to 6 seconds, words evenly spread.
  let t = 0;
  const words: VoiceTrack['words'] = [];
  const parts = script.scenes.map((s) => {
    const ws = s.narration.split(/\s+/);
    const start = t;
    ws.forEach((w) => {
      words.push({text: w, start: t, end: t + 0.3});
      t += 0.38;
    });
    const p = {start, end: t};
    t += 0.35;
    return p;
  });
  const voice = {provider: 'x', voice: 'x', file: '', seconds: t, words, parts, mismatch: 0, costEur: 0, assetId: '', warnings: []} as VoiceTrack;
  const spec = {format: 'cinema', script} as unknown as VideoSpec;
  it('plusieurs plans par partie, coupes sur les mots, jamais un plan de moins de 0,8 s', () => {
    const shots = planShots(spec, voice, 'normal', 'x');
    const {duration} = sceneTimes(voice, script.scenes.length);
    expect(shots.length).toBeGreaterThan(script.scenes.length);
    expect(shots[0].transition).toBe('cut');
    expect(shots[0].kind).toBe('graphic'); // split hook → animated diagram first
    // « La révélation » shows the topic's animated demonstration.
    expect(shots.some((s) => s.beat === 'reveal' && s.kind === 'graphic' && s.graphic === c.demo)).toBe(true);
    for (const s of shots) expect(s.end - s.start).toBeGreaterThan(0.79);
    expect(shots.some((s) => s.kind === 'product')).toBe(true);
    expect(new Set(shots.filter((s) => s.kind === 'footage').map((s) => s.camera)).size).toBeGreaterThan(2);
    const m = motionReport(shots, duration);
    expect(m.part_video + m.part_animation).toBeGreaterThan(60);
    expect(m.part_capture).toBeLessThanOrEqual(25);
  });
  it('le rythme dynamique coupe plus souvent', () => {
    expect(planShots(spec, voice, 'dynamique', 'x').length).toBeGreaterThan(planShots(spec, voice, 'calme', 'x').length);
  });
  it('mesure le mouvement : une vidéo d’images fixes ne passe pas', () => {
    const still = motionReport([{kind: 'product', start: 0, end: 30}], 30);
    expect(still.part_video + still.part_animation).toBe(0);
  });
  it('la ponctuation dite seule reste avec le mot précédent', () => {
    expect(attachPunctuation([{text: 'vu', start: 0, end: 0.2}, {text: ':', start: 0.2, end: 0.3}, {text: 'on', start: 0.4, end: 0.5}]).map((w) => w.text)).toEqual(['vu :', 'on']);
  });
  it('un plan doit porter tous les mots de la recherche (mots entiers)', () => {
    const clip = (id: string, tags: string[]): StockClip => ({provider: 'pixabay', id, pageUrl: '', author: '', authorUrl: '', tags, duration: 20, width: 1080, height: 1920, url: '', bytes: 0});
    const daisy = clip('1', ['daisy', 'red', 'flower', 'card']);
    const card = clip('2', ['credit', 'card', 'payment']);
    const pick = (cs: StockClip[]) => pickClip(cs, {minSeconds: 3, aspect: '9:16', noPeople: true, avoid: new Set(), rand: () => 0.5, query: 'credit card', minRelevance: 1});
    expect(pick([daisy])).toBeNull();
    expect(pick([daisy, card])?.id).toBe('2');
  });
});

describe('projets, classement, gagnantes, commerce', () => {
  it('un concept n’est jamais refait sur le même compte', () => {
    const {db, cfg} = tmpDb();
    const [p] = pickConcepts(db, 'tiktok-12eure21', {quantity: 1, duration: 45, seed: 'a'});
    const id = createCinemaProject(db, cfg, 'tiktok-12eure21', p.concept, {duration: 45});
    expect(usedConcepts(db, 'tiktok-12eure21').has(p.concept.id)).toBe(true);
    const next = pickConcepts(db, 'tiktok-12eure21', {quantity: 30, duration: 45, seed: 'a'});
    expect(next.some((x) => x.concept.id === p.concept.id)).toBe(false);
    const {spec} = loadSpec(db, id);
    expect(spec.format).toBe('cinema');
    expect(spec.script.beats).toContain('reveal');
    expect(db.get('SELECT caption FROM slideshows WHERE id = ?', id)?.caption).toMatch(/^Publicité/);
  });
  it('une accroche déjà publiée ou en attente sur le compte n’est jamais refaite, même sans l’état de la veille', () => {
    const {db} = tmpDb();
    const all = allConcepts('t', 45);
    const c = all.find((x) => x.hookKind === 'situation')!;
    savePosts(db, [{platform: 'tiktok', externalId: 'x1', author: '12eure21', isOwn: true, accountId: 'tiktok-12eure21', source: 'test', mediaType: 'video' as const, durationS: 30, text: `Publicité · Systeme.io\n\n${c.hook}\n\nLien en bio.`, views: 200, likes: 0, comments: 0, shares: 0, saves: 0, publishedAt: '2026-11-29T10:00:00Z'}]);
    expect(takenHooks(db, 'tiktok-12eure21')(c.hook)).toBe(true);
    db.setSetting('remote_texts', {'tiktok-12eure21': [`Publicité · Systeme.io ${all[1].hook} Lien en bio.`]});
    expect(takenHooks(db, 'tiktok-12eure21')(all[1].hook)).toBe(true);
    const picks = pickConcepts(db, 'tiktok-12eure21', {quantity: 60, duration: 45, seed: 'z'});
    expect(picks.some((p) => p.concept.hook === c.hook || p.concept.hook === all[1].hook)).toBe(false);
  });
  it('recompose une vidéo sur place (même identifiant), jamais une vidéo programmée', () => {
    const {db, cfg} = tmpDb();
    const a = buildConcept({topic: 'automatisation', angle: 'methode', hookKind: 'situation', seed: 'r'})!;
    const b = buildConcept({topic: 'automatisation', angle: 'methode', hookKind: 'question', seed: 'r'})!;
    const id = createCinemaProject(db, cfg, 'tiktok-12eure21', a, {duration: 45});
    expect(createCinemaProject(db, cfg, 'tiktok-12eure21', b, {duration: 45, existingId: id})).toBe(id);
    expect(loadSpec(db, id).spec.script.concept!.id).toBe(b.id);
    expect(db.get('SELECT hook, status FROM slideshows WHERE id = ?', id)).toMatchObject({hook: b.hook, status: 'draft'});
    db.run("UPDATE slideshows SET status = 'scheduled' WHERE id = ?", id);
    expect(() => createCinemaProject(db, cfg, 'tiktok-12eure21', a, {duration: 45, existingId: id})).toThrow(/programmée ou publiée/);
  });
  it('variantes A/B du moteur cinéma : une seule chose change', async () => {
    const {db, cfg} = tmpDb();
    const c = buildConcept({topic: 'tunnel-de-vente', angle: 'erreurs', hookKind: 'situation', seed: 'ab'})!;
    const id = createCinemaProject(db, cfg, 'tiktok-12eure21', c, {duration: 45});
    const base = loadSpec(db, id).spec;
    expect(CINEMA_DIMENSIONS).toEqual(['hook-direct', 'hook-question', 'hook-surprise', 'montage', 'narration']);
    const q = (await variantSpec(db, cfg, id, 'hook-question'))!;
    expect(q.spec.script.hook).not.toBe(base.script.hook);
    // The value is identical; the reveal keeps its answer (only its lead follows the hook); the solution and the
    // call to action do not move.
    expect(q.spec.script.scenes.slice(2, -3).map((s) => s.narration)).toEqual(base.script.scenes.slice(2, -3).map((s) => s.narration));
    expect(q.spec.script.scenes.slice(-2).map((s) => s.narration)).toEqual(base.script.scenes.slice(-2).map((s) => s.narration));
    const body = (x: VideoSpec) => x.script.scenes.find((s) => s.beat === 'reveal')!.narration.replace(/^[^:]*:/, '');
    expect(body(q.spec)).toBe(body(base));
    const m = (await variantSpec(db, cfg, id, 'montage'))!;
    expect((m.spec as any).pace).toBe('dynamique');
    expect(m.spec.script.scenes.map((s) => s.narration)).toEqual(base.script.scenes.map((s) => s.narration));
    const n = (await variantSpec(db, cfg, id, 'narration'))!;
    expect(n.spec.voice.id).not.toBe(base.voice.id);
  });
  it('classe les vidéos sans inventer : rétention absente chez les concurrents, données manquantes listées', () => {
    const {db} = tmpDb();
    savePosts(db, [
      {platform: 'tiktok', externalId: 'c1', author: 'alpha', source: 'test', mediaType: 'video', durationS: 30, text: 'Pourquoi ta liste ne grandit pas ?', views: 10000, likes: 900, comments: 120, shares: 300, saves: 400, publishedAt: '2026-11-01T10:00:00Z'},
      {platform: 'tiktok', externalId: 'c2', author: 'beta', source: 'test', mediaType: 'video', durationS: 31, text: 'Mon outil', views: 500, likes: 3, comments: 0, shares: 0, saves: 0, publishedAt: '2026-11-02T10:00:00Z'},
      {platform: 'tiktok', externalId: 'c3', author: 'gamma', source: 'test', mediaType: 'video', durationS: 29, text: 'Trois étapes', views: 1500, likes: 40, comments: 4, shares: 2, saves: 5, publishedAt: '2026-11-03T10:00:00Z'},
    ]);
    const cards = classifyAll(db, {now: new Date('2026-11-29T00:00:00Z')});
    const c1 = cards.find((c) => c.postId && c.views === 10000)!;
    expect(c1.scores.retention.value).toBeNull();
    expect(c1.scores.retention.detail).toMatch(/non public/);
    expect(c1.scores.engagement.basis).toBe('mesuré');
    expect(c1.missing.length).toBeGreaterThan(0);
    expect(c1.categories).toContain('C');
    expect(c1.categories).not.toContain('A'); // never « virale » without enough videos of the same account
  });
  it('gagnante jamais sur les vues seules ; données insuffisantes sous 100 vues', () => {
    const {db} = tmpDb();
    const now = new Date('2026-11-29T12:00:00Z');
    const posts = Array.from({length: 6}, (_, i) => ({platform: 'tiktok', externalId: `o${i}`, author: '12eure21', isOwn: true, accountId: 'tiktok-12eure21', source: 'test', mediaType: 'video' as const, durationS: 30, text: 'x', views: 300 + i * 10, likes: 5, comments: 0, shares: 0, saves: 0, avgWatchS: 3, completionRate: 0.01, publishedAt: '2026-11-20T10:00:00Z'}));
    // The most viewed one has nothing else: it must not be a winner.
    posts.push({...posts[0], externalId: 'big', views: 5000, likes: 5, avgWatchS: 1, completionRate: 0.001});
    posts.push({...posts[0], externalId: 'young', views: 40, publishedAt: '2026-11-29T10:00:00Z'});
    savePosts(db, posts);
    const d = detectWinners(db, now);
    const big = d.find((x) => x.signals.vues === 5000)!;
    expect(big.status).not.toBe('WINNER');
    expect(d.find((x) => x.signals.vues === 40)!.status).toBe('INSUFFICIENT_DATA');
  });
  it('classement commercial : « — » sans donnée, coûts et pub déduits', () => {
    const {db, cfg} = tmpDb();
    const c = buildConcept({topic: 'liste-email', angle: 'astuces', hookKind: 'question', seed: 'com'})!;
    const id = createCinemaProject(db, cfg, 'tiktok-12eure21', c, {duration: 45});
    db.run("UPDATE slideshows SET status = 'scheduled' WHERE id = ?", id);
    let line = commercialLedger(db, cfg).find((l) => l.video === id)!;
    expect(line.clics).toBeNull();
    expect(line.attribution).toBe('aucune donnée');
    const link = ensureVideoLink(db, cfg, id);
    expect(link.url).toMatch(/sub=v-/);
    recordEvent(db, {day: '2026-11-29', subId: link.sub_id, kind: 'click', quantity: 12, source: 'test', externalId: 'k1'});
    recordEvent(db, {day: '2026-11-29', subId: link.sub_id, kind: 'sale', quantity: 1, source: 'test', externalId: 's1'});
    recordEvent(db, {day: '2026-11-29', subId: link.sub_id, kind: 'commission', amount: 10.2, currency: 'EUR', status: 'confirmed', source: 'test', externalId: 'm1'});
    recordAdSpend(db, {day: '2026-11-29', amountEur: 4, slideshowId: id, source: 'test'});
    line = commercialLedger(db, cfg).find((l) => l.video === id)!;
    expect(line.clics).toBe(12);
    expect(line.marge_nette).toBe(6.2);
    expect(line.cout_par_conversion).toBe(4);
    expect(commercialRanking([line])[0].position).toBe(1);
    expect(rankings([line]).commissions.classement[0].valeur).toBe(10.2);
  });
  it('autopilote : plafond de générations et alertes', () => {
    const {db} = tmpDb();
    setAutopilot(db, {maxGenerationsPerDay: 2, maxGenerationsPerMonth: 100});
    expect(generationRoom(db)).toBe(2);
    const a = raiseAlert(db, {level: 'erreur', source: 'test', message: 'panne'});
    expect(raiseAlert(db, {level: 'erreur', source: 'test', message: 'panne'})).toBe(a); // not repeated while open
    expect(openAlerts(db).length).toBe(1);
    expect(ackAlerts(db, 'all')).toBe(1);
    expect(openAlerts(db).length).toBe(0);
  });
});

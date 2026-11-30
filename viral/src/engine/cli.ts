import type {Db} from '../core/db.js';
import type {AppConfig} from '../core/config.js';
import {parseJson} from '../core/util.js';

/**
 * Commands of the Viral Video Intelligence Engine (npm run viral -- <commande>).
 */
export const ENGINE_HELP = `
  Moteur viral  composition (les 6 temps obligatoires) · concepts [--account id] [--quantity 20] [--duration 45] (aperçu, rien n'est créé)
                concepts:stats (concepts honnêtes disponibles par sujet et par type d'accroche)
                video:concept --account <id> [--topic t] [--angle a] [--hook question|surprise|affirmation|situation]
                       [--duration 30|45|60] [--pace calme|normal|dynamique] [--voice estelle] [--produce]
                storyboard <vidéo> (concept, script en 6 temps, plans, prompts visuels, son)
                engines (moteurs vidéo et voix : opérationnels ou non, avec la raison)
  Analyse       engine:classify (catégories A–G, 8 scores, comparaisons) · engine:card <post|vidéo> · engine:categories
  Gagnantes     winners:detect · winners:library [--account id] · winners:replicate <vidéo> [--quantity 3]
  Commerce      commerce:ledger · commerce:rankings · ads:spend --amount 5 --day AAAA-MM-JJ --source "…" [--video id] [--account id] [--campaign id]
  Alertes       alerts [--all] · alerts:ack <id|all>`;

type Out = (x: unknown) => void;

export async function engineCommand(cmd: string, pos: string[], flags: Record<string, string | boolean>, db: Db, cfg: AppConfig, out: Out): Promise<boolean> {
  switch (cmd) {
    case 'composition': {
      const {compositionGuide, HOOK_LABEL} = await import('../video/narrative.js');
      out({composition: compositionGuide(), types_d_accroche: Object.values(HOOK_LABEL), regle: 'Chaque nouvelle vidéo suit ces 6 parties dans cet ordre ; le contrôle qualité refuse une vidéo à qui il en manque une, dont la solution ne s’appuie sur aucun fait vérifié ou dont l’appel à l’action n’invite pas à consulter le lien.'});
      return true;
    }
    case 'concepts': {
      const {pickConcepts} = await import('../video/concepts.js');
      const account = (flags.account as string) ?? 'tiktok-12eure21';
      const picks = pickConcepts(db, account, {quantity: Number(flags.quantity ?? 20), duration: Number(flags.duration ?? 45) as any, seed: (flags.seed as string) ?? `apercu:${account}`});
      out(picks.map((p, i) => ({n: i + 1, titre: p.concept.internalTitle, accroche: p.concept.hook, type: p.concept.hookKind, angle: p.concept.angle, raison: p.reason})));
      return true;
    }
    case 'concepts:stats': {
      const {allConcepts} = await import('../video/narrative.js');
      const all = allConcepts('stats', Number(flags.duration ?? 45) as any);
      const count = (k: (c: any) => string) => all.reduce((m: Record<string, number>, c) => ((m[k(c)] = (m[k(c)] ?? 0) + 1), m), {});
      out({concepts: all.length, par_type_accroche: count((c) => c.hookKind), par_angle: count((c) => c.angle), par_sujet: count((c) => c.topic)});
      return true;
    }
    case 'video:concept': {
      const account = flags.account as string;
      if (!account) throw new Error('--account obligatoire');
      const {conceptFor, pickConcepts, createCinemaProject} = await import('../video/concepts.js');
      const duration = Number(flags.duration ?? 45) as any;
      const concept = flags.topic ? conceptFor(flags.topic as string, flags.angle as any, flags.hook as any, duration, (flags.seed as string) ?? `manuel:${Date.now()}`) : pickConcepts(db, account, {quantity: 1, duration, hookKinds: flags.hook ? [flags.hook as any] : undefined})[0]?.concept;
      if (!concept) throw new Error('aucun concept inédit disponible');
      const id = createCinemaProject(db, cfg, account, concept, {duration, pace: flags.pace as any, voice: flags.voice as string | undefined});
      const result: Record<string, unknown> = {video: id, concept: concept.internalTitle, accroche: concept.hook};
      if (flags.produce) {
        const {stepVoice, stepVisuals, stepMusic, stepRender} = await import('../video/produce.js');
        const {runVideoQc} = await import('../video/qc.js');
        result.voix = await stepVoice(db, id);
        result.visuels = await stepVisuals(db, cfg, id);
        result.musique = stepMusic(db, id);
        const r = await stepRender(db, cfg, id, {onProgress: (d, t) => d % 300 === 0 && console.error(`  rendu ${d}/${t}`)});
        result.rendu = {fichier: r.file, duree: r.duration, images: r.frames, lufs: r.lufs};
        const q = runVideoQc(db, cfg, id);
        result.controle = {ok: q.ok, score: q.score, erreurs: q.errors, remarques: q.warnings};
      }
      out(result);
      return true;
    }
    case 'storyboard': {
      const {partName} = await import('../video/narrative.js');
      const row = db.get('SELECT video_json FROM slideshows WHERE id = ?', pos[0]);
      if (!row) throw new Error(`Vidéo inconnue : ${pos[0]}`);
      const spec = parseJson<any>(row.video_json, null);
      const c = spec?.script?.concept;
      out({
        titre_interne: c?.internalTitle ?? spec?.script?.title,
        concept: c ? {angle: c.angle, accroche: `${c.hookKind} — ${c.hook}`, promesse: c.promise, mecanismes: c.mechanisms, inspire_de: c.inspiredBy ?? null} : null,
        script: (spec?.script?.scenes ?? []).map((s: any, i: number) => ({scene: i + 1, partie: s.beat ? partName(s.beat, s.part) : s.role, narration: s.narration, a_l_ecran: s.text})),
        storyboard: spec?.script?.storyboard ?? null,
        plans: (spec?.production?.shots ?? []).map((s: any) => ({scene: s.scene + 1, partie: partName(s.beat), debut: s.start, fin: s.end, type: s.kind, animation: s.graphic ?? null, recherche: s.query ?? null, prompt_visuel: s.prompt ?? null, camera: s.camera, transition: s.transition, repli: s.fallback ?? null})),
        voix: spec?.voice,
        musique: spec?.music,
        rythme: spec?.pace ?? null,
        ambiance: spec?.template,
      });
      return true;
    }
    case 'engines': {
      const {engineStatus} = await import('./engines.js');
      out(await engineStatus(db, {live: !!flags.live}));
      return true;
    }
    case 'engine:classify': {
      const {classifyAll, categorySummary} = await import('../intel/classify.js');
      const cards = classifyAll(db);
      out({videos_analysees: cards.length, nos_videos: cards.filter((c) => c.own).length, concurrents: cards.filter((c) => !c.own).length, categories: categorySummary(cards)});
      return true;
    }
    case 'engine:categories': {
      const rows = db.all('SELECT categories_json FROM video_analysis');
      const {CATEGORIES} = await import('../intel/classify.js');
      const n: Record<string, number> = {};
      for (const r of rows) for (const c of parseJson<string[]>(r.categories_json, [])) n[c] = (n[c] ?? 0) + 1;
      out(Object.entries(CATEGORIES).map(([k, v]) => ({categorie: `${k} · ${v}`, videos: n[k] ?? 0})));
      return true;
    }
    case 'engine:card': {
      const r = db.get('SELECT card_json FROM video_analysis WHERE post_id = ? OR slideshow_id = ? ORDER BY analyzed_at DESC LIMIT 1', pos[0], pos[0]);
      if (!r) throw new Error(`Aucune fiche pour ${pos[0]} (lance engine:classify)`);
      out(parseJson(r.card_json, null));
      return true;
    }
    case 'winners:detect': {
      const {detectWinners, WINNER_LABEL} = await import('../experiments/winners.js');
      const d = detectWinners(db);
      const n: Record<string, number> = {};
      for (const x of d) n[x.status] = (n[x.status] ?? 0) + 1;
      out({videos: d.length, par_statut: Object.fromEntries(Object.entries(n).map(([k, v]) => [`${k} (${WINNER_LABEL[k as keyof typeof WINNER_LABEL]})`, v])), detail: d.map((x) => ({video: x.video, compte: x.account, statut: x.status, performance: x.performance, raison: x.reason}))});
      return true;
    }
    case 'winners:library': {
      const {winnerLibrary} = await import('../experiments/winners.js');
      out(winnerLibrary(db, flags.account as string | undefined));
      return true;
    }
    case 'winners:replicate': {
      const {replicateWinner} = await import('../experiments/winners.js');
      out(await replicateWinner(db, cfg, pos[0], Number(flags.quantity ?? 3)));
      return true;
    }
    case 'commerce:ledger': {
      const {commercialSummary} = await import('../affiliate/rankings.js');
      const s = commercialSummary(db, cfg);
      out({...s, _ledger: undefined, lignes: s._ledger});
      return true;
    }
    case 'commerce:rankings': {
      const {commercialLedger, rankings, commercialRanking} = await import('../affiliate/rankings.js');
      const ledger = commercialLedger(db, cfg);
      out({classements: rankings(ledger, Number(flags.limit ?? 10)), classement_commercial: commercialRanking(ledger).slice(0, Number(flags.limit ?? 10))});
      return true;
    }
    case 'ads:spend': {
      const {recordAdSpend} = await import('../affiliate/rankings.js');
      out({id: recordAdSpend(db, {day: flags.day as string, amountEur: Number(flags.amount), slideshowId: flags.video as string | undefined, accountId: flags.account as string | undefined, campaignId: flags.campaign as string | undefined, platform: flags.platform as string | undefined, source: flags.source as string, note: flags.note as string | undefined})});
      return true;
    }
    case 'alerts': {
      const {openAlerts, allAlerts} = await import('../core/alerts.js');
      out(flags.all ? allAlerts(db) : openAlerts(db));
      return true;
    }
    case 'alerts:ack': {
      const {ackAlerts} = await import('../core/alerts.js');
      out({acquittees: ackAlerts(db, pos[0] === 'all' ? 'all' : Number(pos[0]))});
      return true;
    }
    default:
      return false;
  }
}

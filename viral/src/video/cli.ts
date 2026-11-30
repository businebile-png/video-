import type {Db} from '../core/db.js';
import type {AppConfig} from '../core/config.js';
import {getAccount, type Account} from '../core/accounts.js';
import {nextSlot} from '../publish/scheduler.js';
import {parseJson} from '../core/util.js';
import {loadMedia, providerCosts} from './media.js';
import {voiceStatus} from './voice.js';
import {aiVideoProviders} from './aigen.js';
import {searchStock} from './stock.js';
import {formatList} from './script.js';
import {batchStatus, cancelBatch, createBatch, retryFailed, runBatch, type BatchRequest} from './factory.js';
import {createProject, stepMusic, stepRender, stepVisuals, stepVoice} from './produce.js';
import {runVideoQc} from './qc.js';
import {adaptProject} from './platforms.js';
import {exportVideo} from './export.js';
import type {Aspect, DurationTarget, VideoFormatId} from './types.js';
import type {Slide, SlideshowDraft} from '../generate/types.js';
import {topicLabel} from '../generate/library.js';

export const VIDEO_HELP = `
  Vidéos        video:formats · video:providers (essais réels des voix, banques d'images, moteurs IA)
                video:new --account <id> [--format educatif] [--duration 15|30|45|60|90] [--aspect 9:16|1:1|16:9]
                          [--voice auto|claire|siwis|hugo] [--visuals auto|motion|stock|images|ai] [--topic x] [--engine auto|composer]
                factory:run --account <id> --quantity 100 [--formats a,b] [--durations 30,45] [--budget 5] [--draft]
                factory:status [lot] · factory:resume <lot> · factory:retry <lot> · factory:cancel <lot>
                video:from <id> --format <f> --duration 30 (un carrousel devient une vidéo) · video:produce <id…>
                video:convert [<id…>] --account <compte> [--voice claire] [--schedule] (carrousels validés → vidéos → calendrier)
                video:render <id> [--aspect 1:1|16:9] [--draft] · video:qc <id> [--aspect] · video:caption <id> · video:adapt <id> --to <compte>
                video:export <id> (paquet de publication manuelle) · video:costs
                intel:videos <réponses.json…> (analyse des vidéos concurrentes) · intel:video-report
  Audio         audio:voices · audio:previews [--voices claire,hugo] (aperçus d'écoute : voix, musiques, effets)
                audio:preview --voice <id> [--text "…"] [--speed 1.1] [--pitch -2] [--language en-US]
                audio:set <compte> [--voice hugo] [--music-category auto|cinematic|…] [--music-volume 0.3] [--sfx true]
                       [--captions tiktok|mot|phrase|documentaire|minimal|cinematique] [--caption-color #FFF] [--auto true]
                music:list · music:add <fichier> --id x --title t --artist a --license "CC0" --proof <url> [--platforms tiktok,instagram]
                       [--moods cinematic,chill] [--attribution "…"]`;

type Out = (x: unknown) => void;

export async function videoCommand(cmd: string, pos: string[], flags: Record<string, string | boolean>, db: Db, cfg: AppConfig, out: Out): Promise<boolean> {
  const list = (v: unknown) => (typeof v === 'string' ? v.split(',').map((x) => x.trim()).filter(Boolean) : undefined);
  const log = (l: string) => console.error(l);
  // A redone video keeps the look chosen when it was made or adapted (an adapted copy must not take its source's).
  const keepLook = (id: string, template?: string | null) => {
    if (!template) return;
    const row = db.get('SELECT video_json FROM slideshows WHERE id = ?', id);
    const spec = parseJson<any>(row?.video_json, null);
    if (!spec) return;
    spec.template = template;
    db.run('UPDATE slideshows SET video_json = ?, template = ?, updated_at = ? WHERE id = ?', JSON.stringify(spec), template, new Date().toISOString(), id);
  };
  const produce = async (id: string, from: 'voix' | 'visuels' | 'montage' = 'voix') => {
    const steps: Record<string, unknown> = {};
    if (from === 'voix') steps.voix = await stepVoice(db, id);
    if (from !== 'montage') steps.visuels = await stepVisuals(db, cfg, id);
    if (from === 'voix') steps.musique = stepMusic(db, id);
    const r = await stepRender(db, cfg, id, {fps: flags.fps ? Number(flags.fps) : undefined, workers: flags.workers ? Number(flags.workers) : undefined, draft: !!flags.draft, onProgress: (d, t) => d % 150 === 0 && log(`  rendu ${d}/${t}`)});
    steps.montage = {fichier: r.file, duree: r.duration, images: r.frames, secondes: Math.round(r.ms / 1000), lufs: r.lufs};
    const q = runVideoQc(db, cfg, id);
    steps.controle = {ok: q.ok, score: q.score, erreurs: q.errors, remarques: q.warnings, mesures: q.measures};
    return steps;
  };
  switch (cmd) {
    case 'video:formats':
      out(formatList());
      return true;
    case 'video:providers': {
      const voices = [];
      for (const v of loadMedia().voices) {
        const st = await voiceStatus(v, true);
        voices.push({voix: v.label, moteur: v.engine, langue: v.language, genre: v.gender, licence: v.license, disponible: st.ok, raison: st.reason ?? null, detail: st.detail ?? null});
      }
      let stock: unknown;
      try {
        const r = await searchStock(db, 'laptop desk', {perPage: 3, ref: 'video:providers'});
        stock = {ok: true, resultats: r.length};
      } catch (e) {
        stock = {ok: false, erreur: (e as Error).message};
      }
      out({voix: voices, banques: {essai: stock, sources: loadMedia().stock.map((s) => ({id: s.id, cle: s.keyEnv ? !!process.env[s.keyEnv] : null, desactivee: s.disabled ?? null, licence: s.license}))}, videoIA: aiVideoProviders().map((p) => ({id: p.id, moteur: p.label, cle: p.configured, deja_teste: p.tested, prix_eur_s: p.eurPerSecond})), musique: loadMedia().music});
      return true;
    }
    case 'video:new':
    case 'factory:run': {
      const accountId = (flags.account as string) ?? pos[0];
      if (!accountId) throw new Error('--account requis');
      const req: BatchRequest = {
        accountId,
        quantity: cmd === 'video:new' ? Number(flags.quantity ?? 1) : Number(flags.quantity ?? 10),
        formats: (list(flags.formats) ?? list(flags.format)) as VideoFormatId[] | undefined,
        durations: (list(flags.durations) ?? list(flags.duration))?.map(Number) as DurationTarget[] | undefined,
        aspect: flags.aspect as Aspect | undefined,
        voice: flags.voice as string | undefined,
        visuals: flags.visuals as any,
        music: flags.music as any,
        engine: (flags.engine as any) ?? 'auto',
        budgetEur: flags.budget ? Number(flags.budget) : 0,
        topic: flags.topic as string | undefined,
        draft: !!flags.draft,
      };
      const b = createBatch(db, req);
      log(`Lot ${b.batchId} : ${b.plan.map((p) => `${p.format} ${p.duration} s`).join(', ')}`);
      const r = await runBatch(db, cfg, b.batchId, {fps: flags.fps ? Number(flags.fps) : undefined, workers: flags.workers ? Number(flags.workers) : undefined, log});
      const s = batchStatus(db, b.batchId)[0];
      out({lot: b.batchId, ...r, videos: s.jobs.map((j: any) => ({position: j.position + 1, video: j.slideshow_id, statut: j.status, erreur: j.error, journal: j.log}))});
      return true;
    }
    case 'factory:status':
      out(batchStatus(db, pos[0]).map((b: any) => ({lot: b.id, compte: b.account_id, statut: b.status, faites: b.done, echouees: b.failed, quantite: b.quantity, depense_eur: b.spent_eur, budget_eur: b.budget_eur, videos: b.jobs.map((j: any) => ({n: j.position + 1, video: j.slideshow_id, statut: j.status, etape: j.step, progression: Math.round(j.progress * 100), erreur: j.error}))})));
      return true;
    case 'factory:resume':
      out(await runBatch(db, cfg, pos[0], {log}));
      return true;
    case 'factory:retry':
      out({relancees: retryFailed(db, pos[0]), ...(await runBatch(db, cfg, pos[0], {log}))});
      return true;
    case 'factory:cancel':
      cancelBatch(db, pos[0]);
      out({annule: pos[0]});
      return true;
    case 'video:convert': {
      // Approved carousels become videos for one account (format chosen from the structure), then go to the calendar.
      const {getAccount, videoSettings} = await import('../core/accounts.js');
      const {schedule} = await import('../publish/scheduler.js');
      const {runDue} = await import('../publish/runner.js');
      const target = getAccount(db, String(flags.account ?? 'tiktok-12eure21'));
      const ids = pos.length ? pos : db.all("SELECT id FROM slideshows WHERE status = 'approved' OR (kind = 'video' AND status = 'draft') ORDER BY kind DESC, created_at").map((r) => r.id as string);
      const FORMAT: Record<string, VideoFormatId> = {histoire: 'storytelling', erreurs: 'business', etapes: 'educatif', liste: 'educatif', faits: 'faits', 'mythe-realite': 'business', 'avant-apres': 'motivation', definition: 'documentaire'};
      const results: unknown[] = [];
      const {isStopped} = await import('../core/control.js');
      for (const id of ids) {
        if (isStopped(db)) {
          log('STOP GLOBAL : conversion arrêtée');
          break;
        }
        const t0 = Date.now();
        try {
          const row = db.get('SELECT * FROM slideshows WHERE id = ?', id);
          if (!row) throw new Error('contenu inconnu');
          if (row.kind !== 'video') {
            const slides = parseJson<Slide[]>(row.slides_json, []);
            const items = slides.filter((x) => x.kind === 'item').length;
            const format: VideoFormatId = row.structure === 'liste' && items === 5 ? 'top5' : FORMAT[row.structure] ?? 'educatif';
            const duration = (format === 'documentaire' || format === 'storytelling' ? 45 : 30) as DurationTarget;
            const draft: SlideshowDraft = {accountId: target.id, platform: target.platform, topic: row.topic, topicLabel: topicLabel(cfg, row.topic), structure: row.structure, hookType: row.hook_type, hook: row.hook, title: row.title, template: row.template, format: '9:16', tone: row.tone ?? 'direct', style: row.style ?? row.template, language: row.language ?? 'fr', slides, caption: row.caption ?? '', hashtags: parseJson<string[]>(row.hashtags_json, []), cta: row.cta ?? '', factIds: parseJson<string[]>(row.fact_ids_json, []), engine: row.engine ?? 'composer'};
            db.run('UPDATE slideshows SET account_id = ?, platform = ? WHERE id = ?', target.id, target.platform, id);
            createProject(db, cfg, draft, {format, duration, voice: (flags.voice as string) ?? videoSettings(target).voice.id, visuals: format === 'faits' ? 'motion' : 'stock'}, id);
            const steps = await produce(id);
            if (!(steps.controle as any).ok) throw new Error(`contrôle qualité : ${(steps.controle as any).erreurs.map((e: any) => e.message).join(' ; ')}`);
          } else if (!['approved', 'scheduled', 'published'].includes(row.status)) {
            // A video project left unfinished (stopped run): finish its production.
            const steps = await produce(id);
            if (!(steps.controle as any).ok) throw new Error(`contrôle qualité : ${(steps.controle as any).erreurs.map((e: any) => e.message).join(' ; ')}`);
          }
          let planned: unknown = null;
          if (flags.schedule) {
            await syncRemote(db).catch(() => null);
            const sch = schedule(db, cfg, id);
            const rep = await runDue(db, cfg, {only: sch.id, leadMinutes: Number(flags['lead-hours'] ?? 400) * 60});
            const row2 = db.get('SELECT status, provider_post_id, last_error FROM schedule WHERE id = ?', sch.id);
            planned = {creneau: sch.at, statut: row2?.status, zernio: row2?.provider_post_id ?? null, erreur: row2?.last_error ?? null, rapport: {confies: rep.queued, publies: rep.published, manuels: rep.manual, ignores: rep.skipped}};
          }
          results.push({video: id, ok: true, minutes: Math.round((Date.now() - t0) / 6000) / 10, programmation: planned});
          log(`✓ ${id} ${JSON.stringify(planned)}`);
        } catch (e) {
          results.push({video: id, ok: false, erreur: (e as Error).message});
          log(`✗ ${id} : ${(e as Error).message}`);
        }
      }
      out(results);
      return true;
    }
    case 'video:from': {
      const id = pos[0];
      const row = db.get('SELECT * FROM slideshows WHERE id = ?', id);
      if (!row) throw new Error(`Contenu inconnu : ${id}`);
      const draft: SlideshowDraft = {
        accountId: row.account_id,
        platform: row.platform,
        topic: row.topic,
        topicLabel: topicLabel(cfg, row.topic),
        structure: row.structure,
        hookType: row.hook_type,
        hook: row.hook,
        title: row.title,
        template: row.template,
        format: '9:16',
        tone: row.tone ?? 'direct',
        style: row.style ?? row.template,
        language: row.language ?? 'fr',
        slides: parseJson<Slide[]>(row.slides_json, []),
        caption: row.caption ?? '',
        hashtags: parseJson<string[]>(row.hashtags_json, []),
        cta: row.cta ?? '',
        factIds: parseJson<string[]>(row.fact_ids_json, []),
        engine: row.engine ?? 'composer',
      };
      db.run("DELETE FROM schedule WHERE slideshow_id = ? AND status = 'cancelled'", id);
      createProject(db, cfg, draft, {format: (flags.format as VideoFormatId) ?? 'educatif', duration: Number(flags.duration ?? 30) as DurationTarget, aspect: flags.aspect as Aspect | undefined, voice: flags.voice as string | undefined, visuals: flags.visuals as any}, id);
      out({video: id, ...(flags['no-produce'] ? {} : await produce(id))});
      return true;
    }
    case 'video:produce': {
      const res: Record<string, unknown> = {};
      for (const id of pos) res[id] = await produce(id);
      out(res);
      return true;
    }
    case 'video:render': {
      const r = await stepRender(db, cfg, pos[0], {aspect: flags.aspect as Aspect | undefined, draft: !!flags.draft, fps: flags.fps ? Number(flags.fps) : undefined});
      const q = runVideoQc(db, cfg, pos[0], (flags.aspect as string) ?? undefined);
      out({...r, controle: {ok: q.ok, score: q.score, erreurs: q.errors, remarques: q.warnings}});
      return true;
    }
    case 'video:caption': {
      // Rebuilds the description of a video for its network, with the credits its media require.
      const {loadSpec} = await import('./produce.js');
      const {profileFor, videoCaption, withCredits, rightsCheck} = await import('./platforms.js');
      const res: Record<string, string> = {};
      for (const id of pos) {
        const {spec, account} = loadSpec(db, id);
        const profile = profileFor(cfg, account);
        const caption = withCredits(videoCaption(cfg, account, spec.script, profile), rightsCheck(db, id).credits, profile.captionMax);
        db.run('UPDATE slideshows SET caption = ?, updated_at = ? WHERE id = ?', caption, new Date().toISOString(), id);
        res[id] = caption;
      }
      out(res);
      return true;
    }
    case 'video:qc':
      out(runVideoQc(db, cfg, pos[0], flags.aspect as string | undefined));
      return true;
    case 'video:adapt': {
      const target = flags.to as string;
      getAccount(db, target);
      const a = adaptProject(db, cfg, pos[0], target);
      const steps: Record<string, unknown> = {};
      if (a.revoice) steps.voix = await stepVoice(db, a.id);
      steps.musique = stepMusic(db, a.id);
      const r = await stepRender(db, cfg, a.id, {});
      const q = runVideoQc(db, cfg, a.id);
      out({copie: a.id, revoix: a.revoice, ...steps, fichier: r.file, controle: {ok: q.ok, score: q.score, erreurs: q.errors}});
      return true;
    }
    case 'video:voice-pack': {
      // Voices made by hand on TTSMaker: prepares the final script of each video (--prepare rebuilds it with the
      // latest fixes and the account's look), lists the pieces to generate and writes the page to follow.
      const {addToPack, pending, packHtml} = await import('./manual-voice.js');
      const {getAccount, videoSettings} = await import('../core/accounts.js');
      const ids = pos.length ? pos : pending(db).map((p) => p.id);
      for (const id of flags.prepare ? ids : []) {
        const row = db.get('SELECT * FROM slideshows WHERE id = ?', id);
        if (!row || row.kind !== 'video') throw new Error(`vidéo inconnue : ${id}`);
        const slides = parseJson<Slide[]>(row.slides_json, []);
        const old = parseJson<any>(row.video_json, {});
        const account = getAccount(db, row.account_id);
        const draft: SlideshowDraft = {accountId: account.id, platform: account.platform, topic: row.topic, topicLabel: topicLabel(cfg, row.topic), structure: row.structure, hookType: row.hook_type, hook: row.hook, title: row.title, template: row.template, format: '9:16', tone: row.tone ?? 'direct', style: row.style ?? row.template, language: row.language ?? 'fr', slides, caption: row.caption ?? '', hashtags: parseJson<string[]>(row.hashtags_json, []), cta: row.cta ?? '', factIds: parseJson<string[]>(row.fact_ids_json, []), engine: row.engine ?? 'composer'};
        const wasStatus = row.status;
        createProject(db, cfg, draft, {format: old.format ?? 'educatif', duration: old.duration ?? 30, voice: videoSettings(account).voice.id, visuals: old.visuals ?? 'stock', seed: `${id}:voix-main`}, id);
        keepLook(id, old.template ?? row.template);
        // A video already scheduled stays scheduled (its current version goes out if the new voice is late).
        db.run('UPDATE slideshows SET status = ?, updated_at = ? WHERE id = ?', ['scheduled', 'published'].includes(wasStatus) ? wasStatus : 'awaiting_voice', new Date().toISOString(), id);
      }
      const list = addToPack(db, ids);
      const fs = await import('node:fs');
      const pathm = await import('node:path');
      const {PATHS} = await import('../core/paths.js');
      const outFile = (flags.out as string) ?? pathm.join(PATHS.var, 'exports', 'voix-a-generer.html');
      fs.mkdirSync(pathm.dirname(outFile), {recursive: true});
      fs.writeFileSync(outFile, packHtml(pending(db), String(flags.voice ?? 'la même voix de femme française à chaque fois')));
      out({page: outFile, videos: list.length, morceaux: list.reduce((a, p) => a + p.pieces.length, 0), caracteres: list.reduce((a, p) => a + p.pieces.reduce((b, x) => b + x.text.length, 0), 0)});
      return true;
    }
    case 'video:voice-import': {
      // MP3 files from TTSMaker, in any order: each one is recognised by listening to it, kept, and every video
      // that has all its pieces is produced, checked and scheduled (or replaces its scheduled version).
      const {matchTranscript, receive, dropFromPack} = await import('./manual-voice.js');
      const {runPython} = await import('./voice.js');
      const pathm = await import('node:path');
      const {PATHS} = await import('../core/paths.js');
      const {loadSpec, saveSpec} = await import('./produce.js');
      const {schedule} = await import('../publish/scheduler.js');
      const {runDue} = await import('../publish/runner.js');
      const done: Record<string, string> = {};
      const report: unknown[] = [];
      for (const f of pos) {
        const stt: any = await runPython(pathm.join(PATHS.root, '.venv-voice', 'bin', 'python'), 'voice_local.py', 'stt', {model: pathm.join(PATHS.root, 'models', 'whisper', 'small'), audio: pathm.resolve(f), language: 'fr'}, pathm.join(PATHS.var, 'voices', 'tmp'), 10 * 60_000);
        const m = matchTranscript(db, stt.text ?? '');
        if (!m) {
          report.push({fichier: pathm.basename(f), reconnu: false, entendu: String(stt.text ?? '').slice(0, 120)});
          continue;
        }
        const r = receive(db, m.id, m.n, f);
        report.push({fichier: pathm.basename(f), video: m.id, morceau: m.n, ressemblance: m.score, manquants: r.missing});
        if (r.complete && r.joined) done[m.id] = r.joined;
      }
      const made: unknown[] = [];
      for (const [id, joined] of Object.entries(done)) {
        try {
          const {spec} = loadSpec(db, id);
          (spec.production as any).importedVoice = {file: joined, at: new Date().toISOString()};
          delete (spec.production as any).steps?.voice;
          saveSpec(db, id, spec);
          const steps = await produce(id);
          if (!(steps.controle as any).ok) throw new Error(`contrôle qualité : ${(steps.controle as any).erreurs.map((e: any) => e.message).join(' ; ')}`);
          const sched = db.get("SELECT * FROM schedule WHERE slideshow_id = ? AND status IN ('planned', 'queued_remote', 'deferred') ORDER BY scheduled_for LIMIT 1", id);
          let planned: unknown;
          if (flags['no-replace']) {
            planned = {note: 'vidéo refaite, publication inchangée (--no-replace)'};
          } else if (sched) {
            const pid = String(sched.provider_post_id ?? '');
            if (sched.status === 'queued_remote' && sched.provider === 'zernio' && pid && !pid.startsWith('metricool:')) {
              const del = await fetch(`https://zernio.com/api/v1/posts/${pid}`, {method: 'DELETE', headers: {Authorization: `Bearer ${process.env.ZERNIO_API_KEY ?? 'proxy'}`}, signal: AbortSignal.timeout(30_000)});
              if (!del.ok) throw new Error(`Zernio refuse de retirer l’ancienne version (HTTP ${del.status})`);
            }
            if (pid.startsWith('metricool:')) planned = {creneau: sched.scheduled_for, note: `ancienne version chez Metricool (${pid}) : à remplacer avec le connecteur`};
            else {
              db.run("UPDATE schedule SET status = 'planned', provider_post_id = NULL, permalink = NULL, attempts = 0, last_error = NULL, updated_at = ? WHERE id = ?", new Date().toISOString(), sched.id);
              db.run("UPDATE slideshows SET status = 'scheduled', updated_at = ? WHERE id = ?", new Date().toISOString(), id);
              if (sched.provider === 'zernio') await runDue(db, cfg, {only: sched.id, leadMinutes: 400 * 60});
              const r2 = db.get('SELECT status, provider_post_id, scheduled_for FROM schedule WHERE id = ?', sched.id);
              planned = {creneau: r2?.scheduled_for, statut: r2?.status, distant: r2?.provider_post_id ?? null};
            }
          } else {
            await syncRemote(db).catch(() => null);
            const sch = schedule(db, cfg, id);
            await runDue(db, cfg, {only: sch.id, leadMinutes: 400 * 60});
            const r2 = db.get('SELECT status, provider_post_id FROM schedule WHERE id = ?', sch.id);
            planned = {creneau: sch.at, statut: r2?.status, distant: r2?.provider_post_id ?? null};
          }
          if (!flags['no-replace']) dropFromPack(db, id);
          made.push({video: id, ok: true, controle: (steps.controle as any).score, programmation: planned});
          log(`✓ voix TTSMaker ${id} ${JSON.stringify(planned)}`);
        } catch (e) {
          made.push({video: id, ok: false, erreur: (e as Error).message});
          log(`✗ ${id} : ${(e as Error).message}`);
        }
      }
      out({fichiers: report, videos: made});
      return true;
    }
    case 'video:redo': {
      // Redo finished videos with the account's current voice and look (and the latest script fixes). A video already
      // handed to Zernio and not out yet is replaced at the same time: the old post is cancelled, the new one created.
      const {runDue} = await import('../publish/runner.js');
      const {getAccount, videoSettings} = await import('../core/accounts.js');
      const {isStopped} = await import('../core/control.js');
      const results: unknown[] = [];
      for (const id of pos) {
        if (isStopped(db)) break;
        // While the old version is still scheduled remotely, a failed redo leaves it in place (and says so).
        let oldStillOut = false;
        try {
          const row = db.get('SELECT * FROM slideshows WHERE id = ?', id);
          if (!row || row.kind !== 'video') throw new Error('vidéo inconnue');
          // --keep-voice: same script and voice, pictures chosen again. --render-only: everything kept, edited again.
          const from = flags['render-only'] ? 'montage' : flags['keep-voice'] ? 'visuels' : 'voix';
          const slides = parseJson<Slide[]>(row.slides_json, []);
          if (from === 'voix' && !slides.length) throw new Error('pas de contenu source (slides) pour réécrire le script');
          const old = parseJson<any>(row.video_json, {});
          const account = getAccount(db, row.account_id);
          const sched = db.get("SELECT * FROM schedule WHERE slideshow_id = ? AND status IN ('planned', 'queued_remote', 'deferred') ORDER BY scheduled_for LIMIT 1", id);
          if (sched && Date.parse(sched.scheduled_for) < Date.now() + 45 * 60_000) throw new Error('publication dans moins de 45 minutes : laissée telle quelle');
          oldStillOut = !!sched && sched.status === 'queued_remote';
          db.run("UPDATE slideshows SET status = 'draft', updated_at = ? WHERE id = ?", new Date().toISOString(), id);
          if (from === 'voix') {
            const draft: SlideshowDraft = {accountId: account.id, platform: account.platform, topic: row.topic, topicLabel: topicLabel(cfg, row.topic), structure: row.structure, hookType: row.hook_type, hook: row.hook, title: row.title, template: row.template, format: '9:16', tone: row.tone ?? 'direct', style: row.style ?? row.template, language: row.language ?? 'fr', slides, caption: row.caption ?? '', hashtags: parseJson<string[]>(row.hashtags_json, []), cta: row.cta ?? '', factIds: parseJson<string[]>(row.fact_ids_json, []), engine: row.engine ?? 'composer'};
            createProject(db, cfg, draft, {format: old.format ?? 'educatif', duration: old.duration ?? 30, voice: (flags.voice as string) ?? videoSettings(account).voice.id, visuals: old.visuals ?? 'stock', seed: `${id}:redo`}, id);
            keepLook(id, old.template ?? row.template);
          }
          const steps = await produce(id, from);
          if (!(steps.controle as any).ok) throw new Error(`contrôle qualité : ${(steps.controle as any).erreurs.map((e: any) => e.message).join(' ; ')}`);
          let planned: unknown = null;
          if (sched && flags['no-replace']) {
            // Preview only: the new version stays here, the scheduled one is left untouched.
            db.run("UPDATE slideshows SET status = 'scheduled', updated_at = ? WHERE id = ?", new Date().toISOString(), id);
            planned = {creneau: sched.scheduled_for, note: 'nouvelle version prête, publication programmée inchangée (--no-replace)'};
          } else if (sched) {
            const pid = String(sched.provider_post_id ?? '');
            if (sched.status === 'queued_remote' && sched.provider === 'zernio' && pid && !pid.startsWith('metricool:')) {
              const del = await fetch(`https://zernio.com/api/v1/posts/${pid}`, {method: 'DELETE', headers: {Authorization: `Bearer ${process.env.ZERNIO_API_KEY ?? 'proxy'}`}, signal: AbortSignal.timeout(30_000)});
              if (!del.ok) throw new Error(`Zernio refuse de retirer l’ancienne version (HTTP ${del.status}) : vidéo refaite mais pas remplacée`);
              oldStillOut = false;
            } else if (pid.startsWith('metricool:')) {
              db.run("UPDATE slideshows SET status = 'scheduled', updated_at = ? WHERE id = ?", new Date().toISOString(), id);
              planned = {creneau: sched.scheduled_for, note: `ancienne version chez Metricool (${pid}) : à remplacer avec le connecteur`};
            }
            if (!planned) {
              db.run("UPDATE schedule SET status = 'planned', provider_post_id = NULL, permalink = NULL, attempts = 0, last_error = NULL, updated_at = ? WHERE id = ?", new Date().toISOString(), sched.id);
              db.run("UPDATE slideshows SET status = 'scheduled', updated_at = ? WHERE id = ?", new Date().toISOString(), id);
              if (sched.provider === 'zernio') await runDue(db, cfg, {only: sched.id, leadMinutes: 400 * 60});
              const r2 = db.get('SELECT status, provider_post_id, last_error, scheduled_for FROM schedule WHERE id = ?', sched.id);
              planned = {creneau: r2?.scheduled_for, statut: r2?.status, zernio: r2?.provider_post_id ?? null, erreur: r2?.last_error ?? null};
            }
          }
          results.push({video: id, ok: true, controle: (steps.controle as any).score, programmation: planned});
          log(`✓ refaite ${id} ${JSON.stringify(planned)}`);
        } catch (e) {
          if (oldStillOut) db.run("UPDATE slideshows SET status = 'scheduled', updated_at = ? WHERE id = ?", new Date().toISOString(), id);
          results.push({video: id, ok: false, erreur: (e as Error).message, ancienne_version: oldStillOut ? 'toujours programmée' : null});
          log(`✗ ${id} : ${(e as Error).message}${oldStillOut ? ' (l’ancienne version reste programmée)' : ''}`);
        }
      }
      out(results);
      return true;
    }
    case 'video:adapt-all': {
      // Adapted copies of an account's videos for another account (own look, caption, end card), produced, checked, scheduled.
      const {getAccount} = await import('../core/accounts.js');
      const {schedule} = await import('../publish/scheduler.js');
      const {nextSlot} = await import('../publish/scheduler.js');
      const {runDue} = await import('../publish/runner.js');
      const {stepVoiceCta} = await import('./produce.js');
      const from = getAccount(db, String(flags.from));
      const to = getAccount(db, String(flags.to));
      const start = flags.start ? new Date(String(flags.start)) : new Date();
      const max = flags.max ? Number(flags.max) : Infinity;
      const sources = db
        .all(
          `SELECT s.id FROM slideshows s LEFT JOIN schedule h ON h.slideshow_id = s.id AND h.status != 'cancelled'
           WHERE s.kind = 'video' AND s.account_id = ? AND s.status IN ('scheduled', 'approved', 'published')
             AND s.id NOT IN (SELECT parent_id FROM slideshows WHERE account_id = ? AND parent_id IS NOT NULL AND status NOT IN ('rejected', 'qc_failed'))
           GROUP BY s.id ORDER BY MIN(h.scheduled_for), s.created_at`,
          from.id,
          to.id,
        )
        .map((r) => r.id as string);
      const results: unknown[] = [];
      const {isStopped: stopped} = await import('../core/control.js');
      for (const src of sources.slice(0, max)) {
        if (stopped(db)) {
          log('STOP GLOBAL : adaptations arrêtées');
          break;
        }
        try {
          const a = adaptProject(db, cfg, src, to.id);
          const voice = a.revoice ? await stepVoiceCta(db, a.id) : 'voix reprise telle quelle';
          stepMusic(db, a.id);
          await stepRender(db, cfg, a.id, {});
          const q = runVideoQc(db, cfg, a.id);
          if (!q.ok) {
            db.run("UPDATE slideshows SET status = 'rejected', rejected_reason = ? WHERE id = ?", 'contrôle qualité de l’adaptation', a.id);
            throw new Error(`contrôle qualité : ${q.errors.map((e) => e.message).join(' ; ')}`);
          }
          let planned: unknown = null;
          if (flags.schedule) {
            if (to.provider === 'zernio') await syncRemote(db).catch(() => null);
            // Never the same content on two accounts within 24 h: the copy goes out at least a day after its source and
            // after every other copy of it (another network may already have one).
            // Same rows as the scheduler's 24 h check: same content on another account, not cancelled.
            const srcSlot = db.get<{t: string | null}>(
              "SELECT MAX(h.scheduled_for) AS t FROM schedule h JOIN slideshows s ON s.id = h.slideshow_id WHERE s.content_hash = (SELECT content_hash FROM slideshows WHERE id = ?) AND h.account_id != ? AND h.status != 'cancelled'",
              src,
              to.id,
            )?.t;
            const after = Math.max(start.getTime(), Date.now(), srcSlot ? Date.parse(srcSlot) + 24 * 3_600_000 + 5 * 60_000 : 0);
            const at = nextSlot(db, cfg, to, new Date(after));
            const sch = schedule(db, cfg, a.id, at ?? undefined);
            if (to.provider === 'zernio') {
              await runDue(db, cfg, {only: sch.id, leadMinutes: 400 * 60});
              const row = db.get('SELECT status, provider_post_id, last_error FROM schedule WHERE id = ?', sch.id);
              planned = {creneau: sch.at, statut: row?.status, zernio: row?.provider_post_id ?? null, erreur: row?.last_error ?? null};
            } else planned = {creneau: sch.at, statut: 'planned', note: 'à confier à Metricool (metricool:plan)'};
          }
          results.push({source: src, copie: a.id, voix: voice, controle: q.score, programmation: planned});
          log(`✓ ${src} → ${a.id} ${JSON.stringify(planned)}`);
        } catch (e) {
          results.push({source: src, ok: false, erreur: (e as Error).message});
          log(`✗ ${src} : ${(e as Error).message}`);
        }
      }
      out(results);
      return true;
    }
    case 'metricool:plan': {
      // For a Claude session with the Metricool connector: each planned video of an account, with public media URLs.
      const {getAccount} = await import('../core/accounts.js');
      const {ZernioPublisher} = await import('../publish/publishers.js');
      const pathm = await import('node:path');
      const {PATHS} = await import('../core/paths.js');
      const acc = getAccount(db, String(flags.account ?? 'instagram-12eu125'));
      // --video <id>: that video only, also when it is already with Metricool (a redone version that replaces the post).
      const rows = flags.video
        ? db.all("SELECT h.id AS sched, h.scheduled_for, h.provider_post_id AS post, s.id, s.caption, s.video_json FROM schedule h JOIN slideshows s ON s.id = h.slideshow_id WHERE h.account_id = ? AND s.id = ? AND h.status NOT IN ('cancelled', 'failed') AND s.kind = 'video' ORDER BY h.scheduled_for", acc.id, String(flags.video))
        : db.all("SELECT h.id AS sched, h.scheduled_for, s.id, s.caption, s.video_json FROM schedule h JOIN slideshows s ON s.id = h.slideshow_id WHERE h.account_id = ? AND h.status = 'planned' AND s.kind = 'video' ORDER BY h.scheduled_for", acc.id);
      const z = new ZernioPublisher(process.env.ZERNIO_API_KEY ?? null, cfg);
      const plan = [];
      for (const r of rows.slice(0, flags.max ? Number(flags.max) : rows.length)) {
        const spec = parseJson<any>(r.video_json, {});
        const v = db.get<any>('SELECT * FROM videos WHERE slideshow_id = ? AND aspect = ?', r.id, spec.aspect ?? '9:16');
        if (!v) continue;
        const url = v.public_url ?? (await z.upload(pathm.join(PATHS.var, v.path), 'video/mp4'));
        db.run('UPDATE videos SET public_url = ? WHERE id = ?', url, v.id);
        const local = new Date(r.scheduled_for).toLocaleString('sv-SE', {timeZone: 'Europe/Paris'}).replace(' ', 'T');
        plan.push({schedule: r.sched, video: r.id, date: local, url, ai: spec.voice?.mode === 'voix', text: r.caption, ...(r.post ? {remplace: r.post} : {})});
      }
      out(plan);
      return true;
    }
    case 'video:export':
      out(exportVideo(db, cfg, pos[0]));
      return true;
    case 'audio:voices': {
      const rows = [];
      for (const v of loadMedia().voices) {
        const st = await voiceStatus(v, true);
        rows.push({id: v.id, voix: v.label, genre: v.gender, langue: v.language, autres_langues: v.languages ?? [], accent: v.accent, moteur: v.engine, disponible: st.ok, raison: st.reason ?? null});
      }
      out(rows);
      return true;
    }
    case 'audio:previews': {
      const {allPreviews} = await import('./previews.js');
      const {voicePreview} = await import('./voice.js');
      const path = await import('node:path');
      const {PATHS} = await import('../core/paths.js');
      const done: Record<string, unknown> = allPreviews();
      const ids = typeof flags.voices === 'string' ? flags.voices.split(',') : loadMedia().voices.filter((v) => v.engine === 'kokoro').map((v) => v.id);
      const voices: unknown[] = [];
      for (const id of ids) {
        try {
          const r = await voicePreview(db, id, {outDir: path.join(PATHS.var, 'audio', 'previews')});
          voices.push({voix: id, fichier: r.file, secondes: r.seconds});
        } catch (e) {
          voices.push({voix: id, erreur: (e as Error).message});
        }
      }
      out({...done, voix: voices});
      return true;
    }
    case 'audio:preview': {
      const {voicePreview} = await import('./voice.js');
      const path = await import('node:path');
      const {PATHS} = await import('../core/paths.js');
      out(await voicePreview(db, String(flags.voice ?? 'siwis'), {text: flags.text as string | undefined, speed: flags.speed ? Number(flags.speed) : undefined, pitch: flags.pitch ? Number(flags.pitch) : undefined, language: flags.language as string | undefined, outDir: path.join(PATHS.var, 'audio', 'previews')}));
      return true;
    }
    case 'audio:set': {
      const {getAccount, videoSettings, updateAccount} = await import('../core/accounts.js');
      const {VideoAccountSchema} = await import('../core/config.js');
      const a = getAccount(db, pos[0]);
      const v = videoSettings(a);
      const num = (k: string) => (flags[k] !== undefined ? Number(flags[k]) : undefined);
      const bool = (k: string) => (flags[k] !== undefined ? String(flags[k]) !== 'false' : undefined);
      const clean = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined));
      const next = VideoAccountSchema.parse({
        ...v,
        voice: {...v.voice, ...clean({id: flags.voice, gender: flags.gender, speed: num('speed'), intonation: flags.intonation, language: flags.language})},
        audio: {...v.audio, ...clean({auto: bool('auto'), musicCategory: flags['music-category'], musicVolume: num('music-volume'), voiceVolume: num('voice-volume'), ducking: flags.ducking, sfx: bool('sfx'), sfxVolume: num('sfx-volume'), ambience: bool('ambience'), pitch: num('pitch'), fadeIn: num('fade-in'), fadeOut: num('fade-out')})},
        captions: {...v.captions, ...clean({style: flags.captions, font: flags['caption-font'], color: flags['caption-color'], highlight: flags['caption-highlight'], size: num('caption-size'), position: flags['caption-position'], animation: flags['caption-animation'], emphasis: bool('caption-emphasis')})},
        ...(flags.music ? {music: flags.music} : {}),
      });
      updateAccount(db, a.id, {settings: {video: next}});
      out({compte: a.id, video: next});
      return true;
    }
    case 'music:list': {
      const {loadTracks, checkTrack} = await import('./music-library.js');
      const {MUSIC_CATEGORIES} = await import('./music.js');
      out({categories_originales: MUSIC_CATEGORIES, pistes_sous_licence: loadTracks().map((t) => ({...t, problemes: checkTrack(t)}))});
      return true;
    }
    case 'music:add': {
      const {addTrack} = await import('./music-library.js');
      out(
        addTrack(pos[0], {
          id: String(flags.id),
          title: String(flags.title ?? flags.id),
          artist: String(flags.artist ?? ''),
          license: String(flags.license ?? ''),
          licenseUrl: flags['license-url'] as string | undefined,
          proof: String(flags.proof ?? ''),
          commercial: flags.commercial !== 'false',
          platforms: list(flags.platforms) ?? [],
          contentId: flags['content-id'] === 'true',
          moods: (list(flags.moods) ?? []) as any,
          attribution: flags.attribution as string | undefined,
        }),
      );
      return true;
    }
    case 'intel:videos': {
      // Answers of the public data providers (tiktok/video, youtube/video, youtube/search) saved as JSON.
      const fs = await import('node:fs');
      const {importVideoAnalysis} = await import('../intel/video-features.js');
      const {computePatterns, savePatterns} = await import('../intel/patterns.js');
      const res = [];
      for (const f of pos) res.push({fichier: f, ...importVideoAnalysis(db, cfg, JSON.parse(fs.readFileSync(f, 'utf8')))});
      savePatterns(db, computePatterns(db), 'market');
      out(res);
      return true;
    }
    case 'intel:video-report': {
      const {parseJson} = await import('../core/util.js');
      const rows = db.all("SELECT author, platform, views, score, duration_s, features_json FROM posts WHERE is_own = 0 AND media_type = 'video' AND features_json LIKE '%\"video\"%' ORDER BY score DESC");
      out(rows.map((r) => {
        const v = parseJson<any>(r.features_json, {}).video ?? {};
        return {compte: r.author, reseau: r.platform, score: r.score, vues: r.views, duree: r.duration_s, premiere_phrase: v.firstSentence, trois_premieres_secondes: v.first3s, accroche: v.hookType, debit: v.wordsPerSecond, sous_titres: v.captions, musique: v.music, storytelling: v.storytelling, structure: v.structure, conclusion: v.conclusion, appel: v.ctaType, rythme_montage: v.editingRhythm};
      }));
      return true;
    }
    case 'publish:sync-remote':
      out(await syncRemote(db));
      return true;
    case 'publish:guard-facts': {
      // Facts are read again on systeme.io every morning: a scheduled video whose fact is no longer confirmed
      // (a price changed, a feature moved) is withdrawn from Zernio before it goes out.
      const {loadFacts} = await import('../core/facts.js');
      const {cancel} = await import('../publish/scheduler.js');
      const ok = new Set(loadFacts().facts.filter((f) => f.status === 'verified').map((f) => f.id));
      const rows = db.all("SELECT h.id, h.provider, h.provider_post_id, h.scheduled_for, s.id AS video, s.fact_ids_json, s.video_json FROM schedule h JOIN slideshows s ON s.id = h.slideshow_id WHERE h.status IN ('planned', 'queued_remote') AND h.scheduled_for > ?", new Date().toISOString());
      const withdrawn: unknown[] = [];
      for (const r of rows) {
        const spec = parseJson<any>(r.video_json, {});
        const facts = new Set([...parseJson<string[]>(r.fact_ids_json, []), ...(spec?.script?.factIds ?? [])]);
        const lost = [...facts].filter((f) => !ok.has(f));
        if (!lost.length) continue;
        let remote = 'aucun';
        if (r.provider === 'zernio' && r.provider_post_id && !String(r.provider_post_id).startsWith('metricool:')) {
          const res = await fetch(`https://zernio.com/api/v1/posts/${r.provider_post_id}`, {method: 'DELETE', headers: {Authorization: `Bearer ${process.env.ZERNIO_API_KEY ?? 'proxy'}`}, signal: AbortSignal.timeout(30_000)});
          remote = res.ok ? 'retiré de Zernio' : `Zernio HTTP ${res.status}`;
        } else if (String(r.provider_post_id ?? '').startsWith('metricool:')) remote = 'à retirer de Metricool (session avec le connecteur)';
        cancel(db, r.id, `faits plus confirmés : ${lost.join(', ')}`);
        withdrawn.push({video: r.video, creneau: r.scheduled_for, faits: lost, distant: remote});
      }
      out({verifiees: rows.length, retirees: withdrawn});
      return true;
    }
    case 'factory:daily': {
      // The daily task: for every account whose videos may be published automatically, make N videos and hand them over.
      const {listAccounts, videoSettings} = await import('../core/accounts.js');
      const {autoSchedule} = await import('../publish/scheduler.js');
      const {runDue} = await import('../publish/runner.js');
      const {ZernioPublisher, MetaPublisher} = await import('../publish/publishers.js');
      const {autopilot, isStopped, stopState} = await import('../core/control.js');
      if (isStopped(db)) {
        out({comptes: [], publication: {confiees: 0, publiees: 0, manuelles: 0, reportees: 0, echecs: 0}, creneaux: [], stop: stopState(db)});
        return true;
      }
      const ap = autopilot(db);
      const per = Number(flags['per-account'] ?? ap.videosPerDay);
      const report: unknown[] = [];
      for (const a of listAccounts(db)) {
        const vs = videoSettings(a);
        if (!a.active || !vs.enabled) continue;
        if (!ap.enabled) {
          report.push({compte: a.id, ignore: 'autopilote désactivé (autopilot:set --enabled true)'});
          continue;
        }
        if (ap.accounts.length && !ap.accounts.includes(a.id)) {
          report.push({compte: a.id, ignore: 'compte hors de l’autopilote'});
          continue;
        }
        if (!a.settings.autoPublish) {
          report.push({compte: a.id, ignore: 'publication automatique désactivée pour ce compte'});
          continue;
        }
        const ready = a.provider === 'zernio' ? await new ZernioPublisher(process.env.ZERNIO_API_KEY ?? null, cfg).ready() : a.provider === 'meta' ? await new MetaPublisher().ready() : {ok: false, reason: `pas d’API de publication pour ${a.provider}`};
        if (!ready.ok) {
          report.push({compte: a.id, ignore: ready.reason});
          continue;
        }
        // No video is made that could not be scheduled: when the account's calendar is already full for the next
        // 14 days (its own daily and weekly caps), today's production for it is skipped (no compute, no tokens).
        if (!calendarHasRoom(db, cfg, a)) {
          report.push({compte: a.id, ignore: 'calendrier déjà rempli sur 14 jours, aucune vidéo de plus aujourd’hui'});
          continue;
        }
        const b = createBatch(db, {accountId: a.id, quantity: per, voice: flags.voice as string | undefined, engine: 'auto', budgetEur: 0});
        const r = await runBatch(db, cfg, b.batchId, {log});
        await syncRemote(db).catch(() => null);
        const planned = autoSchedule(db, cfg, {accountId: a.id});
        report.push({compte: a.id, lot: b.batchId, faites: r.done, echouees: r.failed, programmees: planned.length});
      }
      const handed = await runDue(db, cfg, {leadMinutes: 400 * 60});
      const since = new Date(Date.now() - 12 * 3_600_000).toISOString();
      const creneaux = db.all("SELECT s.slideshow_id AS video, s.account_id AS compte, s.scheduled_for AS creneau, s.status AS statut, s.provider_post_id AS zernio, s.last_error AS erreur FROM schedule s JOIN slideshows x ON x.id = s.slideshow_id WHERE x.kind = 'video' AND s.created_at >= ? ORDER BY s.scheduled_for", since);
      out({comptes: report, publication: {confiees: handed.queued, publiees: handed.published, manuelles: handed.manual, reportees: handed.deferred, echecs: handed.failed}, creneaux});
      return true;
    }
    case 'state:export': {
      // Starting state for GitHub Actions (public repository): no key is ever in the database; competitors' texts are removed.
      const fs = await import('node:fs');
      const path = await import('node:path');
      const {ROOT} = await import('../core/paths.js');
      const out0 = path.join(ROOT, 'state', 'seed.db');
      fs.mkdirSync(path.dirname(out0), {recursive: true});
      fs.rmSync(out0, {force: true});
      db.sql.exec('PRAGMA wal_checkpoint(TRUNCATE)');
      db.run('VACUUM INTO ?', out0);
      const {Db} = await import('../core/db.js');
      const seed = new Db(out0);
      seed.run("UPDATE posts SET text = '', hook = NULL WHERE is_own = 0");
      // Competitors' hooks also live in the measured features and in the pattern examples: removed too.
      seed.run("UPDATE posts SET features_json = json_remove(features_json, '$.hook', '$.video.title', '$.video.firstSentence', '$.video.first3s') WHERE is_own = 0 AND json_valid(features_json)");
      // Video cards of competitors keep their measures and categories, never their words.
      seed.run("UPDATE video_analysis SET card_json = json_set(card_json, '$.hook', NULL) WHERE is_own = 0 AND json_valid(card_json)");
      for (const p of seed.all<{rowid: number; ex: string}>('SELECT rowid, examples_json AS ex FROM patterns WHERE examples_json IS NOT NULL')) {
        const ex = parseJson<Array<Record<string, unknown>>>(p.ex, []);
        if (Array.isArray(ex)) seed.run('UPDATE patterns SET examples_json = ? WHERE rowid = ?', JSON.stringify(ex.map(({hook: _hook, ...rest}) => rest)), p.rowid);
      }
      seed.run("DELETE FROM settings WHERE key = 'factory_lock'");
      seed.run('DELETE FROM ai_calls');
      seed.sql.exec('PRAGMA journal_mode = DELETE');
      seed.run('VACUUM');
      seed.close();
      for (const f of [`${out0}-wal`, `${out0}-shm`]) fs.rmSync(f, {force: true});
      out({fichier: out0, octets: fs.statSync(out0).size});
      return true;
    }
    case 'video:costs':
      out({fournisseurs: providerCosts(db), lots: db.all('SELECT id, account_id, quantity, done, failed, budget_eur, spent_eur, status FROM video_batches ORDER BY created_at DESC LIMIT 20')});
      return true;
    default:
      return false;
  }
}

/** At least one free slot for this account in the next `days` days (its caps, gaps, window and reserved times). */
export function calendarHasRoom(db: Db, cfg: AppConfig, account: Account, days = 14): boolean {
  return nextSlot(db, cfg, account, new Date(), days) !== null;
}

/** Posts already scheduled at Zernio (by this machine elsewhere, the daily task, or by hand) join the calendar: no double slot. */
export async function syncRemote(db: Db): Promise<{programmes_chez_zernio: number; ajoutes_au_calendrier: number}> {
  const {listAccounts} = await import('../core/accounts.js');
  const {nowIso} = await import('../core/util.js');
  const res = await fetch('https://zernio.com/api/v1/posts?status=scheduled&limit=100', {headers: {Authorization: `Bearer ${process.env.ZERNIO_API_KEY ?? 'proxy'}`}, signal: AbortSignal.timeout(30_000)});
  if (!res.ok) throw new Error(`Zernio : HTTP ${res.status}`);
  const body: any = await res.json();
  const posts: any[] = body.posts ?? body.data ?? [];
  const accounts = listAccounts(db);
  let added = 0;
  // The captions already waiting at Zernio, per account: a session that could not save its state yesterday still
  // knows which hooks are taken (the concept picker never makes the same video twice on an account).
  const texts: Record<string, string[]> = db.setting<Record<string, string[]>>('remote_texts', {}) ?? {};
  for (const p of posts) {
    for (const pl of p.platforms ?? []) {
      const accId = typeof pl.accountId === 'object' ? pl.accountId?._id : pl.accountId;
      const acc = accounts.find((a) => a.providerAccountId && a.providerAccountId === accId);
      if (!acc || !p.scheduledFor) continue;
      if (p.content) texts[acc.id] = [...new Set([...(texts[acc.id] ?? []), String(p.content).slice(0, 600)])].slice(-200);
      if (db.get('SELECT id FROM schedule WHERE provider_post_id = ? AND account_id = ?', p._id, acc.id)) continue;
      db.upsert('schedule', {id: `ext_${p._id}_${acc.id}`, slideshow_id: `externe:${p._id}`, account_id: acc.id, platform: acc.platform, provider: 'zernio', scheduled_for: new Date(p.scheduledFor).toISOString(), status: 'queued_remote', provider_post_id: p._id, attempts: 0, max_attempts: 0, last_error: null, next_attempt_at: null, published_at: null, created_at: nowIso(), updated_at: nowIso()});
      added++;
    }
  }
  db.setSetting('remote_texts', texts);
  const partis = await refreshRemote(db).catch((e) => ({erreur: (e as Error).message}));
  return {programmes_chez_zernio: posts.length, ajoutes_au_calendrier: added, deja_partis: partis} as any;
}

/**
 * Posts handed to Zernio whose time has passed: their real outcome is read back (published, with the link on the
 * network and the actual time, or failed, with Zernio's reason). Nothing is assumed: a post still pending stays as is.
 */
export async function refreshRemote(db: Db): Promise<{verifies: number; publies: number; echecs: number}> {
  const {recordPublication} = await import('../publish/runner.js');
  const rows = db.all("SELECT id, provider_post_id FROM schedule WHERE provider = 'zernio' AND status = 'queued_remote' AND provider_post_id IS NOT NULL AND provider_post_id NOT LIKE 'metricool:%' AND scheduled_for < ? ORDER BY scheduled_for LIMIT 50", new Date().toISOString());
  let publies = 0;
  let echecs = 0;
  for (const r of rows) {
    const res = await fetch(`https://zernio.com/api/v1/posts/${r.provider_post_id}`, {headers: {Authorization: `Bearer ${process.env.ZERNIO_API_KEY ?? 'proxy'}`}, signal: AbortSignal.timeout(30_000)});
    if (!res.ok) continue;
    const body: any = await res.json();
    const p = body.post ?? body;
    const pl = (p.platforms ?? [])[0] ?? {};
    const status = pl.status ?? p.status;
    if (status === 'published') {
      recordPublication(db, r.id, {status: 'published', providerPostId: r.provider_post_id, permalink: pl.platformPostUrl ?? undefined});
      const at = pl.publishedAt ?? p.publishedAt;
      if (at) db.run('UPDATE schedule SET published_at = ? WHERE id = ?', new Date(at).toISOString(), r.id);
      publies++;
    } else if (status === 'failed') {
      recordPublication(db, r.id, {status: 'failed', error: `Zernio : ${pl.errorMessage ?? p.errorMessage ?? 'publication refusée par le réseau'}`});
      echecs++;
    }
  }
  return {verifies: rows.length, publies, echecs};
}

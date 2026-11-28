import {afterEach, describe, expect, it, vi} from 'vitest';
import {calendarHasRoom, refreshRemote} from '../src/video/cli.js';
import {getAccount} from '../src/core/accounts.js';
import {addDays, zonedInstant, zonedParts} from '../src/core/util.js';
import {tmpDb} from './helpers.js';

afterEach(() => vi.unstubAllGlobals());

describe('posts confiés à Zernio', () => {
  it('relit le vrai résultat des posts passés : publié avec son lien, échec avec la raison, attente inchangée', async () => {
    const {db} = tmpDb();
    const past = new Date(Date.now() - 3_600_000).toISOString();
    const future = new Date(Date.now() + 3_600_000).toISOString();
    const row = (id: string, post: string, at: string) =>
      db.upsert('schedule', {id, slideshow_id: `ss_${id}`, account_id: 'tiktok-12eure21', platform: 'tiktok', provider: 'zernio', scheduled_for: at, status: 'queued_remote', provider_post_id: post, attempts: 1, max_attempts: 3, created_at: past, updated_at: past});
    row('a', 'p-ok', past);
    row('b', 'p-ko', past);
    row('c', 'p-wait', past);
    row('d', 'p-later', future);
    const answers: Record<string, unknown> = {
      'p-ok': {post: {status: 'published', platforms: [{status: 'published', platformPostUrl: 'https://www.tiktok.com/@x/video/1', publishedAt: '2026-11-28T13:03:58.701Z'}]}},
      'p-ko': {post: {status: 'failed', platforms: [{status: 'failed', errorMessage: 'vidéo refusée'}]}},
      'p-wait': {post: {status: 'publishing', platforms: [{status: 'pending'}]}},
    };
    const seen: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      const id = String(url).split('/').pop()!;
      seen.push(id);
      return new Response(JSON.stringify(answers[id] ?? {}), {status: 200, headers: {'content-type': 'application/json'}});
    });
    const r = await refreshRemote(db);
    expect(r).toEqual({verifies: 3, publies: 1, echecs: 1});
    expect(seen).not.toContain('p-later');
    const get = (id: string) => db.get('SELECT status, permalink, published_at, last_error FROM schedule WHERE id = ?', id)!;
    expect(get('a')).toMatchObject({status: 'published', permalink: 'https://www.tiktok.com/@x/video/1', published_at: '2026-11-28T13:03:58.701Z'});
    expect(get('b').status).toBe('failed');
    expect(get('b').last_error).toMatch(/vidéo refusée/);
    expect(get('c').status).toBe('queued_remote');
    expect(get('d').status).toBe('queued_remote');
  });
});

describe('tâche du matin', () => {
  it('ne fabrique rien pour un compte dont le calendrier est plein sur 14 jours', () => {
    const {db, cfg} = tmpDb();
    const acc = getAccount(db, 'tiktok-12eure21');
    expect(calendarHasRoom(db, cfg, acc)).toBe(true);
    const today = zonedParts(new Date(), cfg.accounts.timezone).dateKey;
    const now = new Date().toISOString();
    // Two posts a day (the account's daily cap) for the next 16 days.
    for (let d = 0; d <= 16; d++) {
      for (const t of ['12:30', '17:30']) {
        const at = zonedInstant(addDays(today, d), t, cfg.accounts.timezone).toISOString();
        db.upsert('schedule', {id: `f${d}${t}`, slideshow_id: `ss_${d}${t}`, account_id: acc.id, platform: 'tiktok', provider: 'zernio', scheduled_for: at, status: 'queued_remote', provider_post_id: `p${d}${t}`, attempts: 1, max_attempts: 3, created_at: now, updated_at: now});
      }
    }
    expect(calendarHasRoom(db, cfg, acc)).toBe(false);
    // Room again once the second week is freed (the account also has a rolling 7-day cap).
    db.run("UPDATE schedule SET status = 'cancelled' WHERE scheduled_for >= ?", zonedInstant(addDays(today, 8), '00:00', cfg.accounts.timezone).toISOString());
    expect(calendarHasRoom(db, cfg, acc)).toBe(true);
  });
});

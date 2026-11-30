import {afterEach, describe, expect, it, vi} from 'vitest';
import {calendarHasRoom, refreshRemote} from '../src/video/cli.js';
import {checkSlot} from '../src/publish/scheduler.js';
import {getAccount} from '../src/core/accounts.js';
import {addDays, zonedInstant, zonedParts} from '../src/core/util.js';
import {tmpDb, setLimits} from './helpers.js';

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

describe('plafond sur 7 jours', () => {
  it('compte toute fenêtre de 7 jours contenant le créneau, avant comme après', () => {
    const {db, cfg} = tmpDb();
    setLimits(db, 'tiktok-12eure21');
    const acc = getAccount(db, 'tiktok-12eure21'); // 2 par jour, 10 sur 7 jours
    const tz = cfg.accounts.timezone;
    const today = zonedParts(new Date(), tz).dateKey;
    const now = new Date().toISOString();
    const at = (d: number, t: string) => zonedInstant(addDays(today, d), t, tz);
    const add = (d: number, t: string) => db.upsert('schedule', {id: `w${d}${t}`, slideshow_id: `ss_w${d}${t}`, account_id: acc.id, platform: 'tiktok', provider: 'zernio', scheduled_for: at(d, t).toISOString(), status: 'queued_remote', provider_post_id: `w${d}${t}`, attempts: 1, max_attempts: 3, created_at: now, updated_at: now});
    // Ten posts on days 1 to 5.
    for (let d = 1; d <= 5; d++) for (const t of ['12:30', '17:30']) add(d, t);
    // Day 7 is within 7 days of day 1: an eleventh post there would make 11 in one week.
    expect(checkSlot(db, cfg, acc, at(7, '12:30'))).toMatchObject({ok: false, reason: expect.stringMatching(/7 jours/)});
    expect(checkSlot(db, cfg, acc, at(7, '17:30')).ok).toBe(false);
    // Day 8 at 12:30 is exactly 7 days after day 1 at 12:30: that post has left the window.
    expect(checkSlot(db, cfg, acc, at(8, '12:30')).ok).toBe(true);
    // Looking ahead too: before a full week that is already planned, no room either.
    for (let d = 11; d <= 15; d++) for (const t of ['12:30', '17:30']) add(d, t);
    expect(checkSlot(db, cfg, acc, at(9, '12:30')).ok).toBe(false);
  });
});

import {afterEach, describe, expect, it, vi} from 'vitest';
import {refreshRemote} from '../src/video/cli.js';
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

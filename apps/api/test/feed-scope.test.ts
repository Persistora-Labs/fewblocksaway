import { describe, expect, it } from 'vitest';
import { LONDON, setup } from './helpers';

// Home's feed tabs and its distance filter are separate controls. The web app only offers a
// distance change where the distance changes the list (apps/web/src/lib/feedScope.ts); these are
// the API semantics it relies on.
describe('feed scope versus distance', () => {
  it('filters Nearby and Trending by distance; Global and For you ignore it', async () => {
    const t = setup();
    const reader = await t.user('cary_reader', { interests: ['badminton'] });
    const london = await t.user('london_poster', { cell: LONDON });
    const created = await t.call('POST', '/v1/posts', { token: london.token, body: { body: 'Anyone for #badminton in Hyde Park this weekend?' } });
    expect(created.status).toBe(201);
    const ids = async (query: string) => {
      const res = await t.call('GET', `/v1/feed?${query}`, { token: reader.token });
      expect(res.status).toBe(200);
      return res.body.items.map((p: { id: string }) => p.id);
    };
    const everywhere = [created.body.post.id];

    expect(await ids('type=nearby&radius=10&unit=mi')).toEqual([]);
    expect(await ids('type=trending&radius=10&unit=mi')).toEqual([]);

    expect(await ids('type=global')).toEqual(everywhere);
    expect(await ids('type=global&radius=1&unit=mi')).toEqual(everywhere);
    expect(await ids('type=interest&radius=1&unit=mi')).toEqual(everywhere);

    // No distance limit: Nearby is the Global list, Trending ranks posts from everywhere.
    expect(await ids('type=nearby&radius=global')).toEqual(everywhere);
    expect(await ids('type=trending&radius=global')).toEqual(everywhere);
  });
});

import { describe, expect, it } from 'vitest';
import { distanceApplies, emptyFeed, radiusLabel, widerRadius } from '../src/lib/feedScope';

describe('Home feed: scope (tab) versus distance', () => {
  it('uses the distance only for Nearby, and for Trending once the member has an area', () => {
    expect(distanceApplies('nearby', true)).toBe(true);
    expect(distanceApplies('trending', true)).toBe(true);
    expect(distanceApplies('trending', false)).toBe(false);
    for (const tab of ['global', 'interest', 'following'] as const) {
      expect(distanceApplies(tab, true)).toBe(false);
    }
  });

  it('never offers a wider distance on the Global tab, whatever the distance', () => {
    for (const radius of [1, 10, 100, 'global'] as const) {
      const empty = emptyFeed('global', radius, 'mi', true);
      expect(empty.widen).toBeUndefined();
      expect(empty.body).not.toMatch(/wider distance/i);
      expect(`${empty.title} ${empty.body}`).not.toMatch(/show global/i);
    }
  });

  it('does not suggest distance on For you or Following, which are not about place', () => {
    const forYou = emptyFeed('interest', 10, 'mi', true);
    expect(forYou.widen).toBeUndefined();
    expect(forYou.body).not.toMatch(/wider distance/i);
    expect(forYou.editInterests).toBe(true);
    const following = emptyFeed('following', 10, 'mi', true);
    expect(following.explore).toBe(true);
    expect(following.widen).toBeUndefined();
  });

  it('offers the next distance up on Nearby, then no limit', () => {
    expect(emptyFeed('nearby', 10, 'mi', true)).toMatchObject({ title: 'No posts within 10 mi yet', widen: 25 });
    expect(emptyFeed('nearby', 100, 'mi', true).widen).toBe('global');
    expect(emptyFeed('nearby', 25, 'km', true).widen).toBe(50);
    const unlimited = emptyFeed('nearby', 'global', 'mi', true);
    expect(unlimited.widen).toBeUndefined();
    expect(unlimited.body).not.toMatch(/wider distance/i);
  });

  it('offers a wider distance on Trending only when the distance filters it', () => {
    expect(emptyFeed('trending', 5, 'mi', true)).toMatchObject({ title: 'Nothing trending within 5 mi yet', widen: 10 });
    expect(emptyFeed('trending', 5, 'mi', false).widen).toBeUndefined();
  });

  it('labels the no-limit distance differently from the Global tab', () => {
    expect(radiusLabel('global', 'mi')).toBe('Any distance');
    expect(radiusLabel(25, 'km')).toBe('25 km');
    expect(widerRadius(1, 'mi')).toBe(5);
    expect(widerRadius(150, 'km')).toBe('global');
  });
});

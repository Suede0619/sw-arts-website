import { test, expect } from '@playwright/test';
import { planningPhotos } from '../production/home-rotation.mjs';

const pool = (kind, count) => Array.from({ length: count }, (_, i) =>
  ({ src: '/' + kind + i + '.webp', alt: kind + ' ' + i }));
const pools = { art: pool('art', 5), galleries: pool('gallery', 5), experiences: pool('experience', 5) };
const turn = i => Date.UTC(2026, 11, 25 + i * 2, 11);

test('planning photos change on alternate days at 4 a.m. Mountain Time, including clock changes', () => {
  for (const [start, next] of [
    [turn(0), turn(1)],
    [Date.parse('2027-03-13T04:00-07:00'), Date.parse('2027-03-15T04:00-06:00')],
    [Date.parse('2027-11-06T04:00-06:00'), Date.parse('2027-11-08T04:00-07:00')],
  ]) {
    const current = planningPhotos(pools, start);
    expect(planningPhotos(pools, start - 1)).not.toEqual(current);
    expect(planningPhotos(pools, start + 86_400_000)).toEqual(current);
    expect(planningPhotos(pools, next - 1)).toEqual(current);
    expect(planningPhotos(pools, next)).not.toEqual(current);
  }
});

test('each plan uses all three sources, moves them among the cards and covers every shuffled photo', () => {
  const draws = Array.from({ length: 5 }, (_, i) => planningPhotos(pools, turn(i)));
  for (const group of Object.values(pools)) {
    for (const photos of draws) expect(photos.filter(photo => group.includes(photo))).toHaveLength(1);
    for (let i = 0; i < 3; i++) expect(draws.slice(0, 3).some(photos => group.includes(photos[i]))).toBe(true);
  }
  expect(draws.flat()).toEqual(expect.arrayContaining(Object.values(pools).flat()));
});

test('without artwork, galleries and experiences alternate supplying the extra image', () => {
  const places = { ...pools, art: [] };
  const twoTurns = [planningPhotos(places, turn(0)), planningPhotos(places, turn(1))];
  expect(twoTurns.map(photos => photos.filter(photo => places.galleries.includes(photo)).length).sort()).toEqual([1, 2]);
  expect(new Set(twoTurns.flat().map(photo => photo.src)).size).toBe(6);
});

test('sparse or overlapping catalogs use only available photos and never repeat a source', () => {
  expect(planningPhotos({}, turn(0))).toEqual([]);
  const small = { galleries: pool('gallery', 1), experiences: pool('experience', 2) };
  const photos = planningPhotos(small, turn(0));
  expect(photos).toHaveLength(3);
  expect(planningPhotos(small, turn(1))).not.toEqual(photos);
  const shared = { art: pool('same', 1), galleries: pool('same', 2), experiences: pool('same', 2) };
  expect(planningPhotos(shared, turn(0))).toEqual(pool('same', 2));
  for (const count of [2, 3, 4, 5]) {
    const only = { galleries: pool('gallery', count) };
    const before = planningPhotos(only, turn(0));
    const after = planningPhotos(only, turn(1));
    expect(before).toHaveLength(Math.min(count, 3));
    expect(after.every((photo, i) => photo.src !== before[i].src)).toBe(true);
  }
});

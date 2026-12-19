import { test, expect } from '@playwright/test';
import { createDirectories } from '../production/directory-rotation.mjs';

const start = Date.parse('2026-12-18T00:00:00-07:00');
const time = slot => start + slot * 21_600_000;
const initial = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
const publication = (slot, ids) => ({ at: time(slot) + 1, ids: [...ids].sort() });
const first = publication(0, initial);

function simulate(events, category = 'gallery') {
  const places = events.at(-1).ids.map(id => ({ id, city: 'taos', category }));
  const directories = createDirectories(places.reverse(), ['taos'], [category]);
  directories.restore({ ['taos/' + category]: events });
  return slot => {
    const { rows, featured } = directories.forTime('taos', category, time(slot) + 3);
    return { order: rows.map(row => row.id), hero: featured?.id };
  };
}

test('a publication adds venues without moving the hero or resetting pending turns', () => {
  const before = simulate([first]);
  const additions = publication(2, [...initial, 'x', 'y']);
  const after = simulate([first, additions]);
  const withoutNew = values => values.filter(id => initial.includes(id));
  expect(after(2).hero).toBe(before(2).hero);
  expect(withoutNew(after(2).order)).toEqual(before(2).order);
  expect(new Set(after(2).order)).toEqual(new Set(additions.ids));
  for (let i = 2; i < initial.length; i++) expect(after(i).hero).toBe(before(i).hero);
  for (let day = 0; day < initial.length; day++) expect(after(day * 4 + 2).order[0]).toBe(before(day * 4 + 2).order[0]);
  expect(new Set([after(7).hero, after(8).hero])).toEqual(new Set(['x', 'y']));
  expect(simulate([first, additions])(8)).toEqual(after(8));
});

test('a removed hero is replaced immediately and returning IDs cannot claim a second turn', () => {
  const before = simulate([first]);
  for (let slot = 1; slot < initial.length; slot++) {
    const removed = before(slot).hero;
    const delist = publication(slot, initial.filter(id => id !== removed));
    const after = simulate([first, delist]);
    expect(after(slot).order).not.toContain(removed);
    expect(after(slot).hero).not.toBe(removed);
    expect(after(slot).hero).not.toBe(before(slot - 1).hero);
    if (slot + 1 < initial.length) {
      expect(after(slot).hero).toBe(before(slot + 1).hero);
      const relisted = simulate([first, delist, { at: delist.at + 1, ids: initial }]);
      expect(relisted(slot).hero).toBe(after(slot).hero);
      expect(relisted(slot).order).toContain(removed);
      for (let i = slot; i < initial.length - 1; i++) expect(relisted(i).hero).toBe(before(i + 1).hero);
    }
  }
});

test('all categories preserve their pending first positions across multiple edits and empty directories', () => {
  for (const category of ['experience', 'food', 'lodging', 'gallery']) {
    const before = simulate([first], category);
    // Noon and 6 p.m. are after each Taos directory's daily change.
    const second = publication(6, initial.filter(id => id !== before(6).order[0]));
    const third = publication(7, [...second.ids, 'h']);
    const updated = simulate([first, second, third], category);
    for (let day = 1; day < initial.length - 1; day++) {
      const current = updated(day * 4 + 3);
      expect(current.order[0]).toBe(before((day + 1) * 4 + 3).order[0]);
      expect(new Set(current.order)).toEqual(new Set(third.ids));
      if (category !== 'gallery') expect(current.hero).toBeUndefined();
    }
    const empty = [first, second, third, publication(40, [])];
    expect(simulate(empty, category)(40)).toEqual({ order: [], hero: undefined });
    const only = simulate([...empty, publication(42, ['one'])], category);
    expect(only(100)).toEqual({ order: ['one'], hero: category === 'gallery' ? 'one' : undefined });
  }
});

test('every gallery roster size from one to forty gets equal time in every daypart', () => {
  for (let n = 1; n <= 40; n++) {
    const ids = Array.from({ length: n }, (_, i) => 'place-' + i);
    const at = simulate([publication(0, ids)]);
    const heroes = Array.from({ length: n * 4 }, (_, i) => at(i).hero);
    for (let j = 0; j < 4; j++) {
      expect(new Set(heroes.slice(j * n, (j + 1) * n))).toEqual(new Set(ids));
      expect(new Set(heroes.filter((_, slot) => slot % 4 === j))).toEqual(new Set(ids));
    }
    if (n > 2) expect(heroes.every((id, i) => id !== heroes[(i + 1) % heroes.length])).toBe(true);
  }
});

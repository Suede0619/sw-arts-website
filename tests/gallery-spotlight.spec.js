import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { dailyMinutes } from '../production/directory-rotation.mjs';
import { createCatalog } from '../production/site.mjs';

const places = JSON.parse(readFileSync(new URL('../production/content/places.json', import.meta.url)));
const catalog = createCatalog(places, { script: '/interactions.mjs' });
const cities = ['taos', 'santa-fe'];
const sections = { galleries: 'gallery', experiences: 'experience', food: 'food', lodging: 'lodging' };
const localHour = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Denver', hourCycle: 'h23', hour: '2-digit',
});

// Count local clock slots from the first cycle, even if a growing roster spans a clock change.
function slotStart(index) {
  const hour = (index % 4) * 6;
  const standard = Date.UTC(2026, 11, 18 + Math.floor(index / 4), hour + 7);
  return standard - (Number(localHour.format(standard)) - hour) * 3_600_000;
}

function roster(city, section) {
  return places.filter(place => place.city === city && place.category === sections[section])
    .map(place => `/${city}/${section}/${place.id}`);
}

function directory(path, time) {
  const { status, html } = catalog.render(path, [], { now: new Date(time) });
  expect(status).toBe(200);
  return {
    html,
    rows: Array.from(html.matchAll(/<h3><a href="([^"]+)"/g), match => match[1]),
    hero: html.match(/class="spotlight-copy".*?href="([^"]+)"/)?.[1],
  };
}

for (const city of cities) {
  for (const section of Object.keys(sections)) {
    const path = `/${city}/${section}`;
    test(`${path} gives every listing every daily position once`, () => {
      const venues = roster(city, section);
      const offset = dailyMinutes.get(city + '/' + sections[section]) * 60000;
      const days = venues.map((_, day) => {
        const { html, rows } = directory(path, slotStart(day * 4) + offset);
        if (section !== 'galleries') expect(html).not.toContain('gallery-spotlight');
        expect(rows).toHaveLength(venues.length);
        expect(new Set(rows)).toEqual(new Set(venues));
        expect(directory(path, slotStart((day + 1) * 4) + offset - 1).rows).toEqual(rows);
        return rows;
      });
      for (let rank = 0; rank < venues.length; rank++) {
        expect(new Set(days.map(rows => rows[rank]))).toEqual(new Set(venues));
      }
    });
  }

  test(`${city} gallery spotlight balances all four time slots without skipping a gallery`, () => {
    const path = `/${city}/galleries`;
    const galleries = roster(city, 'galleries');
    const count = galleries.length;
    const heroes = [];
    for (let slot = 0; slot < 4 * count; slot++) {
      const time = slotStart(slot);
      const { hero, rows } = directory(path, time);
      expect(rows).toContain(hero);
      expect(directory(path, slotStart(slot + 1) - 1).hero).toBe(hero);
      if (slot % 4 && dailyMinutes.get(city + '/gallery') !== (slot % 4) * 360) expect(rows).toEqual(directory(path, time - 1).rows);
      // With only two galleries, swapping time slots requires adjacent turns between passes.
      if (slot && count > 2) expect(hero).not.toBe(heroes.at(-1));
      heroes.push(hero);
    }
    for (let i = 0; i < 4; i++) {
      expect(new Set(heroes.slice(i * count, (i + 1) * count))).toEqual(new Set(galleries));
      expect(new Set(heroes.filter((_, slot) => slot % 4 === i))).toEqual(new Set(galleries));
    }
  });
}

async function serveDirectory(page, getTime) {
  await page.route('https://directory.test/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().isNavigationRequest()) {
      return route.fulfill({ contentType: 'text/html', body: directory(path, getTime()).html });
    }
    if (path === '/interactions.mjs') {
      return route.fulfill({ contentType: 'text/javascript', path: 'production/interactions.mjs' });
    }
    return route.abort();
  });
}

test('New Mexico midnight and 6 a.m. hold across both clock changes without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    let now;
    await serveDirectory(page, () => now);
    const spotlight = page.locator('.gallery-spotlight');
    const link = spotlight.getByRole('link', { name: 'Explore the gallery' });
    const rows = page.locator('.production-gallery-row h3 a');
    const order = () => rows.evaluateAll(links => links.map(link => link.pathname));
    for (const city of cities) {
      const path = `/${city}/galleries`;
      const count = roster(city, 'galleries').length;
      if (count < 3) continue;
      for (const [midnight, morning] of [
        ['2027-03-14T00:00:00-07:00', '2027-03-14T06:00:00-06:00'],
        ['2027-11-07T00:00:00-06:00', '2027-11-07T06:00:00-07:00'],
      ]) {
        now = Date.parse(midnight) - 1;
        await page.goto('https://directory.test' + path);
        const yesterday = await order();
        const previous = await link.getAttribute('href');
        now++;
        await page.reload();
        const today = await order();
        const first = await link.getAttribute('href');
        expect(today).toHaveLength(count);
        if (dailyMinutes.get(city + '/gallery') === 0) expect(today).not.toEqual(yesterday);
        else expect(today).toEqual(yesterday);
        expect(first).not.toBe(previous);
        await expect(spotlight.locator('img')).toHaveAttribute('fetchpriority', 'high');
        now = Date.parse(morning) - 1;
        await page.reload();
        await expect(link).toHaveAttribute('href', first);
        now++;
        await page.reload();
        expect(await link.getAttribute('href')).not.toBe(first);
        expect(await order()).toEqual(today);
      }
    }
  } finally {
    await context.close();
  }
});

test('loading, searching and clearing a directory preserve the server order', async ({ page }) => {
  const start = slotStart(0);
  await serveDirectory(page, () => start);
  const filter = page.getByRole('searchbox');
  const visible = page.locator('[data-filter-item]:visible h3 a');
  const order = () => visible.evaluateAll(links => links.map(link => link.pathname));
  for (const city of cities) {
    for (const section of Object.keys(sections)) {
      const path = `/${city}/${section}`;
      const { rows } = directory(path, start);
      await page.goto('https://directory.test' + path);
      expect(await order()).toEqual(rows);
      if (!rows.length) continue;
      await filter.fill('no such venue');
      await expect(visible).toHaveCount(0);
      await filter.clear();
      expect(await order()).toEqual(rows);
    }
  }
});

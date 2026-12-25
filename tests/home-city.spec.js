import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { artCategories, illustrations } from '../production/art-studies.mjs';
import { purposeMessages } from '../production/home-rotation.mjs';
import { dailyMinutes } from '../production/directory-rotation.mjs';
import { createCatalog } from '../production/site.mjs';

const places = JSON.parse(readFileSync(new URL('../production/content/places.json', import.meta.url)));
const catalog = createCatalog(places, { css: '/styles.css', script: '/interactions.mjs', purposeScript: '/purpose.mjs', icon: '/icon.svg' });
const markets = { taos: 'Taos', 'santa-fe': 'Santa Fe' };
const artists = Object.entries(markets).flatMap(([market, city]) => Array.from({ length: 6 }, (_, index) => ({
  city, market, name: 'Studio ' + index, slug: market + '-studio-' + index, bio: 'Printmaker.',
  portrait: { id: 'portrait-' + index }, works: [],
})));
function event(id, date, startTime, extra = {}) {
  return {
    id, title: 'Program ' + id, city: 'taos', kind: 'event', venue: 'Studio', address: 'Main Street',
    startDate: date, endDate: date, startTime, image: '/assets/' + id + '.webp', imageAlt: 'Studio ' + id,
    ...extra,
  };
}
const upcoming = [
  event('future', '2026-12-31', '14:00'),
  event('ended', '2026-12-18', '10:00', { ended: true }),
  event('evening', '2026-12-20', '17:00'),
  event('santa-fe-only', '2026-12-19', '13:00', { city: 'santa-fe' }),
  event('canceled', '2026-12-20', '08:00', { scheduleStatus: 'canceled' }),
  event('weekend', '2026-12-26', '12:00'),
  event('today', '2026-12-19', '18:00'),
  event('morning', '2026-12-20', '09:00'),
  event('midweek', '2026-12-23', '11:00'),
];
const editorial = { day: '2026-12-19', week: [upcoming[6]], upcoming, all: upcoming };
const midnight = Date.parse('2026-12-19T00:00:00-07:00');

function home(city, time = midnight, published = artists) {
  const { status, html } = catalog.render('/' + city, published, { editorial, mobileVisit: true, now: new Date(time) });
  expect(status).toBe(200);
  return html;
}
const links = locator => locator.evaluateAll(nodes => nodes.map(node => node.getAttribute('href')));

function studyLinks(city, time) {
  const section = home(city, time).match(/<section [^>]*home-collection[\s\S]*?<\/section>/)[0];
  return [...section.matchAll(/class="art-card" href="([^"]+)"/g)].map(match => match[1]);
}

test('each category visits every position and all four change at 3 p.m. Mountain Time', () => {
  expect(artCategories.size).toBe(9);
  expect(new Set([...illustrations.values()].map(item => item.file)).size).toBe(9);
  for (const city of ['', ...Object.keys(markets)]) {
    const all = [...artCategories.keys()].map(slug => '/' + (city || 'taos') + '/art/' + slug);
    const days = [];
    for (let i = 0; i < 9; i++) {
      const change = midnight + (24 * i + 15) * 3_600_000;
      const before = studyLinks(city, change - 1);
      const after = studyLinks(city, change);
      expect(new Set([...before, ...after]).size).toBe(8);
      expect(after).toHaveLength(4);
      expect(studyLinks(city, change + 86_400_000 - 1)).toEqual(after);
      days.push(after);
    }
    for (let i = 0; i < 4; i++) expect(days.map(row => row[i]).sort()).toEqual(all.slice().sort());
  }
});

test('short and long days keep the same art cards until 3 p.m. local time', () => {
  for (const [start, end] of [
    ['2027-03-13T15:00:00-07:00', '2027-03-14T15:00:00-06:00'],
    ['2027-11-06T15:00:00-06:00', '2027-11-07T15:00:00-07:00'],
  ]) {
    const expected = studyLinks('taos', Date.parse(start));
    expect(studyLinks('taos', Date.parse(end) - 1)).toEqual(expected);
    expect(studyLinks('taos', Date.parse(end))).not.toEqual(expected);
  }
});

function purpose(city, time) {
  const block = home(city, time).match(/<section class="mission-block[\s\S]*?<\/section>/)[0];
  expect(block).not.toMatch(/Taos|Santa Fe|<br\b/i);
  return { heading: block.match(/<h2>([^<]+)<\/h2>/)[1], text: block.match(/<p>([^<]+)<\/p>/)[1] };
}

test('Our Purpose changes as a pair in every city at 1, 5 and 9 a.m. and p.m. Mountain Time', () => {
  expect(purposeMessages).toHaveLength(6);
  for (const key of ['heading', 'text']) expect(new Set(purposeMessages.map(item => item[key])).size).toBe(6);
  for (const city of ['', ...Object.keys(markets)]) {
    for (const [index, hour] of [1, 5, 9, 13, 17, 21].entries()) {
      const change = midnight + hour * 3_600_000;
      expect(purpose(city, change - 1)).toEqual(purposeMessages.at(index - 1));
      expect(purpose(city, change)).toEqual(purposeMessages[index]);
    }
    expect(purpose(city, midnight)).toEqual(purposeMessages[5]);
    expect(purpose(city, midnight + 25 * 3_600_000)).toEqual(purposeMessages[0]);
  }
});

test('Our Purpose follows the local clock across both daylight saving changes', () => {
  for (const time of ['2027-03-14T01:00:00-07:00', '2027-03-14T04:59:59-06:00',
    '2027-11-07T01:00:00-06:00', '2027-11-07T01:00:00-07:00', '2027-11-07T04:59:59-07:00']) {
    expect(purpose('taos', Date.parse(time))).toEqual(purposeMessages[0]);
  }
  for (const time of ['2027-03-14T05:00:00-06:00', '2027-11-07T05:00:00-07:00']) {
    expect(purpose('taos', Date.parse(time))).toEqual(purposeMessages[1]);
  }
});

async function openHome(page, time) {
  await page.clock.install({ time: midnight });
  await page.clock.pauseAt(time);
  await page.route('https://home.test/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/taos' || path === '/taos/plan-route') {
      const result = catalog.render(path, artists, { editorial, mobileVisit: true, now: new Date(midnight) });
      return route.fulfill({ contentType: 'text/html', body: result.html });
    }
    if (['/purpose.mjs', '/home-rotation.mjs', '/art-studies.mjs'].includes(path)) {
      return route.fulfill({ contentType: 'text/javascript', path: 'production' + path });
    }
    return route.abort();
  });
  await page.goto('https://home.test/taos');
}

test('Plan Route and an open homepage follow the same 4 a.m. Mountain change', async ({ page }) => {
  const change = Date.parse('2026-12-27T04:00:00-07:00');
  await openHome(page, change - 1);
  const photos = () => page.locator('.trip-photo img').evaluateAll(images => images.map(img => [img.src, img.alt]));
  const before = await photos();
  await page.clock.runFor(1);
  const after = await photos();
  expect(after).toHaveLength(3);
  for (const photo of before) expect(after).not.toContainEqual(photo);
  await page.locator('.header-actions > .plan-link').click();
  await expect.poll(photos).toEqual(after);
  await page.clock.fastForward(48 * 3_600_000 - 1);
  expect(await photos()).toEqual(after);
  await page.clock.runFor(1);
  expect(await photos()).not.toEqual(after);
});

test('an open homepage switches all four illustrations and links together, including after sleep', async ({ page }) => {
  const change = midnight + 15 * 3_600_000;
  await openHome(page, change - 1);
  const cards = page.locator('.home-collection .art-card');
  await cards.first().focus();
  expect(await links(cards)).toEqual(studyLinks('taos', change - 1));
  await page.clock.runFor(1);
  const after = studyLinks('taos', change);
  expect(await links(cards)).toEqual(after);
  const selected = after.map(path => illustrations.get(path.split('/').at(-1)));
  await expect(cards.locator('h3')).toHaveText(selected.map(item => item.title));
  expect(await cards.locator('img').evaluateAll(nodes => nodes.map(n => [n.getAttribute('src'), n.alt])))
    .toEqual(selected.map(item => ['/assets/' + item.file, item.alt]));
  const later = change + 2 * 86_400_000;
  await page.clock.setSystemTime(later);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  expect(await links(cards)).toEqual(studyLinks('taos', later));
  await expect(cards.first()).toBeFocused();
});

test('Our Purpose changes on an open page and catches up after a suspended tab', async ({ page }) => {
  const hour = 3_600_000;
  await openHome(page, midnight + hour - 1000);
  const block = page.locator('.mission-block');
  const check = async index => {
    await expect(block.locator('h2')).toHaveText(purposeMessages[index].heading);
    await expect(block.locator('p')).toHaveText(purposeMessages[index].text);
  };
  await block.getByRole('link').focus();
  for (let index = 0; index < 6; index++) {
    await check((index + 5) % 6);
    await page.clock.runFor(1000);
    await check(index);
    await page.clock.runFor(4 * hour - 1000);
  }
  await check(5);
  await page.clock.runFor(1000);
  await check(0);
  await page.clock.setSystemTime(midnight + 37 * hour);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await check(3);
  await expect(block.getByRole('link')).toBeFocused();
  expect(catalog.render('/about').html).not.toContain('/purpose.mjs');
});

for (const [city, label] of Object.entries(markets)) {
  test(label + ' has seven sections, four category destinations and three ways to plan', async ({ page }) => {
    const html = home(city);
    if (city === 'taos') expect(home('')).toBe(html);
    await page.setContent(html);
    const sections = await page.locator('main > section').evaluateAll(nodes => nodes.map(node =>
      [...node.classList].find(name => name.startsWith('home-') || name === 'hero' || name === 'mission-block')));
    expect(sections).toEqual(['hero', 'home-collection', 'home-artists', 'mission-block', 'home-guide', 'home-events', 'home-planning']);
    await expect(page.locator('main')).not.toContainText('Secrets of the Southwest');
    await expect(page.locator('h1')).toHaveText('Explore ' + label);
    const suffix = city === 'taos' ? '' : '?city=santa-fe';
    expect(await links(page.locator('.hero-actions .button'))).toEqual(['/routes' + suffix, '/discover' + suffix]);
    await expect(page.locator('.hero-actions .secondary')).toHaveText('Discover');
    const cards = page.locator('.home-collection .art-card');
    const paths = await links(cards);
    expect(paths).toEqual(studyLinks(city, midnight));
    for (const [index, path] of paths.entries()) {
      const study = illustrations.get(path.split('/').at(-1));
      const card = cards.nth(index);
      await expect(card.locator('h3')).toHaveText(study.title);
      await expect(card.locator('img')).toHaveAttribute('alt', study.alt);
      await expect(card.locator('img')).toHaveAttribute('src', '/assets/' + study.file);
    }
    for (const path of paths) expect(catalog.render(path, artists).status).toBe(200);
    await expect(page.locator('.home-collection .button')).toHaveAttribute('href', '/' + city + '/galleries');
    await expect(page.locator('.home-artists .artist-card img')).toHaveCount(3);
    await expect(page.locator('.mission-block .button')).toHaveAttribute('href', '/about');
    await expect(page.locator('.home-guide article .button')).toHaveCount(3);
    await expect(page.locator('.home-planning h2')).toHaveText('A Day in ' + label);
    await expect(page.locator('.home-planning article img')).toHaveCount(3);
    expect(await links(page.locator('.home-planning article .button'))).toEqual([
      '/saved' + suffix + '#saved', '/routes' + suffix, '/discover' + suffix,
    ]);
    const plan = '/' + city + '/plan-route';
    await expect(page.locator('.header-actions > .plan-link')).toHaveAttribute('href', plan);
    await expect(page.locator('.header-actions > .plan-link + .account-link')).toHaveText('My ArtSouthwest');
    await expect(page.locator('.home-planning .eyebrow')).toHaveText('PLAN YOUR ROUTE');
    const choices = () => page.locator('.home-planning article').evaluateAll(cards => cards.map(card => [
      card.textContent, card.querySelector('img').getAttribute('src'), card.querySelector('a').getAttribute('href'),
    ]));
    const expected = await choices();
    expect(catalog.usesPublications(plan)).toBe(true);
    const result = catalog.render(plan, artists, { editorial, mobileVisit: true, now: new Date(midnight) });
    expect(result.status).toBe(200);
    await page.setContent(result.html);
    await expect(page.locator('h1')).toHaveText('A Day in ' + label);
    expect(await choices()).toEqual(expected);
    expect(await links(page.locator('.region-menu a'))).toEqual(['/taos/plan-route', '/santa-fe/plan-route']);
  });
}

test('Taos highlights Bent Street and links the next five local events in date and time order', async ({ page }) => {
  await page.setContent(home('taos'));
  await expect(page.locator('.hero-copy')).toContainText('Bent Street');
  await expect(page.locator('.hero-copy')).not.toContainText('Taos Plaza');
  expect(places.filter(p => p.city === 'taos' && p.category === 'experience')
    .some(p => p.name === 'Taos Plaza' || p.id === 'taos-plaza')).toBe(false);
  const cards = page.locator('.home-events article');
  await expect(cards).toHaveCount(5);
  await expect(cards.locator('img[alt]')).toHaveCount(5);
  const ids = ['today', 'morning', 'evening', 'midweek', 'weekend'];
  await expect(cards.locator('h3')).toHaveText(ids.map(id => 'Program ' + id));
  const actions = cards.getByRole('link', { name: /learn more/i });
  const paths = await links(actions);
  expect(paths).toEqual(ids.map(id => '/taos/whats-on/' + id));
  for (const path of paths) expect(catalog.render(path, [], { editorial }).status).toBe(200);
});

async function selection(page, city, time, published) {
  return page.evaluate(html => {
    const document = new DOMParser().parseFromString(html, 'text/html');
    const paths = selector => [...document.querySelectorAll(selector)].map(a => a.getAttribute('href'));
    return {
      hero: document.querySelector('.hero-image img').getAttribute('src'),
      artists: paths('.home-artists h3 a'),
      guide: paths('.home-guide h3 a'),
    };
  }, home(city, time, published));
}

test('each city changes only the scheduled selection and keeps it stable until the next day', async ({ page }) => {
  const times = [...dailyMinutes.values()].sort((a, b) => a - b);
  expect(new Set(times).size).toBe(times.length);
  for (const [index, minute] of times.entries()) expect(minute).toBe(Math.round(index * 1440 / times.length));
  for (const city of Object.keys(markets)) {
    for (const section of ['hero', 'artists', 'guide']) {
      const at = midnight + dailyMinutes.get(city + '/' + section) * 60_000;
      const before = await selection(page, city, at - 1);
      const current = await selection(page, city, at);
      expect(current[section]).not.toEqual(before[section]);
      expect(current).toEqual({ ...before, [section]: current[section] });
      expect(await selection(page, city, at, [...artists].reverse())).toEqual(current);
      expect((await selection(page, city, at + 86_400_000 - 1))[section]).toEqual(current[section]);
    }
  }
});

test('every rotating city image has descriptive alt text and no overlay', async ({ page }) => {
  for (const city of Object.keys(markets)) {
    const count = city === 'taos' ? 5 : places.filter(p => p.city === city && p.category === 'experience' && p.image).length;
    const scenes = new Set();
    for (let day = 0; day < count; day++) {
      await page.setContent(home(city, midnight + day * 86_400_000));
      const frame = page.locator('.hero-image');
      await expect(frame).toHaveText('');
      await expect(frame.locator('> *')).toHaveCount(1);
      await expect(frame.locator('img')).toHaveAttribute('alt', /\S/);
      await expect(page.locator('.hero br')).toHaveCount(0);
      scenes.add(await frame.locator('img').getAttribute('src'));
    }
    expect(scenes.size).toBe(count);
  }
});

test('the repeated Mountain Time hour never rolls the Taos hero back', async ({ page }) => {
  const at = Date.parse('2027-11-07T00:00:00-06:00') + dailyMinutes.get('taos/hero') * 60_000;
  const heroAt = async time => (await selection(page, 'taos', time)).hero;
  const first = await heroAt(at);
  expect(await heroAt(at - 1)).not.toBe(first);
  expect(await heroAt(Date.parse('2027-11-07T01:00:00-07:00'))).toBe(first);
  expect(await heroAt(Date.parse('2027-11-07T02:00:00-07:00'))).toBe(first);
});

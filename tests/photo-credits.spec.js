import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { createCatalog } from '../production/site.mjs';

const places = JSON.parse(await readFile(new URL('../production/content/places.json', import.meta.url)));
const catalog = createCatalog(places, { css: '/layout.css', script: '/interactions.mjs' });

test('photo credits link every venue image to its listing and source', async ({ page }) => {
  const photos = places.filter(place => place.image);
  const result = catalog.render('/photo-credits');
  expect(result.status).toBe(200);
  await page.route('https://catalog.test/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/photo-credits') return route.fulfill({ contentType: 'text/html', body: result.html });
    if (path === '/interactions.mjs') return route.fulfill({ contentType: 'text/javascript', path: 'production/interactions.mjs' });
    if (path === '/layout.css') return route.fulfill({ contentType: 'text/css', path: 'production/layout.css' });
    return route.abort();
  });
  await page.goto('https://catalog.test/photo-credits');
  await page.addStyleTag({ path: 'production/photo-credits.css' });
  const entries = await page.locator('.photo-credits-list > div').evaluateAll(rows => rows.map(row => ({
    listing: row.querySelector('.credit-listing').pathname,
    source: row.querySelector('.credit-source').getAttribute('href'),
    license: row.querySelector('.credit-license')?.getAttribute('href'),
    text: row.textContent,
  })));
  expect(entries).toHaveLength(photos.length);
  for (const { city, id, image: { credit, src } } of photos) {
    const row = entries.find(({ listing }) => listing.startsWith('/' + city + '/') && listing.endsWith('/' + id));
    expect(row.source).toBe(credit.source);
    expect(row.license).toBe(credit.licenseUrl);
    if (credit.author || credit.notice) expect(row.text).toContain(credit.author || credit.notice);
    expect(catalog.render(row.listing).html).toContain('src="/' + src + '"');
  }
  const filter = page.getByRole('searchbox');
  await filter.fill('Santa Fe');
  await expect(page.locator('.credit-city:visible h2')).toHaveText(['Santa Fe']);
  await filter.fill('no results here');
  await expect(page.locator('#filter-empty')).toBeVisible();
  await expect(page.locator('.credit-city:visible')).toHaveCount(0);
  await filter.clear();
  await expect(page.locator('.credit-listing:visible')).toHaveCount(photos.length);
});

test('approved portrait, event and weekly credits appear as plain text', () => {
  const credit = '<Example & Studio>';
  const portrait = { id: 'test-image', credit };
  const artist = { name: 'Test Artist', slug: 'test-artist', city: 'Taos', portrait };
  const event = { city: 'taos', id: 'test', image: '/event.webp', imageCredit: credit, startDate: '2027-04-18', startTime: '11:00' };
  const editorial = { all: [event], issue: { date: '2027-04-15', events: [], sponsor: event } };
  for (const path of ['/taos/artists/test-artist', '/taos/whats-on/test', '/weekly/2027-04-15']) {
    const { html } = catalog.render(path, [artist], { editorial });
    expect(html).toContain('<figcaption>&lt;Example &amp; Studio&gt;</figcaption>');
    expect(html).not.toContain(credit);
  }
});

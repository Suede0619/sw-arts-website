import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { createCatalog } from '../production/site.mjs';

const places = JSON.parse(await readFile(new URL('../production/content/places.json', import.meta.url)));
const catalog = createCatalog(places, { css: '/layout.css', script: '/interactions.mjs' });

test('photo credits link every venue image to its listing and source', async ({ page }) => {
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
  expect(entries).toHaveLength(places.length);
  for (const { city, id, image: { credit, src } } of places) {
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
  await expect(page.locator('.credit-listing:visible')).toHaveCount(places.length);
});

test('artworks, events and sponsors keep credits while old portraits lose them', () => {
  const credit = '<Example & Studio>';
  const portrait = { id: 'test-image', credit: 'Archived portrait credit', alt: 'Test Artist at the loom' };
  const work = { id: 'weave', title: 'Weave', images: [{ id: 'textile', credit }] };
  const artist = { name: 'Test Artist', slug: 'test-artist', city: 'Taos', bio: 'Weaver.', portrait, works: [work] };
  const event = { city: 'taos', id: 'test', image: '/event.webp', imageCredit: credit, startDate: '2027-04-18', startTime: '11:00' };
  const feature = { slug: artist.slug, city: 'taos', image: '/portrait.webp', imageCredit: portrait.credit };
  const editorial = { all: [event], issue: { date: '2027-04-15', events: [], sponsor: event, artist: feature } };
  for (const path of ['/taos/artists', '/taos/artists/test-artist']) {
    const { html } = catalog.render(path, [artist]);
    expect(html).toContain('alt="Test Artist at the loom"');
    expect(html).not.toContain(portrait.credit);
    expect(html).not.toContain('<figcaption>');
  }
  for (const path of ['/taos/artists/test-artist/weave', '/taos/whats-on/test', '/weekly/2027-04-15']) {
    const { html } = catalog.render(path, [artist], { editorial });
    expect(html).toContain('<figcaption>&lt;Example &amp; Studio&gt;</figcaption>');
    expect(html).not.toContain(credit);
    expect(html).not.toContain(portrait.credit);
  }
  expect(catalog.render('/photo-credits').html).not.toContain('portrait');
});

test('the full artist portrait meets the biography at desktop and phone widths', async ({ page }) => {
  const artist = { name: 'Test Artist', slug: 'test-artist', city: 'Santa Fe', bio: 'I weave in Santa Fe. '.repeat(18), portrait: { id: 'portrait' } };
  const { html } = catalog.render('/santa-fe/artists/test-artist', [artist]);
  await page.route('https://profile.test/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: html });
    if (path === '/api/catalog/media/portrait') return route.fulfill({
      contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="1200"/>',
    });
    return route.abort();
  });
  await page.goto('https://profile.test/');
  for (const path of ['dist/styles.css', 'production/layout.css']) await page.addStyleTag({ path });
  const box = selector => page.locator(selector).boundingBox();
  for (const width of [1680, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const lead = await box('.page-lead');
    const photo = await box('.artist-story img');
    const bio = await box('.artist-bio');
    const text = await box('.artist-bio p');
    expect(photo.x).toBeCloseTo(lead.x);
    expect(photo.width / photo.height).toBeCloseTo(.8);
    expect(bio.x + bio.width).toBeCloseTo(lead.x + lead.width, 1);
    expect(text.width).toBeLessThanOrEqual(464);
    if (width <= 1140) {
      await expect(page.locator('.concierge-launch')).toBeHidden();
      await expect(page.locator('.mobile-menu .planner-link')).toHaveText('Create an Itinerary');
    } else {
      await expect(page.locator('.concierge-launch')).toBeVisible();
    }
    if (width <= 700) {
      expect(photo.width).toBeCloseTo(bio.width);
      expect(photo.y + photo.height).toBeCloseTo(bio.y);
    } else {
      expect(photo.x + photo.width).toBeCloseTo(bio.x);
      expect(photo.y).toBeCloseTo(bio.y);
    }
  }
});

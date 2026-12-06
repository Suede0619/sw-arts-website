import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { createCatalog } from '../production/site.mjs';

const places = JSON.parse(readFileSync(new URL('../production/content/places.json', import.meta.url)));
const catalog = createCatalog(places, {});
const cities = ['taos', 'santa-fe'];

for (const city of cities) {
  test(`${city} gallery spotlight rotates at New Mexico midnight without JavaScript`, async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    try {
      const page = await context.newPage();
      const path = `/${city}/galleries`;
      const galleries = places.filter(place => place.city === city && place.category === 'gallery');
      let now = new Date('2026-11-01T05:59:59Z');
      const getSpotlight = (date) => {
        const { status, html } = catalog.render(path, [], { now: date });
        expect(status).toBe(200);
        return html.match(/class="spotlight-copy".*?href="([^"]+)"/)?.[1];
      };

      await page.route('https://gallery.test/**', async (route) => {
        if (route.request().isNavigationRequest()) {
          await route.fulfill({ contentType: 'text/html', body: catalog.render(path, [], { now }).html });
        } else {
          await route.abort();
        }
      });

      await page.goto('https://gallery.test' + path);
      const spotlight = page.locator('.gallery-spotlight');
      const link = spotlight.getByRole('link', { name: 'Explore the gallery' });
      const first = await link.getAttribute('href');
      await expect(spotlight.locator('img')).toHaveAttribute('fetchpriority', 'high');
      await expect(page.locator('.production-gallery-row')).toHaveCount(galleries.length);

      now = new Date('2026-11-01T06:00:00Z');
      await page.reload();
      const second = await link.getAttribute('href');
      expect(second).not.toBe(first);
      expect(getSpotlight(new Date('2026-11-02T06:59:59Z'))).toBe(second);

      const cycle = galleries.map((_, index) => getSpotlight(new Date(Date.UTC(2026, 10, 1 + index, 18))));
      expect(new Set(cycle)).toEqual(new Set(galleries.map(({ id }) => path + '/' + id)));
      expect(getSpotlight(new Date(Date.UTC(2026, 10, 1 + galleries.length, 18)))).toBe(cycle[0]);
    } finally {
      await context.close();
    }
  });
}

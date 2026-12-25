import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { createCatalog } from '../production/site.mjs';

const catalog = createCatalog([], { css: '/styles.css', script: '/interactions.mjs', icon: '/icon.svg' });
const categories = ['Landscape', 'Abstraction', 'Ceramics', 'Portraits', 'Sculpture', 'Still Life', 'Photography', 'Textiles', 'Jewelry'];
const work = (id, title, categories, tags) => ({ id, title, categories, tags, images: [{ id }] });
const artists = [
  { slug: 'studio', name: 'Studio', city: 'Taos', bio: '', works: [
    work('rain', 'Rain', ['landscape', 'abstraction'], ['blue', 'Oil', ' oil ', 'sky']),
    work('cliffs', 'Cliffs', ['landscape'], ['watercolor', 'clay & sand', 'cañon']),
    work('vase', 'Vase', ['ceramics'], []),
    work('archive', 'Archive'),
    { ...work('sold', 'Sold work', ['landscape'], ['sold-tag']), availability: 'sold' },
    { ...work('missing', 'Missing image', ['landscape'], ['missing-tag']), images: [] },
  ] },
  { slug: 'studio-two', name: 'Studio Two', city: 'Santa Fe', bio: '', works: [
    work('hills', 'Hills', ['landscape'], ['yellow']),
  ] },
];

test('all nine categories use published, city-specific, available artwork assignments', () => {
  for (const city of ['taos', 'santa-fe']) {
    const main = catalog.render('/' + city + '/art', artists);
    for (const name of categories) {
      const path = '/' + city + '/art/' + name.toLowerCase().replace(' ', '-');
      expect(main.html).toContain(`href="${path}">${name}</a>`);
      expect(catalog.usesPublications(path)).toBe(true);
      const result = catalog.render(path, artists);
      expect(result.status).toBe(200);
      expect(result.html).toContain(`<h1>${name}</h1>`);
      expect(result.html).toContain('name="tag"');
    }
  }
  const landscape = catalog.render('/taos/art/landscape', artists).html;
  expect(landscape).toContain('/taos/artists/studio/rain');
  expect(landscape).toContain('/taos/artists/studio/cliffs');
  expect(landscape).not.toMatch(/Archive|Vase|sold-tag|missing-tag|yellow|Hills/);
  expect(catalog.render('/taos/art/abstraction', artists).html).toContain('/taos/artists/studio/rain');
  expect(catalog.render('/taos/art', artists).html).toContain('/taos/artists/studio/archive');
  expect(catalog.render('/taos/art/ceramics', artists).html).toContain('name="tag" disabled');
  expect(catalog.render('/taos/art/jewelry', artists).html).toContain('Browse all works');
  for (const path of ['/taos/art/constructor', '/taos/art/other', '/taos/art/landscape/extra']) {
    expect(catalog.render(path, artists).status).toBe(404);
  }
});

test('shared tag links match exact tags and offer recovery after a tag disappears', () => {
  const filtered = tag => catalog.render('/taos/art/landscape', artists, { query: new URLSearchParams({ tag }) }).html;
  expect(filtered('  OIL ')).toContain('value="oil" selected');
  expect(filtered('oil')).not.toContain('/taos/artists/studio/cliffs');
  expect(filtered('clay & sand')).toContain('value="clay &amp; sand" selected');
  expect(filtered('clay & sand')).not.toContain('/taos/artists/studio/rain');
  expect(filtered('can\u0303on')).toContain('value="cañon" selected');
  expect(filtered('water')).toContain('Clear filter');
  expect(filtered('<script>alert(1)</script>')).not.toContain('alert(1)');
});

async function serveCatalog(page) {
  const styles = await Promise.all(['dist/styles.css', 'production/art-categories.css', 'production/layout.css'].map(file => readFile(file, 'utf8')));
  await page.route('https://catalog.test/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/styles.css') return route.fulfill({ contentType: 'text/css', body: styles.join('\n') });
    if (url.pathname === '/interactions.mjs') return route.fulfill({ contentType: 'text/javascript', path: 'production/interactions.mjs' });
    if (!route.request().isNavigationRequest()) return route.abort();
    const { html, status } = catalog.render(url.pathname, artists, { query: url.searchParams });
    return route.fulfill({ contentType: 'text/html', body: html, status });
  });
}

test('visitors can narrow a category, save, clear the filter, follow the artwork and switch cities', async ({ page }) => {
  await serveCatalog(page);
  await page.goto('https://catalog.test/taos/art');
  const navigation = page.getByRole('navigation', { name: 'Art categories' });
  await expect(navigation.getByRole('link')).toHaveText(categories);
  await page.getByRole('searchbox').fill('watercolor');
  await expect(page.locator('.art-card:visible h3')).toHaveText(['Cliffs']);
  await navigation.getByText('Landscape').click();
  await expect(page.locator('.art-card h3')).toHaveText(['Cliffs', 'Rain']);
  await expect(page.locator('#art-tag option')).toHaveText(['All tags', 'blue', 'cañon', 'clay & sand', 'oil', 'sky', 'watercolor']);
  const dropdown = page.getByLabel('Filter by tag');
  await dropdown.selectOption('oil');
  await expect(page).toHaveURL(/\/taos\/art\/landscape\?tag=oil$/);
  await expect(page.locator('.art-card h3')).toHaveText(['Rain']);
  await page.goBack();
  await expect(dropdown).toHaveValue('');
  await expect(page.locator('.art-card h3')).toHaveText(['Cliffs', 'Rain']);
  await page.goForward();
  await expect(dropdown).toHaveValue('oil');
  await page.getByRole('button', { name: /Save Rain/ }).click();
  await expect(page.getByRole('button', { name: /Remove Rain/ })).toHaveAttribute('aria-pressed', 'true');
  await dropdown.selectOption('');
  await expect(page).toHaveURL(/\/taos\/art\/landscape$/);
  await expect(page.getByRole('button', { name: /Remove Rain/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('heading', { name: 'Rain' }).getByRole('link').click();
  await expect(navigation.getByRole('link')).toHaveText(['Landscape', 'Abstraction']);
  await navigation.getByText('Landscape').click();
  await page.locator('.region-button').click();
  await page.getByRole('navigation', { name: 'Choose a city' }).getByText('Santa Fe').click();
  await expect(page).toHaveURL(/\/santa-fe\/art\/landscape$/);
  await expect(page.locator('.art-card h3')).toHaveText(['Hills']);
  for (const width of [1440, 768, 320]) {
    await page.setViewportSize({ width, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the tag form still opens shareable results and offers a reset', async ({ page }) => {
    await serveCatalog(page);
    await page.goto('https://catalog.test/taos/art/landscape');
    await page.getByLabel('Filter by tag').selectOption('clay & sand');
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page).toHaveURL(/\/taos\/art\/landscape\?tag=clay\+%26\+sand$/);
    await expect(page.locator('.art-card h3')).toHaveText(['Cliffs']);
    await page.getByLabel('Filter by tag').selectOption('');
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page.locator('.art-card h3')).toHaveText(['Cliffs', 'Rain']);
  });
});

test('directory search works without accents and recovers from no matches by keyboard', async ({ page }) => {
  await serveCatalog(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('https://catalog.test/taos/art');
  const search = page.getByRole('searchbox');
  const cards = page.locator('.art-card:visible');
  const count = await cards.count();
  await search.fill(' CANON ');
  await expect(cards.locator('h3')).toHaveText(['Cliffs']);
  await cards.getByRole('button', { name: /Save Cliffs/ }).click();
  await expect(cards.getByRole('button', { name: /Remove Cliffs/ })).toHaveAttribute('aria-pressed', 'true');
  await search.fill('no such work');
  await expect(cards).toHaveCount(0);
  const clear = page.getByRole('button', { name: 'Clear search' });
  await clear.focus();
  await clear.press('Enter');
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('');
  await expect(cards).toHaveCount(count);
  await expect(page.locator('[data-save][aria-pressed=true]')).toHaveCount(1);
});

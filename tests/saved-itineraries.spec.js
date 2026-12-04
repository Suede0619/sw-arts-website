import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createCatalog } from '../production/site.mjs';
import places from '../production/content/places.json' with { type: 'json' };

test('a visitor can save, reopen and remove a Taos itinerary on this device', async ({ page }) => {
  const catalog = createCatalog(places, { script: '/test-production.mjs', css: '/test-production.css' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/plan', route => route.fulfill({ contentType: 'text/html', body: catalog.render('/plan').html }));
  await page.route('**/test-production.mjs', async route => route.fulfill({
    contentType: 'text/javascript', body: await readFile(new URL('../production/interactions.mjs', import.meta.url), 'utf8'),
  }));
  await page.route('**/test-production.css', async route => route.fulfill({
    contentType: 'text/css', body: (await readFile(new URL('../dist/styles.css', import.meta.url), 'utf8')) +
      (await readFile(new URL('../production/layout.css', import.meta.url), 'utf8')),
  }));
  let plannerRequests = 0;
  await page.route('**/api/itinerary', route => {
    plannerRequests++;
    const input = route.request().postDataJSON();
    const swap = input.avoid.length > 0;
    return route.fulfill({ json: {
      mode: 'suggested', origin: 'Taos Plaza', note: 'Check hours before leaving.',
      stops: [{ id: swap ? 'second' : 'first', time: '10:00', endTime: '11:00',
        name: swap ? 'Second gallery' : 'First gallery', source: 'https://example.test/venue' }],
    } });
  });
  await page.goto('/plan');
  await page.getByLabel('Other preferences').fill('Private test preference');
  await page.getByRole('button', { name: 'Make my itinerary' }).click();
  await page.getByRole('button', { name: 'Swap First gallery' }).click();
  await expect(page.locator('#plan-result')).toContainText('Second gallery');
  await page.getByLabel('Name this itinerary').fill('My art walk');
  await page.getByRole('button', { name: 'Save itinerary' }).click();
  await expect(page.getByRole('button', { name: 'Itinerary saved' })).toBeDisabled();
  expect(await page.evaluate(() => localStorage.getItem('asw-itineraries-v1'))).not.toContain('Private test preference');
  await page.reload();
  await page.getByRole('button', { name: 'Open plan: My art walk' }).click();
  await expect(page.getByRole('heading', { name: 'My art walk' })).toBeVisible();
  await expect(page.locator('#plan-result')).toContainText('Hours and access may have changed');
  await expect(page.locator('#plan-result')).toContainText('Second gallery');
  await expect(page.getByRole('button', { name: 'Swap Second gallery' })).toHaveCount(0);
  expect(plannerRequests).toBe(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Remove plan: My art walk' }).click();
  await expect(page.getByRole('heading', { name: 'Saved itineraries' })).toBeFocused();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Open plan: My art walk' })).toHaveCount(0);
});

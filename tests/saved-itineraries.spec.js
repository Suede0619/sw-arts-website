import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createCatalog } from '../production/site.mjs';
import places from '../production/content/places.json' with { type: 'json' };

test('a visitor can save, reopen and remove a Taos route on this device', async ({ page }) => {
  const catalog = createCatalog(places, { script: '/test-production.mjs', css: '/test-production.css' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/routes', route => route.fulfill({ contentType: 'text/html', body: catalog.render('/routes').html }));
  await page.route('**/test-production.mjs', async route => route.fulfill({
    contentType: 'text/javascript', body: await readFile(new URL('../production/interactions.mjs', import.meta.url), 'utf8'),
  }));
  await page.route('**/time-labels.mjs', route => route.fulfill({
    contentType: 'text/javascript', path: 'production/time-labels.mjs',
  }));
  await page.route('**/test-production.css', async route => route.fulfill({
    contentType: 'text/css', body: (await readFile(new URL('../dist/styles.css', import.meta.url), 'utf8')) +
      (await readFile(new URL('../production/layout.css', import.meta.url), 'utf8')),
  }));
  let plannerRequests = 0;
  await page.route('**/api/routes', route => {
    plannerRequests++;
    const input = route.request().postDataJSON();
    const swap = input.avoid.length > 0;
    return route.fulfill({ json: {
      mode: 'suggested', origin: 'Ledoux Street', note: 'Check hours before leaving.',
      stops: [{ id: swap ? 'second' : 'first', time: '10:00', endTime: '11:00',
        name: swap ? 'Second gallery' : 'First gallery', source: 'https://example.test/venue' },
        ...Array.from({ length: 7 }, (_, index) => ({
          id: 'stop-' + index, time: (11 + index) + ':00', name: 'Visit ' + (index + 2),
        }))],
    } });
  });
  await page.goto('/routes');
  await expect(page.getByLabel('Starting point')).toHaveValue('ledoux');
  await page.getByLabel('Other preferences').fill('Private test preference');
  await page.getByRole('button', { name: 'Make my route' }).click();
  await expect(page.locator('#plan-result')).toContainText('10:00 a.m. – 11:00 a.m. · First gallery');
  await expect(page.locator('#plan-result')).toContainText('1:00 p.m. · Visit 4');
  await page.getByRole('button', { name: 'Swap First gallery' }).click();
  await expect(page.locator('#plan-result')).toContainText('Second gallery');
  await page.getByLabel('Name this route').fill('My art walk');
  await page.getByRole('button', { name: 'Save route' }).click();
  await expect(page.getByRole('button', { name: 'Route saved' })).toBeDisabled();
  expect(await page.evaluate(() => localStorage.getItem('asw-itineraries-v1'))).not.toContain('Private test preference');
  await expect(page.locator('#saved-itineraries')).toContainText('8 stops');
  await page.reload();
  await page.getByRole('button', { name: 'Open route: My art walk' }).click();
  await expect(page.getByRole('heading', { name: 'My art walk' })).toBeVisible();
  await expect(page.locator('#plan-result')).toContainText('Hours and access may have changed');
  await expect(page.locator('#plan-result')).toContainText('Second gallery');
  await expect(page.getByRole('button', { name: 'Swap Second gallery' })).toHaveCount(0);
  await expect(page.locator('#plan-result li')).toHaveCount(8);
  await expect(page.locator('#plan-result li').last()).toContainText('Visit 8');
  expect(plannerRequests).toBe(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Remove route: My art walk' }).click();
  await expect(page.getByRole('heading', { name: 'Saved routes' })).toBeFocused();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Open route: My art walk' })).toHaveCount(0);
});

import { test, expect } from '@playwright/test';

test('opening a rehearsal link keeps the phone guide and its filled form in place', async ({ page, context }) => {
  const site = 'https://artsouthwest-mvp1-rehearsal.onrender.com/taos';
  // Keep the rehearsal server and any services behind it out of CI.
  await context.route(site, route => route.fulfill({ contentType: 'text/html', body: 'Taos' }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('team-review/09-spark-design.html');
  const guide = page.url();
  const [form] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('link', { name: 'Open fillable form' }).click()
  ]);
  const name = form.locator('#paper input[type=text]').first();
  await name.fill('Browser test');
  await form.locator('#next').click();
  for (const source of [page, form]) {
    const link = source.locator('a[href="' + site + '"]').first();
    await expect(link).toHaveAttribute('target', '_blank');
    const [tab] = await Promise.all([context.waitForEvent('page'), link.click()]);
    await expect(tab).toHaveURL(site);
    expect(await tab.evaluate(() => window.opener === null)).toBe(true);
    await tab.close();
  }
  await expect(page).toHaveURL(guide);
  await expect(form.locator('#page')).toHaveValue('2');
  await form.locator('#prev').click();
  await expect(name).toHaveValue('Browser test');
});

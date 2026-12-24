import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { createCatalog } from '../production/site.mjs';

// Serve source modules, including simulated failures, entirely inside Playwright.
const source = file => readFileSync(new URL('../production/' + file, import.meta.url));
const css = ['../dist/styles.css', 'layout.css', 'visit.css', 'discovery.css', 'patron-routes.css', 'spark.css']
  .map(source).join('\n');
const places = ['First', 'Second'].map((name, index) => ({
  name, id: name.toLowerCase(), category: 'gallery', city: 'taos', locality: 'Taos',
  image: { src:'assets/gallery.webp', alt:'Gallery' }, visitContact: { address: (index + 1) + ' Test Lane, Taos, NM' },
}));
const hrefs = places.map(place => '/taos/galleries/' + place.id);
const catalog = createCatalog(places, { css: '/styles.css', script: '/interactions.mjs', visitScript: '/visit.mjs' });
const base = 'https://journey.test:4898';
const byName = (page, name) => page.getByRole('button', { name, exact: true });

async function preview(page, { user = true, state = {}, intercept = () => {} } = {}) {
  const service = { user: user ? { id: 'example' } : null, state, version: 1 };
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (url.origin !== base) return route.abort();
    if (path.startsWith('/assets/')) return route.abort();
    if (path === '/styles.css') return route.fulfill({ contentType:'text/css', body: css });
    if (/^\/[a-z-]+\.mjs$/.test(path)) return route.fulfill({ contentType:'text/javascript', body:source(path.slice(1)) });
    if (path.startsWith('/api/')) {
      const endpoint = path.replace('/api/visit-app/', '');
      const result = await intercept(endpoint, request.method());
      if (result) return route.fulfill(result);
      if (endpoint === 'sign-out') service.user = null;
      if (endpoint === 'state' && request.method() === 'PUT') {
        service.state = request.postDataJSON().state;
        service.version++;
      }
      const json = {
        session: { user:service.user, signInAvailable:true }, state:{ state:service.state, version:service.version },
        works:{ mine:[], others:[] }, offers:[], 'sign-out':{},
      }[endpoint];
      return json ? route.fulfill({ json }) : route.abort();
    }
    const { status, html } = catalog.render(path, [], { mobileVisit:true, query:url.searchParams });
    return route.fulfill({ status, contentType:'text/html', body:html });
  });
  return service;
}

const failure = { status:503, json:{ message:'Service unavailable.' } };

test('a collector can retry initial loading and refresh after an interruption', async ({ page }) => {
  let fail = true;
  await preview(page, { intercept: endpoint => endpoint === 'works' && fail ? failure : null });
  await page.goto(base + '/saved#collection');
  await expect(page.getByText('Service unavailable.')).toBeVisible();
  await expect(page.getByText('Loading your collection…')).toHaveCount(0);
  fail = false;
  await byName(page,'Try again').click();
  await byName(page,'Other collectors').click();
  await expect(byName(page,'Refresh')).toBeVisible();
  fail = true;
  await byName(page,'Refresh').click();
  await expect(page.locator('.visit-status')).toHaveText('Service unavailable.');
  await expect(byName(page,'Refresh')).toBeEnabled();
  fail = false;
  await byName(page,'Refresh').click();
  await expect(page.locator('.visit-status')).not.toHaveText('Service unavailable.');
});

test('returning from the catalog updates the guest deck along with its count', async ({ page }) => {
  await preview(page, { user:false });
  await page.goto(base + '/discover?tab=galleries');
  await expect(page.locator('.visit-card h2')).toHaveText('First');
  await page.evaluate(href => {
    localStorage.setItem('asw-saved-v2',JSON.stringify([{ href, title:'First' }]));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted:true }));
  }, hrefs[0]);
  await expect(page.locator('#plan-count')).toHaveText('1');
  await expect(page.locator('.visit-card h2')).toHaveText('Second');
  await expect(byName(page, 'Saved 1')).toBeVisible();
});

test('a failed length change restores the saved value and keyboard edits keep focus in the builder', async ({ page }) => {
  const day = '2031-01-15';
  const trip = { id:'manual', name:'Gallery day', stops:hrefs.map(href => ({ href, day, duration:30 })) };
  let fail = true;
  await preview(page, { state:{ trips:[trip] }, intercept:(key, method) => key === 'state' && method === 'PUT' && fail ? failure : null });
  await page.goto(base + '/saved#routes');
  await page.getByRole('link', {name:'Add stops'}).click();
  const control = page.getByLabel('Visit length for First');
  await control.selectOption('60');
  await expect(page.locator('.visit-status')).toHaveText('Service unavailable.');
  await expect(control).toHaveValue('30');
  fail = false;
  await control.selectOption('60');
  await expect(page.locator('.visit-status')).toHaveText('Visit length updated.');
  await expect(control).toHaveValue('60');
  await expect(page.locator('.route-builder [data-route-stop="0"]')).toBeFocused();
  await byName(page,'Move down').first().press('Enter');
  await expect(page.locator('.route-builder [data-route-stop="1"]')).toHaveText(/First/);
  await expect(page.locator('.route-builder [data-route-stop="1"]')).toBeFocused();
});

test('a late offer reply stays closed after signing out', async ({ page }) => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await preview(page, { intercept: async key => {
    if (key === 'offers') return {json:[{ id:'offer', title:'Workshop', state:'open' }]};
    if (key === 'offers/offer/messages') {
      await gate;
      return {json:[{ message:'Example conversation' }]};
    }
  }});
  await page.goto(base + '/saved#collection');
  await byName(page,'Offers').click();
  const waiting = page.waitForRequest('**/offers/offer/messages');
  await byName(page,'Open offer for Workshop').click();
  await waiting;
  await byName(page,'Sign out').click();
  await expect(page.locator('.visit-status')).toHaveText('Signed out.');
  const response = page.waitForResponse('**/offers/offer/messages');
  release();
  await (await response).finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(page.locator('dialog')).not.toBeVisible();
  await expect(page.getByText(/Example conversation/)).toHaveCount(0);
});

test('a delayed account refresh cannot restore private preferences and saves after sign-out', async ({ page }) => {
  let delay = false, release;
  const gate = new Promise(resolve => { release = resolve; });
  const state = { profile:{ name:'Test member' }, decisions:{ [hrefs[0]]:'saved' } };
  await preview(page, { state, intercept: async key => {
    if (key === 'state' && delay) {
      await gate;
      return { json:{ version:1, state } };
    }
  }});
  await page.goto(base + '/saved#account');
  await expect(page.getByText('Signed in as Test member')).toBeVisible();
  delay = true;
  const waiting = page.waitForRequest('**/visit-app/state');
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted:true })));
  await waiting;
  await byName(page,'Sign out').click();
  await expect(page.locator('.visit-status')).toHaveText('Signed out.');
  const response = page.waitForResponse('**/visit-app/state');
  release();
  await (await response).finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(page.locator('#plan-count')).toHaveText('0');
  await expect(page.getByLabel('Preferred name')).toHaveValue('');
});

for (const method of ['GET', 'PUT']) {
  test('a late catalog ' + method + ' cannot restore a signed-out viewer’s bookmarks', async ({ page }) => {
    let delay = false, release;
    const gate = new Promise(resolve => { release = resolve; });
    const state = { decisions:method === 'PUT' ? {} : { [hrefs[0]]:'saved' } };
    const service = await preview(page, { state, intercept:async (key, verb) => {
      if (key === 'state' && delay && method === verb) {
        await gate;
        return { json:{ state, version:2 } };
      }
    }});
    const restore = () => page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted:true })));
    const initial = page.waitForResponse('**/visit-app/state');
    await page.goto(base + '/taos/galleries');
    await (await initial).finished();
    await expect(page.locator('#plan-count')).toHaveText(method === 'PUT' ? '0' : '1');
    delay = true;
    const waiting = page.waitForRequest(req => req.url().endsWith('/visit-app/state') && req.method() === method);
    if (method === 'GET') await restore();
    else await page.locator('[data-save]').first().click();
    await waiting;
    service.user = null;
    const session = page.waitForResponse('**/visit-app/session');
    await restore();
    await (await session).finished();
    await expect(page.locator('#plan-count')).toHaveText('0');
    const response = page.waitForResponse('**/visit-app/state');
    release();
    await (await response).finished();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(page.locator('#plan-count')).toHaveText('0');
    await expect(page.locator('#toast')).not.toHaveText('Saved to your account.');
  });
}

import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { createCatalog } from '../production/site.mjs';

// Serve source modules, including simulated failures, entirely inside Playwright.
const source = file => readFileSync(new URL('../production/' + file, import.meta.url));
const css = ['../dist/styles.css', 'layout.css', 'visit.css', 'discovery.css', 'patron-routes.css', 'spark.css']
  .map(source).join('\n');
const places = ['First', 'Second'].map((name, index) => ({
  name, description:'Exhibition space', id: name.toLowerCase(), category: 'gallery', city: 'taos', locality: 'Taos',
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

test('My Collection aligns artwork controls and keeps Refresh in place across tabs', async ({ page }) => {
  const mine = [{ id:'study', title:'Study', artist:'Example', visibility:'private' }];
  await preview(page, { intercept: key => key === 'works' ? { json:{ mine, others:[] } } : null });
  await page.goto(base + '/saved#collection');
  const tabs = page.getByRole('navigation', { name:'Collection sections' });
  const filter = page.getByLabel('Filter collection');
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height:900 });
    await byName(page,'My art').click();
    const add = await byName(page,'Add artwork').boundingBox();
    const select = await filter.boundingBox();
    expect(select.y).toBe(add.y);
    expect(select.height).toBe(add.height);
    expect(select.x).toBeGreaterThan(add.x + add.width);
    const gaps = [];
    for (const tab of ['Other collectors', 'Offers']) {
      await byName(page,tab).click();
      const nav = await tabs.boundingBox();
      const refresh = await byName(page,'Refresh').boundingBox();
      gaps.push(refresh.y - nav.y - nav.height);
    }
    expect(gaps).toEqual([12, 12]);
  }
});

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
  const heading=page.locator('.visit-card h2');
  const title=await heading.innerText();
  const index=places.findIndex(place=>place.name===title);
  expect(index).toBeGreaterThanOrEqual(0);
  await page.evaluate(saved => {
    localStorage.setItem('asw-saved-v2',JSON.stringify([saved]));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted:true }));
  }, {href:hrefs[index],title});
  await expect(heading).toHaveText(places[1-index].name);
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
  await expect(page.getByLabel('Preferred name')).toHaveValue('');
  await page.locator('.patron-nav').getByText('Saved', { exact:true }).click();
  await expect(page.locator('[data-saved-object]')).toHaveCount(0);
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
    const saved = page.locator('[data-save][aria-pressed="true"]');
    // One saved gallery can appear in both the spotlight and the directory.
    if (method === 'PUT') await expect(saved).toHaveCount(0);
    else await expect.poll(() => saved.evaluateAll(buttons =>
      [...new Set(buttons.map(button => button.dataset.save))])).toEqual([hrefs[0]]);
    delay = true;
    const waiting = page.waitForRequest(req => req.url().endsWith('/visit-app/state') && req.method() === method);
    if (method === 'GET') await restore();
    else await page.locator('[data-save]').first().click();
    await waiting;
    service.user = null;
    const session = page.waitForResponse('**/visit-app/session');
    await restore();
    await (await session).finished();
    await expect(saved).toHaveCount(0);
    const response = page.waitForResponse('**/visit-app/state');
    release();
    await (await response).finished();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(saved).toHaveCount(0);
    await expect(page.locator('#toast')).not.toHaveText('Saved to your account.');
  });
}

test('each click offers all routes and Spark keeps scheduled visits, added stops, directions and sharing', async ({page})=>{
  const day='2031-05-10';
  const plans=[{id:'spark',name:'Morning',input:{date:day,city:'taos',start:'plaza',startTime:'10:00',hours:'2',transport:'walk',interest:'art'},
    plan:{origin:'Taos Plaza',stops:[{href:hrefs[0],name:'First',street:'1 Test Lane',time:'10:00',endTime:'10:30',duration:30}]}}];
  const trips=[{id:'manual',name:'Morning',stops:[]}];
  const service=await preview(page,{state:{plans,trips}});
  await page.setViewportSize({width:360,height:760});
  await page.goto(base+'/taos/galleries/second');
  await page.locator('.inline-route').first().click();
  const dialog=page.getByRole('dialog');
  const picker=dialog.getByRole('combobox',{name:'Route',exact:true});
  await expect(picker.locator('option')).toHaveText(['New route','Morning','Morning · Spark']);
  await picker.selectOption('spark');
  await expect(dialog.getByLabel('Visit date')).toHaveValue(day);
  await expect(dialog.getByLabel('Route name')).toBeHidden();
  expect(service.version).toBe(1);
  await byName(dialog,'Add stop').click();
  await expect(dialog).toContainText('Added to Morning');
  expect(service.state.trips).toEqual(trips);
  expect(service.state.plans[0].plan).toEqual(plans[0].plan);
  expect(service.state.plans[0].extraStops).toEqual([{href:hrefs[1],day,duration:60}]);
  await dialog.getByRole('link',{name:'My Routes'}).click();
  await page.reload();
  const route=page.locator('[data-route-id="spark"]');
  await route.locator('.route-toggle').click();
  await expect(route.locator('li')).toHaveCount(2);
  await expect(route).toContainText('Added stop · confirm timing');
  await byName(route,'View map').click();
  const directions=route.getByRole('link',{name:'Open in Google Maps'});
  expect(new URL(await directions.getAttribute('href')).searchParams.get('destination')).toContain('2 Test Lane');
  await byName(route,'Share').click();
  await expect(dialog).toContainText(/First[\s\S]*Second/);
  await page.keyboard.press('Escape');
  await byName(route,'Open in Spark').click();
  await expect(page.locator('.route-additions')).toContainText('Second');
  await byName(page,'Update route').click();
  await expect(route).toBeVisible();
  expect(service.state.plans[0].extraStops).toHaveLength(1);
  await page.goto(base+'/routes?city=taos&stop='+encodeURIComponent(hrefs[0]));
  await picker.selectOption('spark');
  await expect(dialog).toContainText('already on that day');
  await byName(dialog,'Add stop').click();
  await expect(picker).toBeVisible();
  expect(service.version).toBe(3);
  await picker.selectOption('manual');
  await byName(dialog,'Add stop').click();
  await dialog.getByRole('link',{name:'My Routes'}).click();
  await route.locator('.route-toggle').click();
  await byName(route,'Remove stop').click();
  await expect(route.locator('li')).toHaveCount(1);
  expect(service.state.plans[0].extraStops).toEqual([]);
  expect(service.state.trips[0].stops).toHaveLength(1);
  expect(service.state.decisions[hrefs[1]]).toBe('saved');
});

test('the picker waits for account routes and a conflicting update keeps both additions',async({page})=>{
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  const trip={id:'existing',name:'A long route name '.repeat(6),stops:[]};
  const day='2031-05-10';
  let conflict=true;
  const service=await preview(page,{state:{trips:[trip]},intercept:async (key,method)=>{
    if(key!=='state')return;
    if(method==='GET')await gate;
    if(method==='PUT' && conflict){
      conflict=false;
      service.state.trips[0].stops.push({day,href:hrefs[0],duration:60});
      return {status:409,json:{message:'Changed'}};
    }
  }});
  await page.setViewportSize({width:320,height:700});
  await page.goto(base+'/routes?city=taos&stop='+encodeURIComponent(hrefs[1]));
  const dialog=page.getByRole('dialog');
  await expect(dialog).toBeHidden();
  release();
  const picker=dialog.getByRole('combobox',{name:'Route',exact:true});
  await picker.selectOption('existing');
  await dialog.getByLabel('Visit date').fill(day);
  expect(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBeTruthy();
  await byName(dialog,'Add stop').click();
  await expect(dialog).toContainText('Added to');
  expect(service.state.trips[0].stops.map(stop=>stop.href)).toEqual(hrefs);
});

test('a route created in a second guest tab is available on the next click',async({page,context})=>{
  await preview(page,{user:false});
  await page.goto(base+'/routes?city=taos&stop='+encodeURIComponent(hrefs[0]));
  const dialog=page.getByRole('dialog');
  await byName(dialog,'Add stop').click();
  await byName(dialog,'Keep exploring').click();
  await page.goto(base+'/saved#saved');
  const icon=page.locator('[data-saved-object="'+hrefs[0]+'"] .inline-route');
  await expect(icon).toBeVisible();
  const other=await context.newPage();
  await preview(other,{user:false});
  await other.goto(base+'/routes?city=taos&stop='+encodeURIComponent(hrefs[1]));
  await other.getByRole('dialog').getByLabel('Route name').fill('Second tab');
  await byName(other.getByRole('dialog'),'Add stop').click();
  await byName(other,'Keep exploring').click();
  await other.close();
  await icon.click();
  const picker=dialog.getByRole('combobox',{name:'Route',exact:true});
  await expect(picker.locator('option')).toHaveCount(3);
  await dialog.getByLabel('Visit date').fill('2031-05-20');
  await picker.selectOption({label:'Second tab'});
  await expect(dialog.getByLabel('Visit date')).toHaveValue('2031-05-20');
  await byName(dialog,'Add stop').click();
  await expect(dialog).toContainText('Added to Second tab');
  const trips=await page.evaluate(()=>JSON.parse(localStorage.getItem('asw-visit-device-v1')).trips);
  expect(trips).toHaveLength(2);
  expect(trips[0].stops).toHaveLength(2);
});

import {readFileSync} from 'node:fs';
import {expect,test} from '@playwright/test';
import {createCatalog} from '../production/site.mjs';

const source = file=>readFileSync(new URL('../production/'+file,import.meta.url));
const css = ['../dist/styles.css','layout.css','visit.css','discovery.css','patron-routes.css'].map(source).join('\n');
const base = 'https://counts.test:4912';
const places = ['First','Second'].map(name=>({
  name,category:'gallery',city:'taos',locality:'Taos',description:'Exhibition space',id:name.toLowerCase(),
  visitContact:{address:'1 Test Lane'},image:{src:'assets/gallery.webp',alt:'Gallery'},
}));
const catalog = createCatalog(places,{css:'/styles.css',script:'/interactions.mjs',visitScript:'/visit.mjs'});
const first = '/taos/galleries/first';
const button = (target,name)=>target.getByRole('button',{name,exact:true});

async function preview(page,{user=null,fail=false,site=base}={}) {
  const batches=[], events=[], tags=[];
  await page.route('**/*',async route=>{
    const request=route.request();
    const url=new URL(request.url());
    const path=url.pathname;
    if (url.hostname==='www.googletagmanager.com') {
      tags.push(url.href);
      return route.fulfill({contentType:'text/javascript',body:'/* Local test stub */'});
    }
    if (url.origin!==site || path.startsWith('/assets/')) return route.abort();
    if (path==='/styles.css') return route.fulfill({contentType:'text/css',body:css});
    if (/^\/[a-z-]+\.mjs$/.test(path)) return route.fulfill({contentType:'text/javascript',body:source(path.slice(1))});
    if (path==='/api/analytics/events') {
      expect(request.headers()['x-intake-request']).toBe('1');
      expect(request.headers()['x-analytics-consent']).toBe('yes');
      expect(request.headers()['referer']).toBe(site+'/');
      expect(request.headers().cookie).toBeUndefined();
      const batch=request.postDataJSON();
      expect(batch.events.length).toBeLessThanOrEqual(30);
      batches.push(batch);
      events.push(...batch.events);
      return route.fulfill({json:{ok:true}});
    }
    if (path==='/api/visit-app/session') return route.fulfill({json:{user,signInAvailable:true}});
    if (path==='/api/visit-app/state') {
      if (fail && request.method()==='PUT') return route.fulfill({status:503,json:{message:'Unavailable'}});
      return route.fulfill({json:{version:1,state:{}}});
    }
    if (path.startsWith('/api/')) return route.abort();
    const {status,html}=catalog.render(path,[],{mobileVisit:true,query:url.searchParams});
    return route.fulfill({status,contentType:'text/html',body:path==='/taos/food' ?
      html.replace('</main>','<form><input type="email"></form></main>') : html});
  });
  const count = action=>events.filter(event=>event.action===action).length;
  return {tags,events,batches,count,wait:(action,total=1)=>expect.poll(()=>count(action)).toBe(total)};
}

test('optional aggregate statistics omit private fields and revocation clears all analytics IDs',async({page,context})=>{
  const {batches,events,wait}=await preview(page);
  await context.addCookies([{name:'session',value:'private-account',url:base}]);
  await page.setViewportSize({width:360,height:800});
  await page.goto(base+'/taos/galleries?token=private-token');
  // The rotating spotlight can also show this gallery.
  const save=page.locator('.gallery-row [data-save="'+first+'"]');
  await save.click();
  await expect(save).toHaveAttribute('aria-pressed','true');
  await button(page,'Privacy choices').click();
  expect(batches).toEqual([]);
  expect(await page.evaluate(()=>localStorage.getItem('asw-analytics-v1'))).toBeNull();
  await page.getByLabel('Country (optional)').selectOption('US');
  await page.getByLabel('US state (optional)').selectOption('NM');
  const dialog=page.locator('.privacy-dialog');
  expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await button(dialog,'Allow statistics').click();
  await save.click();
  await save.click();
  await page.locator('[data-catalog-filter]').fill('private-search');
  await page.locator('[data-catalog-filter]').blur();
  await wait('filter');
  await wait('save');
  await wait('unsave');
  expect(events).toContainEqual(expect.objectContaining({action:'impression',object:first}));
  await page.goto(base+first+'?order=private-order');
  await wait('detail');
  expect(events.find(e=>e.action==='detail')).toMatchObject({country:'US',region:'NM',device:'phone',object:first,source:'detail'});
  expect(new Set(batches.map(b=>b.session)).size).toBe(1);
  expect(new Set(batches.map(b=>b.visitor)).size).toBe(1);
  expect(new Set(events.map(e=>e.id)).size).toBe(events.length);
  expect(JSON.stringify(batches)).not.toContain('private-');
  await button(page,'Privacy choices').click();
  await button(page,'Turn off statistics').click();
  const total=batches.length;
  await page.reload();
  expect(await page.evaluate(()=>[localStorage.getItem('asw-analytics-v1'),sessionStorage.getItem('asw-analytics-session-v1')])).toEqual([null,null]);
  await expect(button(page,'Privacy choices')).toBeVisible();
  expect(batches).toHaveLength(total);
});

test('Discover records each real decision and route addition, excluding the picker, replay and route name',async({page})=>{
  const {events,batches,wait,count}=await preview(page);
  await page.goto(base+'/discover?tab=galleries');
  const card=page.locator('.visit-card');
  await expect(card).toBeVisible();
  const href=await card.getAttribute('data-listing');
  await button(page,'Privacy choices').click();
  await button(page,'Allow statistics').click();
  await card.scrollIntoViewIfNeeded();
  await wait('swipe_view');
  await button(card,'Pass').click();
  await button(page,'Passed 1').click();
  await button(page,'Return to deck').click();
  await expect(card).toHaveAttribute('data-listing',href);
  await wait('restore');
  await card.locator('.inline-route').click();
  const dialog=page.locator('.visit-dialog');
  await dialog.getByLabel('Route name').fill('private-route');
  expect(count('stop_add')).toBe(0);
  await button(dialog,'Add stop').click();
  await wait('route_save');
  await wait('stop_add');
  await page.reload();
  await wait('page_view',2);
  for (const action of ['pass','restore','save','stop_add']) {
    expect(events.filter(e=>e.action===action)).toEqual([expect.objectContaining({object:href,source:'discover'})]);
  }
  expect(JSON.stringify(batches)).not.toContain('private-');
});

test('failed writes never count as saves and browser privacy signals override previous consent',async({page})=>{
  const {events,batches,wait,count}=await preview(page,{user:{id:'private-user'},fail:true});
  await page.goto(base+first);
  await button(page,'Privacy choices').click();
  await button(page,'Allow statistics').click();
  await page.locator('[data-save]').first().click();
  await wait('detail');
  expect(count('save')).toBe(0);
  expect(JSON.stringify(events)).not.toContain('private-user');
  const total=batches.length;
  await page.addInitScript(()=>Object.defineProperty(navigator,'globalPrivacyControl',{value:true}));
  await page.reload();
  await button(page,'Privacy choices').click();
  await expect(page.locator('.privacy-dialog')).toContainText('privacy signal');
  await expect(button(page,'Allow statistics')).toHaveCount(0);
  expect(await page.evaluate(()=>localStorage.getItem('asw-analytics-v1'))).toBeNull();
  expect(batches).toHaveLength(total);
});

test('Tag Manager requires separate production consent and stops on withdrawal',async({page})=>{
  // Every request, including the production hostname, is served or denied here.
  const site='https://artsouthwest.com';
  const {tags}=await preview(page,{site});
  await page.goto(site+'/taos/galleries',{referer:site+'/saved?auth=private-token'});
  await button(page,'Privacy choices').click();
  await expect(page.locator('.privacy-dialog form')).toHaveCount(0);
  const google=page.getByLabel('Also allow Google Analytics');
  await expect(google).not.toBeChecked();
  await button(page,'Allow statistics').click();
  expect(tags).toEqual([]);
  await button(page,'Privacy choices').click();
  await google.check();
  await button(page,'Allow statistics').click();
  await expect.poll(()=>tags.length).toBe(1);
  expect(tags[0]).toBe('https://www.googletagmanager.com/gtm.js?id=GTM-PWTZVZSC');
  const layer=await page.evaluate(()=>window.dataLayer.map(item=>item.event?item:Array.from(item)));
  expect(layer).toEqual([
    ['consent','default',expect.objectContaining({analytics_storage:'denied',ad_storage:'denied'})],
    ['set',expect.objectContaining({page_location:site+'/taos/galleries',page_referrer:site,allow_google_signals:false})],
    ['consent','update',expect.objectContaining({analytics_storage:'granted',ad_user_data:'denied',ad_personalization:'denied',ad_storage:'denied'})],
    ['js',expect.anything()],
    expect.objectContaining({event:'gtm.js','gtm.start':expect.any(Number)}),
  ]);
  expect(JSON.stringify(layer)).not.toContain('private-');
  for(const path of ['/saved#collection','/routes','/discover','/taos/galleries?token=private-key','/taos/galleries#private-anchor','/taos/food']) {
    await page.goto(site+path);
    await expect(button(page,'Privacy choices')).toBeVisible();
    expect(await page.evaluate(()=>window.dataLayer)).toBeUndefined();
  }
  expect(tags).toHaveLength(1);
  await page.goto(site+first);
  await expect.poll(()=>tags.length).toBe(2);
  await page.evaluate(()=>{document.cookie='_ga=test; Path=/; Secure';});
  await button(page,'Privacy choices').click();
  await expect(google).toBeChecked();
  await google.uncheck();
  await button(page,'Allow statistics').click();
  expect(await page.evaluate(()=>window['ga-disable-G-1GWV720WCC'])).toBe(true);
  expect(await page.evaluate(()=>document.cookie)).not.toContain('_ga=');
  await page.reload();
  await expect(button(page,'Privacy choices')).toBeVisible();
  expect(tags).toHaveLength(2);
});

test('test origins never load Google, even with a copied preference',async({page})=>{
  const {tags,wait}=await preview(page);
  await page.addInitScript(()=>localStorage.setItem('asw-analytics-v1',JSON.stringify({
    visitor:crypto.randomUUID(),expires:Date.now()+86400000,google:true,
  })));
  await page.goto(base+first);
  await wait('detail');
  expect(tags).toEqual([]);
  await button(page,'Privacy choices').click();
  await expect(page.getByLabel('Also allow Google Analytics')).toHaveCount(0);
});

test('saved route changes count the stop once and exclude timing edits and private trip records',async({page})=>{
  const {events,batches,count,wait}=await preview(page);
  await page.goto(base+first);
  const dialog=page.locator('.visit-dialog');
  await button(page,'Privacy choices').click();
  await button(page,'Allow statistics').click();
  await page.goto(base+'/routes?city=taos&stop='+encodeURIComponent(first));
  await dialog.getByLabel('Route name').fill('private-trip');
  await button(dialog,'Add stop').click();
  await wait('route_save');
  await dialog.getByRole('link',{name:'My Routes'}).click();
  await page.locator('.route-toggle').first().click();
  await wait('route_reopen');
  await page.getByRole('link',{name:'Add stops'}).first().click();
  await page.getByLabel('Visit length for First').selectOption('30');
  await wait('route_update');
  await button(page,'Remove stop').first().click();
  await wait('stop_remove');
  expect(count('stop_add')).toBe(1);
  expect(count('unsave')).toBe(0);
  expect(events).toContainEqual(expect.objectContaining({action:'stop_remove',origin:'manual',object:first}));
  expect(JSON.stringify(batches)).not.toContain('private-');
});

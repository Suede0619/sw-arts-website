import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';

const root = new URL('../production-release/', import.meta.url);
let renderer;
test.describe.configure({mode:'serial'});
const exampleEvent = {
  id:'fictional-opening', city:'taos', kind:'opening', title:'Example opening',
  venue:'Example gallery', summary:'A fictional opening for testing the preview.',
  startDate:'2027-04-01', endDate:'2027-04-01', startTime:'15:00', endTime:'16:00', admission:'Free',
};

test.beforeAll(async()=>{
  execFileSync(process.execPath,['tools/build-production.mjs'],{stdio:'inherit'});
  renderer=(await import(new URL('catalog-renderer.mjs',root))).catalog;
});

async function preview(page) {
  await page.setViewportSize({width:375,height:815});
  await page.route('https://visit.test/**',async handler=>{
    const url=new URL(handler.request().url());
    const path=url.pathname;
    if (path.startsWith('/assets/')) {
      const file=await readFile(new URL('public'+path,root)).catch(()=>null);
      if(!file)return handler.fulfill({status:404});
      const contentType=path.endsWith('.css')?'text/css':path.endsWith('.mjs')?'text/javascript':'image/webp';
      return handler.fulfill({body:file,contentType});
    }
    if(path==='/api/visit-app/session')return handler.fulfill({json:{user:null,signInAvailable:false,demo:true}});
    if(path==='/api/itinerary') {
      const request=handler.request().postDataJSON();
      const all=[
        {id:'harwood',name:'Harwood Museum of Art',point:[36.405,-105.576],street:'238 Ledoux St',source:'https://harwoodmuseum.org/visit/'},
        {id:'wilder',name:'Wilder Nightingale Fine Art',point:[36.406,-105.572],street:'119-A Kit Carson Rd',source:'https://wnightingale.com/'},
      ];
      const chosen=all.filter(stop=>!request.avoid?.includes(stop.id)&&(!request.only||request.priority.includes(stop.id)))
        .sort((a,b)=>Number(b.id===request.first)-Number(a.id===request.first));
      return handler.fulfill({json:{mode:'suggested',note:'Fixture hours',origin:'Taos Plaza',originPoint:[36.407,-105.5734],
        stops:chosen.map((stop,index)=>({...stop,time:index?'13:00':'12:00',endTime:index?'13:30':'12:30',duration:30,
          travelMinutes:10,wait:0,reason:'Fixture visit',availability:'Fixture hours'})),map:'https://www.google.com/maps/dir/?api=1'}});
    }
    const result=renderer.render(path,[],{mobileVisit:true,mobileDemo:true,editorial:{week:[exampleEvent]},query:url.searchParams});
    return handler.fulfill({status:result.status,body:result.html,contentType:'text/html'});
  });
}

test('phone decks flip, pass by keyboard and return a card to the top',async({page})=>{
  await preview(page);
  await page.goto('https://visit.test/plan#now');
  const deck=page.locator('.visit-deck');
  await expect(deck.getByRole('heading',{name:'Example opening'})).toBeVisible();
  await deck.getByRole('button',{name:'See details'}).click();
  await expect(deck.getByText('2027-04-01 · 15:00 · 16:00')).toBeVisible();
  await expect(deck.getByText('Free',{exact:true})).toBeVisible();
  await deck.getByRole('button',{name:'Hide details'}).press('ArrowLeft');
  await deck.getByRole('button',{name:'Passed 1'}).click();
  await page.getByRole('button',{name:'Put back on top'}).click();
  await expect(deck.getByRole('heading',{name:'Example opening'})).toBeVisible();
  await deck.getByRole('button',{name:'Save',exact:true}).click();
  await page.getByRole('link',{name:'My collection'}).click();
  await page.getByRole('button',{name:'Saved',exact:true}).click();
  await expect(page.getByRole('button',{name:'Example opening'})).toBeVisible();
  expect(await page.locator('html').evaluate(node=>node.scrollWidth)).toBeLessThanOrEqual(375);
});

test('phone plan keeps the map and day tabs linked and reopens a named route',async({page})=>{
  await preview(page);
  await page.goto('https://visit.test/plan');
  await page.getByLabel('Visit date').fill('2027-04-01');
  await page.getByLabel('Start time').fill('12:00');
  await page.getByRole('button',{name:'Make my itinerary'}).click();
  await expect(page.getByRole('group',{name:'Schematic route with a starting point and numbered stops'})).toBeVisible();
  await page.getByRole('button',{name:'2. Wilder Nightingale Fine Art'}).click();
  await page.getByRole('button',{name:'Move to tomorrow'}).click();
  await expect(page.getByRole('button',{name:'Tomorrow',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'1. Wilder Nightingale Fine Art'}).click();
  await page.getByRole('button',{name:'Do it today'}).click();
  await expect(page.getByRole('button',{name:'Today',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.getByLabel('Name this itinerary').fill('Taos with a friend');
  await page.getByRole('button',{name:'Save itinerary',exact:true}).click();
  await page.getByRole('link',{name:'My collection'}).click();
  await page.reload();
  await page.getByRole('button',{name:'Saved',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Taos with a friend'})).toBeVisible();
  await page.getByRole('button',{name:'Open plan'}).click();
  await expect(page.getByRole('link',{name:'Open the route in Google Maps'})).toBeVisible();
});

test('concierge refines a typed plan and demo checkout records a fictional purchase',async({page})=>{
  await preview(page);
  await page.goto('https://visit.test/plan');
  await page.getByRole('button',{name:'Open concierge'}).click();
  await page.getByLabel('Read answers aloud').uncheck();
  await page.getByLabel('Ask the concierge').fill('Plan 2 hours for art from Taos Plaza at noon, 2027-04-01.');
  const request=page.waitForRequest(req=>req.url().endsWith('/api/itinerary'));
  await page.getByRole('button',{name:'Send',exact:true}).click();
  const input=(await request).postDataJSON();
  expect(input).toMatchObject({date:'2027-04-01',hours:'2',interest:'art',start:'plaza'});
  await expect(page.getByRole('log').getByText(/I found 2 stops/)).toBeVisible();
  await page.getByRole('button',{name:'Show itinerary'}).click();
  await page.getByRole('link',{name:'Art',exact:true}).click();
  await page.getByRole('button',{name:'See details'}).click();
  await page.getByRole('button',{name:'Demo checkout'}).click();
  await page.getByRole('button',{name:'Add demo purchase'}).click();
  await page.getByRole('link',{name:'My collection'}).click();
  await page.getByRole('button',{name:'Purchases',exact:true}).click();
  await expect(page.getByText(/High Desert Study.*Demo purchase/)).toBeVisible();
});

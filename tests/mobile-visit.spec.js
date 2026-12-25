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

async function preview(page,{published=[],artCheckout=false,mobileDemo=true,events=[exampleEvent],onPlan=()=>{}}={}) {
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
    if(path==='/api/routes') {
      const request=handler.request().postDataJSON();
      onPlan(request);
      const all=request.city==='santa-fe' ? [
        {id:'sf-art-museum',name:'New Mexico Museum of Art',point:[35.6881,-105.9392],street:'107 West Palace Ave',source:'https://www.nmartmuseum.dca.nm.gov/visit/'},
        {id:'sf-site',name:'SITE SANTA FE',point:[35.6814,-105.9497],street:'1606 Paseo de Peralta',source:'https://www.sitesantafe.org/en/plan-your-visit/'},
      ] : [
        {id:'harwood',name:'Harwood Museum of Art',point:[36.405,-105.576],street:'238 Ledoux St',source:'https://harwoodmuseum.org/visit/'},
        {id:'wilder',name:'Wilder Nightingale Fine Art',point:[36.406,-105.572],street:'119-A Kit Carson Rd',source:'https://wnightingale.com/'},
      ];
      const chosen=all.filter(stop=>!request.avoid?.includes(stop.id)&&(!request.only||request.priority.includes(stop.id)))
        .sort((a,b)=>Number(b.id===request.first)-Number(a.id===request.first));
      const santaFe=request.city==='santa-fe';
      return handler.fulfill({json:{mode:'suggested',note:'Fixture hours',origin:santaFe?'Santa Fe Plaza':'Ledoux Street',originPoint:santaFe?[35.6874,-105.9385]:[36.4054,-105.5761],
        stops:chosen.map((stop,index)=>({...stop,time:index?'13:00':'12:00',endTime:index?'13:30':'12:30',duration:30,
          travelMinutes:10,wait:0,reason:'Fixture visit',availability:'Fixture hours'})),map:'https://www.google.com/maps/dir/?api=1'}});
    }
    const result=renderer.render(path,published,{mobileVisit:true,mobileDemo,artCheckout,editorial:{week:events},query:url.searchParams});
    return handler.fulfill({status:result.status,body:result.html,contentType:'text/html'});
  });
}

async function openSaved(page) {
  const menu=page.locator('.mobile-menu summary');
  if(await menu.isVisible()) await menu.click();
  await page.getByRole('link',{name:'Plan Route',exact:true}).click();
  await page.locator('.home-planning').getByRole('link',{name:'Open Saved'}).click();
}

async function checkCardBookmark(card){
  const button=card.locator('.card-bottom [data-save]');
  await expect(button).toBeVisible();
  const frame=await card.boundingBox(), icon=await button.boundingBox();
  const inset=await card.evaluate(el=>{
    const css=getComputedStyle(el);
    return {right:parseFloat(css.paddingRight)+parseFloat(css.borderRightWidth),
      bottom:parseFloat(css.paddingBottom)+parseFloat(css.borderBottomWidth),border:css.borderWidth};
  });
  expect(Math.abs(frame.x+frame.width-inset.right-icon.x-icon.width)).toBeLessThan(1);
  expect(Math.abs(frame.y+frame.height-inset.bottom-icon.y-icon.height)).toBeLessThan(12);
  return {button,frame,icon,inset};
}

test('bookmarks stay at the lower right of artwork and homepage event cards',async({page})=>{
  const works=['Short title','A longer title that spans several lines in a narrow artwork grid'].map((title,i)=>({
    id:'work-'+i,title,medium:'Oil on linen',images:[{id:'picture-'+i}],categories:['landscape'],
    ...(i ? {} : {price:{amountMinor:125000,currency:'USD'}}),
  }));
  const artist={slug:'studio',city:'Taos',name:'Example Studio',bio:'Studio biography.',works};
  const event={...exampleEvent,startDate:'2099-01-01',endDate:'2099-01-01',image:'/assets/abstract-study-card.webp'};
  await preview(page,{published:[artist],events:[event]});
  for(const path of ['/taos/art','/taos/art/landscape','/taos/artists/studio','/taos']){
    await page.goto('https://visit.test'+path);
    const home=path==='/taos';
    const cards=page.locator(home?'.event-lineup article':'.art-grid .art-card');
    await expect(cards).toHaveCount(home?1:2);
    if(home){
      await expect(page.locator('.home-events')).toHaveCSS('border-top-width','1px');
      await expect(page.locator('.home-events + .home-planning')).toHaveCSS('border-top-width','0px');
    }
    for(const width of [320,390,441,1024,1051,1440]){
      await page.setViewportSize({width,height:880});
      for(const card of await cards.all()){
        const {frame,icon,inset}=await checkCardBookmark(card);
        const image=await card.locator('img').boundingBox();
        expect(icon.y).toBeGreaterThanOrEqual(image.y+image.height);
        if(home){
          await expect(card.locator('.program-title')).toHaveCSS('font-size','18px');
          expect(inset.border).toBe('1px');
          expect(image.x).toBeGreaterThan(frame.x+1);
        }
      }
      expect(await page.locator('html').evaluate(el=>el.scrollWidth)).toBeLessThanOrEqual(width);
    }
    if(path==='/taos/art'){
      const save=cards.first().locator('[data-save]');
      await save.click();
      await page.reload();
      await expect(save).toHaveAttribute('aria-pressed','true');
      await save.click();
      await expect(save).toHaveAttribute('aria-pressed','false');
    }
  }
});

test('artist bookmarks stay at the lower right and share a profile across the directory, homepage and Saved',async({page})=>{
  const artists=[
    {slug:'studio',city:'Taos',name:'Example Studio',bio:'Short bio.',portrait:{id:'portrait'}},
    {slug:'long-name',city:'Taos',name:'A long artist name that wraps',bio:'A longer biography. '.repeat(9)},
  ];
  await preview(page,{published:artists});
  const href='/taos/artists/studio';
  const bookmark=page.locator('.artist-card [data-save="'+href+'"]');
  for(const path of ['/taos/artists','/taos']){
    await page.goto('https://visit.test'+path);
    const cards=page.locator('.artist-card');
    await expect(cards).toHaveCount(2);
    for(const width of [320,1440]){
      await page.setViewportSize({width,height:880});
      for(const card of await cards.all()){
        const {button}=await checkCardBookmark(card);
        const profile=await card.getByRole('link',{name:'Meet the artist'}).getAttribute('href');
        await expect(button).toHaveAttribute('data-save',profile);
      }
    }
    if(path==='/taos/artists'){
      await bookmark.click();
      await expect(bookmark).toHaveAttribute('aria-pressed','true');
      await page.reload();
    }
    await expect(bookmark).toHaveAttribute('aria-pressed','true');
  }
  await openSaved(page);
  const saved=page.locator('[data-saved-object="'+href+'"]');
  await expect(saved.getByRole('link',{name:'Example Studio'})).toHaveJSProperty('href','https://visit.test'+href);
  await saved.getByRole('button',{name:'Remove',exact:true}).click();
  await expect(saved).toHaveCount(0);
  await page.goto('https://visit.test/taos/artists');
  await expect(bookmark).toHaveAttribute('aria-pressed','false');
});

test('art bookmarks only offer visits at confirmed addresses and follow changes to published locations',async({page})=>{
  const gallery='/taos/galleries/house-of-fire',profile='/taos/artists/studio';
  const studio={address:'1 Example Street, Taos, NM',hours:'Friday afternoons'};
  const artist={slug:'studio',city:'Taos',name:'Example Artist',bio:'Printmaker.',visit:{studio,gallery:{href:gallery}},
    works:[['river',['studio','gallery']],['hills',[]],['lake',['studio']]].map(([id,viewAt])=>({
      id,title:id,medium:'Woodcut',images:[{id}],viewAt,
    }))};
  const contact={slug:'contact',city:'Taos',name:'Visits by appointment',bio:'Painter.',visit:{studio:{email:'visit@example.org'}}};
  await preview(page,{published:[artist,contact]});
  await page.goto('https://visit.test/taos/artists');
  const save=path=>page.locator('[data-save="'+path+'"]');
  const card=path=>page.locator('[data-saved-object="'+path+'"]');
  await save(profile).click();
  await save('/taos/artists/contact').click();
  await page.goto('https://visit.test'+profile);
  for(const id of ['river','hills','lake'])await save(profile+'/'+id).click();
  await page.goto('https://visit.test/saved#saved');
  await page.locator('.saved-categories [data-category=art]').click();
  await expect(page.locator('[data-saved-object]')).toHaveCount(5);
  for(const path of [profile+'/hills','/taos/artists/contact']){
    await expect(card(path).locator('.inline-save')).toHaveAttribute('title','Save');
    await expect(card(path).locator('.inline-route')).toHaveCount(0);
  }
  for(const path of [profile,profile+'/river',profile+'/lake']){
    const route=card(path).locator('.inline-route');
    await expect(route).toHaveAttribute('title','Add to route');
    const a=await route.boundingBox(),b=await card(path).locator('.inline-save').boundingBox();
    expect([a.width,a.height,a.y]).toEqual([b.width,b.height,b.y]);
    expect(a.x+a.width).toBeLessThan(b.x);
  }
  for(const width of [1440,375]){
    await page.setViewportSize({width,height:900});
    const insets=await page.locator('[data-saved-object]').evaluateAll(cards=>cards.map(card=>{
      const box=card.getBoundingClientRect(),save=card.querySelector('.inline-save').getBoundingClientRect();
      const css=getComputedStyle(card);
      return [box.right-save.right,box.bottom-save.bottom-parseFloat(css.paddingBottom)-parseFloat(css.borderBottomWidth)];
    }));
    for(const [right,bottom] of insets){
      expect(Math.abs(right)).toBeLessThan(1);
      expect(Math.abs(bottom)).toBeLessThan(1);
    }
  }
  await page.getByLabel('Route name').fill('Prints');
  await card(profile+'/river').locator('.inline-route').press('Enter');
  const dialog=page.getByRole('dialog');
  const picker=dialog.getByRole('combobox',{name:'Route',exact:true});
  await expect(picker.locator('option')).toHaveText(['New route']);
  await expect(dialog.getByLabel('Route name')).toHaveValue('Prints');
  await dialog.getByLabel('Where would you like to visit?').selectOption(gallery);
  await expect(dialog).toContainText('HOUSE of FIRE');
  await dialog.getByRole('button',{name:'Add stop'}).click();
  await dialog.getByRole('button',{name:'Keep exploring'}).click();
  await card(profile+'/lake').locator('.inline-route').click();
  await expect(picker.locator('option:checked')).toHaveText(/Prints/);
  await expect(dialog).toContainText(studio.address);
  await expect(page.locator('.route-builder li')).toHaveCount(1);
  await dialog.getByRole('button',{name:'Add stop'}).click();
  await dialog.getByRole('button',{name:'Keep exploring'}).click();
  await expect(page.locator('.route-builder li')).toHaveCount(2);
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('asw-visit-device-v1')).trips[0]);
  expect(saved.stops.map(stop=>stop.destination)).toEqual([gallery,'studio']);
  expect(JSON.stringify(saved)).not.toContain(studio.address);
  await page.goto('https://visit.test/saved#routes');
  const open=page.locator('.my-routes h2 button');
  await open.click();
  await expect(page.locator('.my-routes li').first()).toContainText('HOUSE of FIRE');
  await expect(page.locator('.my-routes li').last()).toContainText(studio.address);
  await page.getByRole('button',{name:'View map'}).click();
  const map=page.getByRole('link',{name:'Open in Google Maps'});
  expect(new URL(await map.getAttribute('href')).searchParams.get('destination')).toBe(studio.address);
  delete artist.visit.studio;
  await page.reload();
  await open.click();
  await expect(page.locator('.my-routes li').last()).toContainText('Viewing location unavailable');
  await expect(page.locator('.my-routes')).not.toContainText(studio.address);
  await page.getByRole('button',{name:'View map'}).click();
  const pin=new URL(await map.getAttribute('href')).searchParams;
  expect(pin.get('query')).toBe(renderer.visitGalleries.find(entry=>entry.href===gallery).address);
  await page.locator('.my-routes').getByRole('button',{name:'Share'}).click();
  const text=decodeURIComponent(await dialog.getByRole('link',{name:'Email'}).getAttribute('href'));
  expect(text).toContain('HOUSE of FIRE');
  expect(text).not.toContain(studio.address);
  await page.goto('https://visit.test/routes?city=taos&stop='+encodeURIComponent(profile+'/lake'));
  await expect(page.locator('.visit-status')).toContainText('no available visit location');
  await page.goto('https://visit.test/taos/artists');
  await page.locator('.artist-card .inline-route').click();
  await expect(picker.locator('option')).toHaveText(['New route',/Prints/]);
  await expect(dialog).toContainText('HOUSE of FIRE');
});

test('city photos take the left third or stack above the full introduction',async({page})=>{
  await preview(page);
  for(const city of ['taos','santa-fe']){
    await page.goto('https://visit.test/'+city);
    const frame=page.locator('.hero-image');
    await expect(frame).toHaveText('');
    await expect(frame.locator('img')).toHaveAttribute('alt',/\S/);
    await expect(page.locator('.hero-copy > p')).toHaveCount(1);
    for(const width of [1567,1024,841,840,390,320]){
      await page.setViewportSize({width,height:900});
      const photo=await frame.boundingBox(), copy=await page.locator('.hero-copy').boundingBox();
      const intro=await page.locator('.hero-copy > p').boundingBox();
      if(width>840){
        expect(photo.x+photo.width).toBeLessThan(copy.x);
        expect(Math.abs(copy.width-2*photo.width)).toBeLessThan(1);
      }else{
        expect(photo.y+photo.height).toBeLessThan(copy.y);
        expect(Math.abs(copy.width-photo.width)).toBeLessThan(1);
      }
      expect(intro.width).toBeGreaterThan(copy.width-1);
      expect(await page.locator('html').evaluate(el=>el.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
});

test('phone homepage opens Discover and a touch drag previews and records both choices',async({page})=>{
  await preview(page);
  await page.goto('https://visit.test/');
  const entry=page.locator('.hero-actions').getByRole('link',{name:'Discover'});
  await expect(entry).toBeInViewport();
  await entry.click();
  await expect(page).toHaveURL('https://visit.test/discover');
  const deck=page.locator('.visit-deck');
  await page.locator('.discover-tabs').getByRole('link',{name:'Galleries'}).click();
  const first=await deck.locator('h2').innerText();
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  async function swipe(direction) {
    const card=deck.locator('.visit-card');
    await card.scrollIntoViewIfNeeded();
    const box=await card.boundingBox();
    const x=Math.round(box.x+box.width*.5), y=Math.round(box.y+Math.min(65,box.height*.2));
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    for(const dx of [14,30,55,82]) {
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*direction,y}]});
    }
    await expect(card.locator('.visit-card-body .visit-stamp')).toHaveText(direction>0?'Save':'Pass');
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }
  await swipe(1);
  await expect(deck.getByRole('button',{name:'Saved 1'})).toBeVisible();
  await swipe(-1);
  await expect(deck.getByRole('button',{name:'Passed 1'})).toBeVisible();
  await deck.getByRole('button',{name:'Saved 1'}).click();
  await page.getByRole('button',{name:'Return to deck'}).click();

  await expect(deck.locator('h2')).toHaveText(first);
  await expect(deck.getByRole('link',{name:'View listing'})).toBeVisible();
  await expect(deck.getByRole('button',{name:'Add to route'})).toHaveCount(1);
  await deck.getByRole('button',{name:'Add to route'}).click();
  const dialog=page.getByRole('dialog');
  await expect(dialog.getByRole('combobox',{name:'Route',exact:true}).locator('option')).toHaveText(['New route']);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(deck.locator('h2')).toHaveText(first);
  await page.getByRole('link',{name:'Catalog',exact:true}).click();
  await expect(page).toHaveURL('https://visit.test/taos');
});

test('Santa Fe discovery stays in the selected city through navigation and planning',async({page})=>{
  const santaFeEvent={...exampleEvent,id:'santa-fe-opening',city:'santa-fe',title:'Santa Fe opening'};
  await preview(page,{events:[exampleEvent,santaFeEvent]});
  await page.goto('https://visit.test/santa-fe/galleries');
  await expect(page.locator('.ask-band').getByRole('link',{name:'Create a route'})).toHaveAttribute('href','/routes?city=santa-fe');
  await page.goto('https://visit.test/santa-fe');
  await expect(page.locator('.hero-actions').getByRole('link',{name:'Create a route'})).toHaveAttribute('href','/santa-fe/plan-route');
  await page.locator('.hero-actions').getByRole('link',{name:'Discover'}).click();
  await expect(page).toHaveURL('https://visit.test/discover?city=santa-fe');
  await page.locator('.discover-tabs').getByRole('link',{name:'What’s On'}).click();
  await expect(page.getByRole('heading',{name:santaFeEvent.title})).toBeVisible();
  await expect(page.getByRole('link',{name:'View Calendar'})).toHaveAttribute('href','https://visit.test/santa-fe/whats-on');
  await page.getByRole('combobox',{name:'Explore a city'}).selectOption('taos');
  await expect(page.getByRole('heading',{name:exampleEvent.title})).toBeVisible();
  await page.getByRole('combobox',{name:'Explore a city'}).selectOption('santa-fe');
  await page.reload();
  await expect(page.getByRole('heading',{name:santaFeEvent.title})).toBeVisible();
  await page.getByRole('link',{name:'Build with Spark'}).click();
  await expect(page).toHaveURL('https://visit.test/routes?city=santa-fe');
  await expect(page.getByRole('combobox',{name:'Starting point'})).toHaveValue('sf-plaza');
});

test('approved artist gallery links to accessible artwork and a guest can start and return from sandbox checkout',async({page})=>{
  const workId='685109bd-fc2f-4294-b289-79bbd3954de8',soldId='1bf91fde-a41e-48e1-a37e-78f4d79edb28';
  const order='49d76fbf-9bea-4d95-a10e-53ba32be34ad';
  const artist={slug:'fictional-artist',market:'santa-fe',city:'Santa Fe, NM',name:'Fictional Artist',
    bio:'I make paintings using clay pigments.',portrait:{id:'portrait',alt:'Fictional artist portrait'},works:[]};
  const work={id:workId,title:'Arroyo at dusk',story:'A fictional landscape with clay pigments.',seller:'artist',
    medium:'Oil on linen',year:'2026',edition:'1 of 1',dimensions:{height:20,width:25,unit:'in'},
    price:{amountMinor:18000,currency:'USD'},images:[
      {id:'image',alt:'A violet landscape',credit:'Fictional studio'},
      {id:'detail',alt:'Detail of painted rock'},
    ]};
  artist.works=[work,{...work,id:soldId,title:'A sold example',availability:'sold',sandboxSale:true}];
  await preview(page,{published:[artist],artCheckout:true});
  await page.route('https://visit.test/api/catalog/media/*',route=>route.fulfill({
    contentType:'image/webp',body:'fixture',
  }));
  const api='https://visit.test/api/visit-app/art-stripe';
  const profile='https://visit.test/santa-fe/artists/'+artist.slug;
  let checkoutPayload;
  await page.route(api+'/availability/**',route=>route.fulfill({json:{state:'ready',amount:18000}}));
  await page.route(api+'/checkout',route=>{
    checkoutPayload=route.request().postDataJSON();
    return route.fulfill({json:{url:'https://checkout.stripe.com/test_art_fixture'}});
  });
  await page.route(api+'/return/'+order,route=>route.fulfill({json:{
    state:'paid',reference:'49D76FBF',title:work.title,amount:18000,tax:1437,total:19437,workId,
  }}));
  await page.route('https://checkout.stripe.com/test_art_fixture',route=>route.fulfill({body:'Fictional Stripe page'}));
  await page.goto(profile);
  await expect(page.getByText(artist.bio)).toBeVisible();
  await expect(page.getByText('A sold example')).toHaveCount(0);
  await page.getByRole('link',{name:work.title,exact:true}).click();
  await expect(page.getByRole('heading',{name:work.title})).toBeVisible();
  await expect(page.getByAltText('Detail of painted rock')).toBeVisible();
  await expect(page.getByText('20 × 25 in')).toBeVisible();
  await expect(page.getByText('1 of 1')).toBeVisible();
  await expect(page.getByText('Fictional studio')).toHaveCount(0);
  await expect(page.locator('.object-price')).toHaveText('$180.00');
  await expect(page.locator('.sandbox-note')).toBeVisible();
  await expect(page.locator('.sandbox-note')).toContainText('adds any applicable tax');
  await expect(page.getByRole('button',{name:'Inquire about this work'})).toHaveCount(0);
  await page.getByRole('button',{name:'Acquire this work'}).click();
  await expect(page).toHaveURL('https://checkout.stripe.com/test_art_fixture');
  expect(checkoutPayload).toEqual({artist:artist.slug,work:workId,amount:18000});
  await page.goto(profile+'/'+workId+'?order='+order+'&checkout=returned');
  await expect(page.locator('[data-art-checkout]').getByRole('status')).toContainText('Test payment confirmed.');
  const receipt=page.getByRole('region',{name:'Order receipt'});
  await expect(receipt).toContainText('49D76FBF');
  await expect(receipt.locator('[data-receipt-price]')).toHaveText('$180.00');
  await expect(receipt.locator('[data-receipt-tax]')).toHaveText('$14.37');
  await expect(receipt.locator('[data-receipt-total]')).toHaveText('$194.37');
  await expect(receipt).toContainText(work.title);
  await expect(receipt).toContainText('No real charge');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  await expect(page.getByRole('button',{name:/Acquire this work/})).toHaveCount(0);
  await page.goto(profile+'/'+soldId);
  await expect(page.getByText('Sold in sandbox')).toBeVisible();
  await expect(page.getByRole('button',{name:/Acquire this work/})).toHaveCount(0);
});

test('a signed-in collector sees the full test payment and tax in purchase history',async({page})=>{
  await preview(page,{artCheckout:true});
  const fixtures={
    session:{user:{id:'collector'},artStripe:true},
    state:{state:{decisions:{},plans:[]},version:1},
    works:{mine:[],others:[]},offers:[],
    'art-stripe/orders':[
      {title:'Blue horizon',state:'paid',amount:100,tax:8,total:108},
      {title:'Lost canyon',state:'paid',amount:200,tax:0,total:200},
      {title:'Morning shadow',state:'reserved',amount:300},
    ],
  };
  for(const [name,json] of Object.entries(fixtures)){
    await page.route('https://visit.test/api/visit-app/'+name,route=>route.fulfill({json}));
  }
  await page.goto('https://visit.test/saved#stripe-success');
  const history=page.locator('#visit-view');
  await expect(history).toContainText('Blue horizon · $1.08 · Paid in sandbox');
  await expect(history).toContainText('Artwork $1.00 · Tax $0.08');
  await expect(history).toContainText('Artwork $2.00 · Tax $0.00');
  await expect(history).toContainText('Morning shadow · $3.00 · Awaiting payment');
  await expect(history).not.toContainText(/commission|No purchases yet|unavailable/i);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('artwork details put the title beside the art and offer a private purchase inquiry below the facts', async ({page}) => {
  const work = {id:'4d9641f8-66de-47ef-906c-26e0ba5666af', title:'Sunlight on a Very Long Winter Afternoon', medium:'Watercolor',
    seller:'artist', availability:'available', price:{currency:'USD',amountMinor:150000}, images:[{id:'art',alt:'A winter scene'}]};
  const artist = {slug:'maker',city:'Taos',name:'Test Artist',works:[work]};
  const route = '/taos/artists/maker/'+work.id;
  await preview(page,{published:[artist]});
  await page.route('https://visit.test/api/catalog/media/art',r=>r.fulfill({contentType:'image/svg+xml',
    body:'<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"/>'}));
  const requests=[];
  await page.route('https://visit.test/api/catalog/purchase-inquiry',r=>{
    requests.push(r.request().postDataJSON());
    return requests.length===1 ? r.fulfill({status:422,json:{message:'Check the number.',fields:{phone:'Invalid'}}}) :
      r.fulfill({status:202,json:{accepted:true}});
  });
  await page.goto('https://visit.test'+route);
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('.object-copy h1')).toHaveText(work.title);
  await expect(page.locator('.work-artist')).toHaveAttribute('href','/taos/artists/maker');
  const trail=page.getByRole('navigation',{name:'Breadcrumb'});
  await expect(trail.getByRole('link')).toHaveText(['Taos',artist.name]);
  await expect(trail.getByRole('link').first()).toHaveAttribute('href','/taos/art');
  await expect(trail.getByRole('link').last()).toHaveAttribute('href','/taos/artists/maker');
  await expect(trail).not.toContainText('ArtSouthwest');
  await expect(page.locator('.object-price')).toHaveText('$1,500.00');
  await expect(page.locator('[data-art-checkout]')).toHaveCount(0);
  await expect(page.locator('[data-inquiry-toggle]')).toHaveCSS('font-weight', '400');
  const box=sel=>page.locator(sel).boundingBox();
  for (const width of [1566,768,390,320]) {
    await page.setViewportSize({width,height:880});
    const image=await box('.large-work'), title=await box('h1'), byline=await box('.work-artist');
    const facts=await box('.facts-table'), price=await box('.object-price');
    if(width>700) expect(title.x).toBeGreaterThan(image.x+image.width);
    else expect(title.y).toBeGreaterThan(image.y+image.height);
    expect(byline.y).toBeGreaterThan(title.y+title.height);
    expect(price.y).toBeGreaterThan(facts.y+facts.height);
    const save=await box('.work-buy-row .inline-save'), offer=await box('.work-buy-row');
    expect(Math.abs(save.x+save.width-offer.x-offer.width)).toBeLessThan(1);
    expect(Math.abs(save.y+save.height-offer.y-offer.height)).toBeLessThan(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  }
  await page.getByRole('button',{name:'Inquire about this work'}).click();
  const form=page.locator('[data-purchase-inquiry]');
  await form.getByLabel('Name').fill('Test Collector');
  await form.getByLabel('Phone number').fill('123');
  const send=form.getByRole('button',{name:'Request a call'});
  await send.click();
  expect(requests).toHaveLength(0);
  await form.getByRole('checkbox').check();
  await send.click();
  await expect(form.getByRole('alert')).toHaveText('Check the number.');
  await form.getByLabel('Phone number').fill('505-555-0199');
  await send.click();
  await expect(page.locator('[data-inquiry-status]')).toContainText('We received your request');
  expect(requests[1]).toEqual({key:requests[0].key,artist:artist.slug,work:work.id,name:'Test Collector',phone:'505-555-0199',consent:true});
  await expect(form).toBeHidden();
  expect(page.url()).not.toContain('505');
  const previewWork=published=>renderer.render(route,[artist],{purchasePreview:{published}}).html;
  expect(previewWork(false)).toContain('disabled>Acquire this work');
  expect(previewWork(false)).not.toContain('data-purchase-inquiry');
  expect(previewWork(true)).toContain('href="'+route+'#purchase"');
  await trail.getByRole('link',{name:artist.name}).click();
  await expect(page).toHaveURL('https://visit.test/taos/artists/maker');
  await page.goBack();
  await trail.getByRole('link',{name:'Taos'}).click();
  await expect(page).toHaveURL('https://visit.test/taos/art');
  await expect(page.locator('h1')).toHaveText('Art & Artists in Taos');
});

test('a reservation or sale prevents another checkout and an unconnected seller gets the inquiry option',async({page})=>{
  const work={id:'example',title:'Still life',medium:'Oil',seller:'artist',price:{amountMinor:100,currency:'USD'},images:[{id:'sample'}]};
  const artist={name:'Example',city:'Taos',slug:'example',works:[work]};
  await preview(page,{published:[artist],artCheckout:true});
  let state;
  await page.route('https://visit.test/api/visit-app/art-stripe/availability/**',r=>r.fulfill({json:{state,amount:100}}));
  for (state of ['unavailable','reserved','sold','resume']) {
    await page.goto('https://visit.test/taos/artists/example/example');
    const purchase=page.locator('#purchase');
    if (state==='unavailable') await expect(purchase.getByText('Inquire about this work')).toBeVisible();
    else if(state==='resume') await expect(purchase.getByText('Resume checkout')).toBeVisible();
    else await expect(purchase.getByRole('status')).toContainText(state);
    await expect(purchase.locator('.purchase-button:visible')).toHaveCount(['reserved','sold'].includes(state)?0:1);
  }
});

test('Discover keeps event details visible once and saves persist after keyboard review',async({page})=>{
  const credit='Example gallery photo';
  await preview(page,{events:[{...exampleEvent,image:'/assets/abstract-study-card.webp',imageCredit:credit}]});
  await page.goto('https://visit.test/discover?tab=lineup');
  const deck=page.locator('.visit-deck');
  await expect(deck.getByRole('heading',{name:exampleEvent.title})).toBeVisible();
  await expect(deck.getByRole('button',{name:/See details|Hide details/})).toHaveCount(0);
  await expect(deck.getByText(exampleEvent.summary,{exact:true})).toHaveCount(1);
  await expect(deck.getByText(credit,{exact:true})).toHaveCount(0);
  await expect(deck.getByText(/3 pm.*4 pm.*Free/)).toBeVisible();
  await expect(deck.getByRole('link',{name:'Directions'})).toBeVisible();
  await deck.getByLabel('Filter by date').fill('2027-04-02');
  await expect(deck.getByText(/No listings on this date/)).toBeVisible();
  await deck.getByRole('button',{name:'All dates'}).click();
  await deck.locator('.visit-card').press('ArrowLeft');
  await deck.getByRole('button',{name:'Passed 1'}).click();
  await page.getByRole('button',{name:'Return to deck'}).click();
  await expect(deck.getByRole('heading',{name:exampleEvent.title})).toBeVisible();
  await deck.locator('.visit-deck-actions > .button').press('Enter');
  await expect(deck.getByRole('button',{name:'Saved 1'})).toBeVisible();
  await page.reload();
  await expect(deck.getByRole('button',{name:'Saved 1'})).toBeVisible();
  await openSaved(page);
  await expect(page.locator('[data-saved-object]').getByRole('link',{name:exampleEvent.title,exact:true})).toBeVisible();
  await expect(page.getByText(credit,{exact:true})).toHaveCount(0);
  expect(await page.locator('html').evaluate(node=>node.scrollWidth)).toBeLessThanOrEqual(375);
});

test('Discover shuffles each deck once and only offers visits for art with a public address',async({page})=>{
  const artist={slug:'studio',city:'Taos',name:'Printmaker',visit:{studio:{address:'1 Test Lane',hours:'Friday'}},
    works:[['river',['studio']],['sun',[]]].map(([id,viewAt])=>({id,title:id,images:[{id}],viewAt}))};
  const contact={slug:'contact',city:'Taos',name:'By appointment',visit:{studio:{email:'art@example.test'}}};
  await preview(page,{published:[artist,contact],mobileDemo:false});
  // Swap each successive card with the first, then change the draw for other decks.
  await page.addInitScript(()=>{ Math.random=()=>0; });
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('https://visit.test/discover?tab=art');
  const card=page.locator('.visit-card');
  await expect(card.locator('h2')).toHaveText('sun');
  await page.evaluate(()=>{ Math.random=()=>0.999; });
  const select=name=>page.locator('.discover-tabs').getByRole('link',{name}).click();
  await select('Lodging');
  await expect(card.locator('.eyebrow')).toHaveText('Lodging');
  await select('Art & Artists');
  for(const [title,route] of [['sun',false],['Printmaker',true],['By appointment',false],['river',true]]) {
    await expect(card.locator('h2')).toHaveText(title);
    await expect(card.locator('.inline-save')).toBeVisible();
    await expect(card.locator('.inline-route')).toHaveCount(route?1:0);
    await card.press('ArrowRight');
  }
  await expect(page.locator('.visit-deck-count')).toHaveText('0 cards left');
  await expect(page.getByRole('button',{name:'Saved 4'})).toBeVisible();
});

test('Discover orders events by date and time across calendar ranges, single dates and all dates',async({page})=>{
  const event=(id,date,time,end=date)=>({...exampleEvent,id,title:id,startDate:date,endDate:end,startTime:time});
  const from='2027-04-03',through='2027-04-04';
  await preview(page,{events:[
    event('late','2027-04-05','13:00'),event('afternoon',from,'14:00'),event('tomorrow',through,'09:00'),
    event('morning',from,'10:00'),event('ongoing','2027-04-02','09:00',from),event('early','2027-04-01','13:00'),
  ]});
  await page.goto('https://visit.test/taos/whats-on?day='+from+'&until='+through);
  await page.getByRole('link',{name:'Swipe events'}).click();
  const deck=page.locator('.visit-deck'), count=deck.locator('.visit-deck-count');
  await expect(count).toHaveText('4 cards left');
  await expect(deck.getByRole('link',{name:'View Calendar'})).toHaveAttribute('href',page.url().split('/discover')[0]+'/taos/whats-on?day='+from+'&until='+through);
  await expect(deck.locator('h2')).toHaveText('ongoing');
  await deck.getByLabel('Filter by date').fill(through);
  await expect(count).toHaveText('1 card left');
  await expect(deck.locator('h2')).toHaveText('tomorrow');
  await deck.getByLabel('Filter by date').fill(from);
  await page.reload();
  await expect(count).toHaveText('3 cards left');
  for(const title of ['ongoing','morning','afternoon']) {
    await expect(deck.locator('h2')).toHaveText(title);
    await deck.locator('.visit-card').press('ArrowLeft');
  }
  await expect(count).toHaveText('0 cards left');
  await deck.getByRole('button',{name:'All dates'}).click();
  for(const title of ['early','tomorrow','late']) {
    await expect(deck.locator('h2')).toHaveText(title);
    await deck.locator('.visit-card').press('ArrowLeft');
  }
  await expect(count).toHaveText('0 cards left');
});

test('Discover separates categories and keeps controls compact across display widths',async({page})=>{
  await preview(page);
  await page.goto('https://visit.test/discover');
  const menu=page.locator('.discover-tabs a');
  const categories=['Art & Artists','Galleries','Experiences','What’s On','Dining','Lodging'];
  const keys=['art','galleries','experiences','events','food','lodging'];
  await expect(menu).toHaveText(categories);
  for(const [index,key] of keys.entries()){
    await menu.nth(index).click();
    await expect(menu.nth(index)).toHaveAttribute('aria-current','page');
    const card=page.locator('.visit-deck .visit-card');
    if(key==='events')await expect(card.locator('img')).toHaveCount(0);
    else await expect(card.locator('img')).toBeVisible();
    await expect(card.locator('.eyebrow')).toHaveText([/^Demo (artwork|artist)$/,'Gallery','Experience','Event','Dining','Lodging'][index]);
    const choices=card.locator('.visit-deck-actions > button');
    await expect(choices).toHaveCount(2);
    await expect(choices.first()).toHaveAccessibleName('Pass');
    await expect(choices.last()).toHaveAccessibleName('Save');
    for(const control of [choices.first(),choices.last()])await expect(control).toHaveCSS('font-weight','400');
    await expect(choices.last()).toHaveCSS('font-size',await choices.first().evaluate(b=>getComputedStyle(b).fontSize));
    await expect(choices.last()).toHaveCSS('color','rgb(255, 255, 255)');
    await expect(choices.last()).toHaveCSS('background-color','rgb(51, 75, 64)');
    await expect(card.locator('.inline-save')).toBeVisible();
    if(index>0)expect(new URL(page.url()).searchParams.get('tab')).toBe(key);
  }
  for(const width of [320,390,768,1600]){
    await page.setViewportSize({width,height:900});
    const [pass,save,route,bookmark]=await page.locator('.visit-deck-actions button').evaluateAll(
      buttons=>buttons.map(button=>button.getBoundingClientRect().toJSON()));
    expect(save.left).toBeGreaterThan(pass.right);
    expect(save.width).toBeCloseTo(pass.width,1);
    expect(save.height).toBe(pass.height);
    expect(route.left).toBeGreaterThan(save.right);
    expect(bookmark.left).toBeGreaterThan(route.right);
    expect(route.height).toBe(route.width);
    expect(bookmark.width).toBe(route.width);
    expect(bookmark.height).toBe(route.height);
    for(const control of [save,route,bookmark])expect(control.top).toBe(pass.top);
    expect(await page.locator('html').evaluate(node=>node.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.getByRole('link',{name:'Build with Spark'}).click();
  await expect(page.locator('.spark-interests label')).toHaveText(categories);
  const form=page.locator('.spark-form');
  await expect(form).toBeVisible();
  for(const width of [1600,768,320]){
    await page.setViewportSize({width,height:900});
    // The session refresh can replace the form. Read the current node and its sizes together.
    const metrics=await page.evaluate(()=>{
      const node=document.querySelector('.spark-form');
      return {form:node.clientWidth,notes:node.elements.preference.offsetWidth,
        widest:Math.max(...Array.from(node.querySelectorAll('button'),b=>b.offsetWidth))};
    });
    expect(metrics.notes).toBeLessThanOrEqual(420);
    expect(metrics.widest).toBeLessThan(metrics.form);
    expect(await page.locator('html').evaluate(node=>node.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test('Spark keeps morning and afternoon times in chronological order across noon', async ({page})=>{
  await page.clock.setFixedTime(new Date('2026-12-29T18:15:00Z'));
  await preview(page);
  await page.route('https://tile.openstreetmap.org/**',route=>route.abort());
  await page.goto('https://visit.test/routes');
  await page.getByLabel('Visit date').fill('2026-12-29');
  await page.getByLabel('Start time').fill('11:15');
  await page.getByRole('button',{name:'Build route',exact:true}).click();
  const entries=page.locator('.visit-timeline > li');
  await expect(entries.first()).toHaveText('11:15 a.m. · Current time');
  await expect(entries.nth(1)).toContainText('12:00 p.m. – 12:30 p.m.');
  await expect(entries.nth(2)).toContainText('1:00 p.m. – 1:30 p.m.');
  await expect(entries.last()).toContainText('p.m. · Estimated sunset');
});

test('Spark opens one map for a full day and keeps a private start out of saved directions',async({page})=>{
  await preview(page);
  const start=[36.4054,-105.5761];
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({latitude:start[0],longitude:start[1]});
  await page.route('https://www.google.com/**',route=>route.fulfill({contentType:'text/html',body:'Map'}));
  await page.route('https://visit.test/api/visit-app/session',route=>route.fulfill({json:{demo:true,aiAvailable:true,mapsEmbedKey:'example'}}));
  const stops=Array.from({length:8},(_,i)=>({id:'place-'+i,name:'Gallery '+i,street:(i+1)+' Main St',
    time:(10+i)+':00',endTime:(10+i)+':30',duration:30}));
  const note='12 min free after the last stop. Travel times are estimates.';
  await page.route('https://visit.test/api/routes',route=>route.fulfill({json:{
    mode:'ai',note,stops,origin:'Your location',originPoint:route.request().postDataJSON().location
  }}));
  await page.goto('https://visit.test/routes');
  const locate=page.getByRole('button',{name:'Use my current location'});
  await expect(locate).toHaveAccessibleDescription(/Google Maps receives it/);
  await locate.click();
  await expect(page.getByRole('button',{name:'Use selected landmark instead'})).toBeVisible();
  await page.getByLabel('Getting around').selectOption('drive');
  await page.getByRole('button',{name:'Build route',exact:true}).click();
  const output=page.locator('.spark-output');
  await expect(output.locator('.eyebrow')).toHaveText('Spark');
  await expect(output.locator('h2 + p')).toHaveText('8 stops. '+note);
  await expect(page.locator('.visit-status')).toBeEmpty();
  await expect(page.locator('body')).not.toContainText(/\bAI\b|Show map using my location|I found \d+ stops/);
  const frame=output.locator('.route-directions iframe');
  const action=output.locator('.route-directions a');
  await expect(frame).toBeVisible();
  await expect(action).toHaveText(['Open in Google Maps']);
  const embed=new URL(await frame.getAttribute('src'));
  const link=new URL(await action.getAttribute('href'));
  expect(embed.pathname).toBe('/maps/embed/v1/directions');
  expect(link.pathname).toBe('/maps/dir/');
  expect(link.searchParams.has('key')).toBe(false);
  expect(link.searchParams.get('travelmode')).toBe('driving');
  expect(embed.searchParams.get('mode')).toBe('driving');
  const addresses=stops.map(stop=>stop.street+', Taos, NM');
  for(const {searchParams} of [embed,link]){
    expect(searchParams.get('origin')).toBe(start.join(','));
    expect(searchParams.get('waypoints').split('|')).toEqual(addresses.slice(0,-1));
    expect(searchParams.get('destination')).toBe(addresses.at(-1));
  }
  await page.getByLabel('Route name').fill('A full day');
  await page.getByRole('button',{name:'Save route',exact:true}).press('Enter');
  await expect(page.getByRole('heading',{name:'A full day'})).toBeVisible();
  await page.getByRole('button',{name:'Open in Spark'}).click();
  await expect(frame).toBeVisible();
  for(const url of [await action.getAttribute('href'),await frame.getAttribute('src')]){
    expect(new URL(url).searchParams.get('origin')).toBe(addresses[0]);
    expect(url).not.toContain(String(start[0]));
  }
});

test('Spark keeps the map and actual dates linked and reopens a named route',async({page})=>{
  const requests=[];
  await preview(page,{onPlan:request=>requests.push(request)});
  await page.route('https://tile.openstreetmap.org/**',route=>route.abort());
  await page.goto('https://visit.test/plan');
  await expect(page).toHaveURL('https://visit.test/routes');
  await page.getByLabel('Visit date').fill('2027-04-01');
  await page.getByLabel('Start time').fill('12:00');
  await page.getByLabel('Anything else to consider?').fill('Please include lunch');
  await page.getByRole('checkbox',{name:'Galleries'}).check();
  await page.getByRole('button',{name:'Build route',exact:true}).click();
  await expect(page.getByRole('group',{name:'Route stops on a street map'})).toBeVisible();
  expect(requests[0].start).toBe('ledoux');
  expect(requests[0].interests).toEqual(['art','galleries','food']);
  expect(requests[0].preference).toContain('lunch');
  await expect(page.locator('.visit-stop > img')).toHaveCount(2);
  const times=page.locator('.visit-stop .stop-time');
  await expect(times).toHaveText(['12:00 p.m. – 12:30 p.m.','1:00 p.m. – 1:30 p.m.']);
  await expect(times.first()).toHaveCSS('text-transform','none');
  const sunset=page.locator('.visit-time-line').filter({hasText:'Estimated sunset'});
  await expect(sunset).toHaveText(/^\d{1,2}:\d{2} p\.m\. · Estimated sunset$/);
  await expect(sunset).toHaveCSS('font-size','18px');
  await expect(sunset).toHaveCSS('border-top-style','none');
  await page.getByRole('button',{name:'2. Wilder Nightingale Fine Art'}).click();
  await expect(page.getByRole('dialog')).toContainText('1:00 p.m. – 1:30 p.m.');
  await page.getByRole('button',{name:'Move to next day'}).click();
  await expect(page.getByRole('button',{name:'Fri, Apr 2, 2027'})).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.spark-output h2 + p')).toHaveText('1 stop. Fixture hours');
  await page.getByRole('button',{name:'1. Wilder Nightingale Fine Art'}).click();
  await page.getByRole('button',{name:'Move to first day'}).click();
  await expect(page.locator('.spark-output h2')).toHaveText('Thu, Apr 1, 2027');
  await page.getByLabel('Route name').fill('Taos with a friend');
  await page.getByRole('button',{name:'Save route',exact:true}).click();
  await expect(page).toHaveURL('https://visit.test/saved#routes');
  expect(await page.evaluate(()=>localStorage.getItem('asw-visit-device-v1'))).not.toContain('Please include lunch');
  await page.goto('https://visit.test/saved#itineraries');
  await expect(page).toHaveURL('https://visit.test/saved#routes');
  await page.reload();
  await expect(page.getByRole('heading',{name:'Taos with a friend'})).toBeVisible();
  await page.getByRole('button',{name:'Taos with a friend'}).click();
  await expect(page.locator('.route-time').first()).toContainText('12:00 p.m. – 12:30 p.m.');
  await page.getByRole('button',{name:'Open in Spark'}).click();
  await expect(page.getByRole('link',{name:'Open in Google Maps'})).toHaveAttribute('href',/waypoints/);
  await expect(page.getByRole('checkbox',{name:'Galleries'})).toBeChecked();
  await page.getByRole('button',{name:'Update route',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Taos with a friend'})).toHaveCount(1);
});

test('Discover art deck offers demo checkout without the old voice dialog',async({page})=>{
  await preview(page);
  await page.goto('https://visit.test/discover?tab=art');
  await expect(page.getByRole('button',{name:/Open Spark|Ask Spark|Record/})).toHaveCount(0);
  const card=page.locator('.visit-card');
  await card.waitFor();
  while(await card.getAttribute('data-kind')==='artist') {
    const previous=await card.locator('h2').innerText();
    await card.press('ArrowLeft');
    await expect(card.locator('h2')).not.toHaveText(previous);
  }
  const title=await card.locator('h2').innerText();
  await page.getByRole('button',{name:'Demo checkout'}).click();
  await page.getByRole('button',{name:'Add demo purchase'}).click();
  await openSaved(page);
  await page.getByRole('link',{name:'My Collection'}).click();
  await page.getByRole('button',{name:'Purchases',exact:true}).click();
  await expect(page.locator('.visit-panel').filter({hasText:title})).toContainText('Demo purchase');
});

test('catalog navigation, city headings and tab titles stay aligned', async ({ page }) => {
  await preview(page);
  const sections = { art:'Art & Artists', galleries:'Galleries', experiences:'Experiences',
    'whats-on':'What’s On', food:'Dining', lodging:'Lodging' };
  for (const [city, name, width] of [['taos','Taos',1440], ['santa-fe','Santa Fe',320]]) {
    await page.setViewportSize({width,height:830});
    await page.goto('https://visit.test/' + city);
    await expect(page.locator('.region-button')).toHaveText('Explore ' + name);
    await expect(page.locator('.region-button')).toHaveCSS('font-weight', '400');
    await expect(page.locator('.artist-submissions')).toHaveAttribute('target','_blank');
    const header = page.locator('.site-header');
    expect(await header.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.locator('.hero-actions').getByRole('link',{name:'Create a route'}).click();
    await expect(page).toHaveURL('https://visit.test/' + city + '/plan-route');
    await expect(page.locator('.home-planning h1')).toHaveText('A Day in ' + name);
    const actions = page.locator('.home-planning').getByRole('link');
    await expect(actions).toHaveText(['Open Saved', 'Try Spark', 'Start swiping']);
    await page.getByRole('link',{name:'Try Spark'}).click();
    await expect(page.locator('#visit-view h1')).toHaveText('Build a route with Spark');
    await expect(page.locator('.spark-form button.button')).toHaveCSS('font-weight', '400');
    await expect(page.getByRole('combobox',{name:'Explore a city'})).toHaveValue(city);
    await expect(page.locator('select[name=hours]')).toHaveCSS('padding-right','40px');
    for (const field of ['select[name=hours]', 'input[type=date]', 'input[type=time]', 'form button.button']) {
      const control = page.locator('.visit-shell').locator(field).first();
      await expect(control).toHaveCSS('border-radius', '0px');
      const height = await control.evaluate(el => el.getBoundingClientRect().height);
      if (field === 'form button.button') {
        expect(await control.evaluate(el=>el.clientWidth<el.closest('form').clientWidth)).toBe(true);
        expect(height).toBeGreaterThanOrEqual(33);
      } else expect(height).toBeGreaterThanOrEqual(32);
      expect(height).toBeLessThanOrEqual(38);
    }
    for (const [view,label] of Object.entries(sections)) {
      await page.goto('https://visit.test/' + city + '/' + view);
      const heading = label + ' in ' + name;
      await expect(page.locator('h1')).toHaveText(heading);
      if (view === 'galleries') expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(page).toHaveTitle(heading + ' | ArtSouthwest');
      if (width < 700) await header.locator('.menu-button').click();
      await expect(header.locator('nav:visible a.active')).toHaveText(label);
      await header.locator('.region-button').click();
      await expect(header.locator('.region-menu a').last()).toHaveAttribute('href','/santa-fe/' + view);
      await page.keyboard.press('Escape');
      await expect(header.locator('details[open]')).toHaveCount(0);
    }
  }
});

test('saved pages carry the homepage sun beside the wordmark and in the browser tab',async({page})=>{
  await preview(page);
  await page.goto('https://visit.test/');
  const sun = await page.locator('.site-header .sun-mark').evaluate(el=>el.outerHTML);
  const icon = await page.locator('link[rel=icon]').getAttribute('href');
  const favicon = await readFile(new URL('public'+icon,root),'utf8');
  expect((await readFile(new URL('../dist/assets/favicon.svg',root),'utf8')).trim()).toEqual(favicon);
  for (const width of [320,390,1440]) {
    await page.setViewportSize({width,height:840});
    await page.goto('https://visit.test/saved#saved');
    await expect(page.locator('link[rel=icon]')).toHaveAttribute('href',icon);
    for (const selector of ['.site-header .wordmark','.footer-brand']) {
      const brand = page.locator(selector);
      const logo = brand.locator('.sun-mark');
      await expect(logo).toBeVisible();
      expect(await logo.evaluate(el=>el.outerHTML)).toEqual(sun);
      const symbol = await logo.boundingBox();
      const name = await brand.getByText('ArtSouthwest',{exact:true}).boundingBox();
      expect(symbol.x + symbol.width).toBeLessThan(name.x);
      expect(Math.abs(symbol.y + symbol.height/2 - name.y - name.height/2)).toBeLessThan(1);
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
});

test('Discover categories appear over the deck within the full site navigation',async({page})=>{
  await preview(page);
  for (const width of [320,1440]) {
    await page.setViewportSize({width,height:800});
    const chrome=()=>page.locator('.site-header, .site-footer').evaluateAll(nodes=>nodes.map(n=>n.outerHTML));
    await page.goto('https://visit.test/santa-fe');
    const homepage=await chrome();
    await page.goto('https://visit.test/saved?city=santa-fe');
    await expect(page.locator('.site-header')).toBeVisible();
    await expect(page.locator('.site-footer')).toBeVisible();
    expect(await chrome()).toEqual(homepage);
    await expect(page.getByRole('link',{name:'ArtSouthwest home'})).toHaveCount(1);
    await openSaved(page);
    await expect(page.getByRole('heading',{name:'Saved',exact:true})).toBeVisible();
    await expect(page.locator('.visit-tabs')).toBeHidden();
    await page.locator('.spark-link').click();
    const categories=page.locator('.discover-tabs');
    await expect(categories.locator('a')).toHaveText(['Art & Artists','Galleries','Experiences','What’s On','Dining','Lodging']);
    await expect(page.locator('.visit-mic, [data-ask]')).toHaveCount(0);
    const [header,top,tabs,deck,footer]=await Promise.all(
      ['.site-header','.visit-top','.discover-tabs','.visit-deck','.site-footer'].map(selector=>page.locator(selector).boundingBox()));
    expect(header.y+header.height).toBeLessThanOrEqual(top.y);
    expect(top.y+top.height).toBeLessThanOrEqual(tabs.y);
    expect(tabs.y+tabs.height).toBeLessThanOrEqual(deck.y);
    expect(deck.y+deck.height).toBeLessThanOrEqual(footer.y);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.getByRole('link',{name:'Build with Spark'}).click();
    await page.locator('select[name=city]').selectOption('taos');
    await expect(page.locator('.region-button')).toHaveText('Explore Taos');
    await expect(page.locator('.region-menu [aria-current]')).toHaveText('Taos');
    for (const nav of ['.desktop-nav','.mobile-menu']) {
      await expect(page.locator(nav+' a').first()).toHaveJSProperty('pathname','/taos/art');
    }
    await openSaved(page);
    await expect(page).toHaveURL('https://visit.test/saved#saved');
  }
});

test('Plan Route opens guest bookmarks from both the deck and catalog', async ({page}) => {
  await preview(page);
  await page.goto('https://visit.test/discover');
  await page.locator('.visit-deck-actions > .button').click();
  await expect(page.locator('.visit-stacks')).toContainText('Saved 1');
  await page.getByRole('link',{name:'Catalog',exact:true}).click();
  const place=page.locator('.place-card [data-save]').first();
  await place.click();
  await expect(place).toHaveAttribute('aria-pressed','true');
  await openSaved(page);
  const items=page.locator('[data-saved-object]');
  await expect(items).toHaveCount(2);
  await items.first().getByRole('button',{name:'Remove',exact:true}).click();
  await expect(items).toHaveCount(1);
  await page.reload();
  await expect(items).toHaveCount(1);
});

test('the collection refreshes when returning from the catalog',async({page})=>{
  await preview(page);
  await page.goto('https://visit.test/saved#saved');
  await expect(page.getByRole('heading',{name:'Saved',exact:true})).toBeVisible();
  await page.evaluate(()=>{
    // Simulate a catalog save while this page is in the back/forward cache.
    localStorage.setItem('asw-saved-v2',JSON.stringify([{href:'/taos/galleries/house-of-fire',title:'HOUSE of FIRE'}]));
    window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
  });
  await expect(page.locator('[data-saved-object]')).toHaveCount(1);
  await expect(page.locator('#visit-view').getByRole('link',{name:'HOUSE of FIRE',exact:true})).toBeVisible();
  await page.locator('#visit-view').getByRole('button',{name:'Remove',exact:true}).click();
  await expect(page.locator('[data-saved-object]')).toHaveCount(0);
});

test('calendar bookmarks, dated stops, sharing and Discover use the same listing',async({page})=>{
  const day='2029-10-14';
  const listing={...exampleEvent,startDate:day,endDate:day,address:'1 Example Lane',image:'/assets/abstract-study-card.webp',imageAlt:'Fictional opening',imageCredit:'Example Studio'};
  await preview(page,{events:[listing]});
  await page.goto('https://visit.test/routes?city=taos&event=fictional-opening&day='+day);
  const modal=page.getByRole('dialog');
  await expect(modal.getByLabel('Visit date')).toHaveValue(day);
  const picker=modal.getByRole('combobox',{name:'Route',exact:true});
  await expect(picker.locator('option')).toHaveText(['New route']);
  await modal.getByLabel('Route name').fill('October in Taos');
  await modal.getByRole('button',{name:'Add stop'}).click();
  const [routes,keep]=await Promise.all([modal.getByRole('link',{name:'My Routes'}).boundingBox(),modal.getByRole('button',{name:'Keep exploring'}).boundingBox()]);
  expect(routes.height).toBe(keep.height);
  expect(routes.x+routes.width).toBeLessThan(keep.x);
  await modal.getByRole('link',{name:'My Routes'}).click();
  await expect(page).toHaveURL(/\/saved#routes$/);
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'canShare',{value:()=>true});
    Object.defineProperty(navigator,'share',{value:async payload=>{window.shared=payload;}});
  });
  await page.reload();
  await expect(page.getByRole('heading',{name:'October in Taos'})).toBeVisible();
  await page.getByRole('button',{name:'Share',exact:true}).click();
  await expect(modal.getByRole('img',{name:'Fictional opening'})).toBeVisible();
  await expect(modal).toContainText('Example opening');
  await expect(modal).not.toContainText('Example Studio');
  const share=modal.getByRole('button',{name:'Share',exact:true});
  await expect(async()=>{
    await share.click();
    expect(await page.evaluate(()=>window.shared.files?.length)).toBe(1);
  }).toPass({timeout:5000});
  const shared=await page.evaluate(()=>window.shared.text);
  expect(shared).toContain('https://visit.test/photo-credits');
  expect(shared).not.toContain('Example Studio');
  const email=await modal.getByRole('link',{name:'Email'}).getAttribute('href');
  expect(new URL(email).searchParams.get('body')).toContain('October in Taos\r\n\r\nSun, Oct 14, 2029\r\n\r\n1. Example opening\r\n3 pm – 4 pm\r\nExample gallery · Free');
  await expect(modal.getByRole('link',{name:'Text message'})).toHaveAttribute('href',/^sms:.*body=/);
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text;}}}));
  await modal.getByRole('button',{name:'Copy'}).click();
  expect(await page.evaluate(()=>window.copied)).toContain('https://visit.test/taos/whats-on/fictional-opening');
  await page.keyboard.press('Escape');
  await openSaved(page);
  await expect(page.locator('.patron-card')).toHaveCount(1);
  await page.locator('.spark-link').click();
  await page.locator('.discover-tabs').getByRole('link',{name:'What’s On'}).click();
  await expect(page.locator('.visit-stacks')).toContainText('Saved 1');
  await page.goto('https://visit.test/taos');
  await page.locator('.event-lineup').getByRole('link',{name:'Add to route'}).click();
  await expect(picker.locator('option')).toHaveText(['New route',/October in Taos/]);
  await expect(modal.getByLabel('Visit date')).toHaveValue(day);
});

test('manual map numbers match the route across an unavailable stop',async({page})=>{
  await preview(page);
  await page.route('https://tile.openstreetmap.org/**',route=>route.abort());
  await page.route('**/api/visit-app/session',route=>route.fulfill({json:{user:null,
    waypoints:{harwood:[36.4054,-105.5765],juliette:[36.4027,-105.5747]}}}));
  await page.addInitScript(()=>{
    const stops=['experiences/harwood-museum-of-art','whats-on/past-show','food/juliette']
      .map(path=>({day:'2029-10-11',href:'/taos/'+path,duration:60}));
    const trips=[{id:crypto.randomUUID(),name:'Afternoon',stops}];
    localStorage.setItem('asw-visit-device-v1',JSON.stringify({trips}));
  });
  await page.goto('https://visit.test/saved#routes');
  await page.getByRole('button',{name:'Afternoon'}).click();
  await page.getByRole('button',{name:'View map'}).click();
  await expect(page.locator('.street-pin')).toHaveText(['1','3']);
  const directions=new URL(await page.getByRole('link',{name:'Open in Google Maps'}).getAttribute('href'));
  expect(directions.searchParams.get('origin')).toContain('238 Ledoux');
  expect(directions.searchParams.get('destination')).toContain('233 Paseo');
});

test('saved Spark maps restore public landmarks and omit private starts',async({page})=>{
  await preview(page);
  await page.route('https://tile.openstreetmap.org/**',route=>route.abort());
  await page.addInitScript(()=>{
    const plans=[
      ['taos','fechin','Taos Art Museum at Fechin House, Taos, NM'],
      ['santa-fe','sf-plaza','Santa Fe Plaza, Santa Fe, NM'],
      ['taos','plaza','Taos Plaza'],
      ['taos','plaza','Your original starting point'],
      ['taos','plaza','Your location'],
    ].map(([city,start,origin],i)=>({id:crypto.randomUUID(),name:'Route '+i,
      input:{city,start,date:'2029-10-1'+i,transport:'walk'},
      plan:{origin,originPoint:[36.42,-105.58],stops:[
        {id:'example',name:'Gallery',street:'1 Main St',time:'10:00',endTime:'10:30',duration:30}]}}));
    localStorage.setItem('asw-visit-device-v1',JSON.stringify({plans}));
  });
  await page.goto('https://visit.test/saved#routes');
  const origins=['Taos Art Museum at Fechin House, Taos, NM','Santa Fe Plaza, Santa Fe, NM','Taos Plaza',null,null];
  for(const [i,origin] of origins.entries()){
    await page.getByRole('button',{name:'Route '+i}).click();
    await page.getByRole('button',{name:'View map'}).click();
    const link=page.getByRole('link',{name:'Open in Google Maps'});
    await expect(link).toBeVisible();
    expect(new URL(await link.getAttribute('href')).searchParams.get('origin')).toBe(origin);
    await expect(page.locator('.my-routes article .street-map:visible')).toHaveCount(origin?1:0);
  }
});

test('Saved asks each time before adding a stop, even if the active day already includes it',async({page})=>{
  await preview(page);
  await page.goto('https://visit.test/saved#saved');
  const href='/taos/galleries/house-of-fire',day='2029-10-14',returnDay='2029-10-15';
  const trips=[
    {id:'first',name:'First visit',stops:[{href,day,duration:60}]},
    {id:'second',name:'Return visit',stops:[{href:'/taos/food/juliette',day:returnDay,duration:60}]},
  ];
  await page.evaluate(state=>localStorage.setItem('asw-visit-device-v1',JSON.stringify(state)),{trips,decisions:{[href]:'saved'}});
  await page.reload();
  const stored=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('asw-visit-device-v1')).trips);
  const builder=page.locator('.route-builder');
  await builder.getByRole('combobox',{name:'Route',exact:true}).selectOption({label:'First visit'});
  await expect(builder.locator('li')).toHaveCount(1);
  const icon=page.locator('[data-saved-object] .inline-route');
  await expect(icon).toBeEnabled();
  await expect(icon).toHaveAttribute('title','Add to route');
  await icon.press('Enter');
  const dialog=page.getByRole('dialog');
  const picker=dialog.getByRole('combobox',{name:'Route',exact:true});
  await expect(picker.locator('option:checked')).toHaveText(/First visit/);
  await expect(dialog).toContainText('already on that day');
  await picker.selectOption({label:'New route'});
  await dialog.getByLabel('Route name').fill('Canceled plan');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(await stored()).toEqual(trips);
  await icon.click();
  await picker.selectOption({label:'Return visit'});
  await expect(dialog.getByLabel('Visit date')).toHaveValue(returnDay);
  await expect(dialog).not.toContainText('already on that day');
  expect(await stored()).toEqual(trips);
  await dialog.getByRole('button',{name:'Add stop'}).click();
  await expect(dialog).toContainText('Added to Return visit');
  await dialog.getByRole('button',{name:'Keep exploring'}).click();
  await expect(icon).toBeFocused();
  const result=await stored();
  expect(result).toHaveLength(2);
  expect(result.find(trip=>trip.id==='first')).toEqual(trips[0]);
  expect(result.find(trip=>trip.id==='second').stops).toEqual([trips[1].stops[0],expect.objectContaining({href,day:returnDay})]);
});

test('Saved builds editable manual routes alongside Spark routes in visit date order',async({page})=>{
  await preview(page);
  await page.goto('https://visit.test/saved#saved');
  await page.evaluate(()=>{
    const decisions=Object.fromEntries(['galleries/house-of-fire','experiences/harwood-museum-of-art','food/juliette','lodging/hotel-willa']
      .map(path=>['/taos/'+path,'saved']));
    const plan={id:crypto.randomUUID(),name:'Morning walk',input:{date:'2029-10-10',city:'taos',transport:'walk'},
      plan:{origin:'Your location',originPoint:[36.4,-105.5],stops:[
        {id:'harwood',name:'Harwood Museum of Art',street:'238 Ledoux St',duration:90,time:'10:00',endTime:'11:30'}]}};
    localStorage.setItem('asw-visit-device-v1',JSON.stringify({plans:[plan],decisions}));
  });
  await page.reload();
  const choices=page.locator('.saved-categories');
  await expect(choices.getByRole('button')).toHaveText(['Art & Artists','Galleries','Experiences','What’s On','Dining','Lodging']);
  await page.getByLabel('Route name').fill('Afternoon out');
  await page.getByLabel('Visit date').fill('2029-10-11');
  for(const [label,expected] of [['Galleries','HOUSE of FIRE'],['Experiences','Harwood Museum'],['Dining','Juliette'],['Lodging','Hotel Willa']]){
    await choices.getByRole('button',{name:label}).click();
    const card=page.locator('.patron-card');
    await expect(card).toHaveCount(1);
    await expect(card).toContainText(expected);
    await card.getByRole('button',{name:'Add to route'}).click();
    const dialog=page.getByRole('dialog');
    const picker=dialog.getByRole('combobox',{name:'Route',exact:true});
    await expect(picker).toContainText('Morning walk');
    await expect(dialog.getByLabel('Visit date')).toHaveValue('2029-10-11');
    if(label==='Galleries'){
      await expect(dialog.getByLabel('Route name')).toHaveValue('Afternoon out');
      await picker.selectOption({label:'Morning walk · Spark'});
      await expect(dialog.getByLabel('Visit date')).toHaveValue('2029-10-10');
      await picker.selectOption({label:'New route'});
      await expect(dialog.getByLabel('Route name')).toHaveValue('Afternoon out');
      await expect(dialog.getByLabel('Visit date')).toHaveValue('2029-10-11');
    }else await expect(picker.locator('option:checked')).toHaveText(/Afternoon out/);
    if(label==='Lodging'){
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      continue;
    }
    await dialog.getByRole('button',{name:'Add stop'}).click();
    await dialog.getByRole('button',{name:'Keep exploring'}).click();
  }
  const stops=page.locator('.route-builder li');
  await expect(stops.locator('img')).toHaveCount(3);
  await expect(stops.locator('select option:checked')).toHaveText(['1 hr','2 hr','1 hr']);
  await stops.first().getByRole('button',{name:'Move down'}).press('Enter');
  await expect(stops.first()).toContainText('Harwood Museum');
  await page.setViewportSize({width:1600,height:1000});
  await stops.first().locator('.route-grip').dragTo(stops.last());
  await expect(stops.last()).toContainText('Harwood Museum');
  await stops.first().getByRole('combobox').selectOption('45');
  await page.goto('https://visit.test/saved#itineraries');
  await expect(page).toHaveURL(/#routes$/);
  await page.reload();
  await expect(page.locator('.my-routes h2')).toHaveText(['Morning walk','Afternoon out']);
  const routes=page.locator('.my-routes');
  const spark=routes.getByRole('button',{name:'Morning walk'});
  const manual=routes.getByRole('button',{name:'Afternoon out'});
  await expect(routes.locator('h2 button[aria-expanded=false]')).toHaveCount(2);
  await expect(routes.locator('.route-day:visible')).toHaveCount(0);
  await expect(routes.getByRole('link',{name:'Add stops'})).toBeVisible();
  await spark.press('Enter');
  await expect(spark).toHaveAttribute('aria-expanded','true');
  await expect(routes.locator('li img:visible')).toHaveCount(1);
  await manual.click();
  await expect(spark).toHaveAttribute('aria-expanded','false');
  await expect(manual).toHaveAttribute('aria-expanded','true');
  await expect(routes.locator('li img:visible')).toHaveCount(3);
  await expect(routes.locator('select option:checked')).toHaveText(['45 min','1 hr','2 hr']);
  await routes.getByRole('combobox').first().selectOption('90');
  await expect(routes.locator('li:visible').first()).toBeFocused();
  await expect(manual).toHaveAttribute('aria-expanded','true');
  await page.locator('.my-routes').getByRole('button',{name:'Share'}).first().click();
  const body=await page.getByRole('dialog').getByRole('link',{name:'Email'}).getAttribute('href');
  expect(decodeURIComponent(body)).not.toMatch(/Your location|36\.4|-105\.5|Afternoon out/);
  await page.keyboard.press('Escape');
  await expect(manual).toHaveAttribute('aria-expanded','true');
  await manual.press('Space');
  await expect(routes.locator('.route-day:visible')).toHaveCount(0);
  await manual.press('Space');
  await expect(routes.locator('li:visible')).toHaveCount(3);
  for(const width of [320,390,768,1200,1600]){
    await page.setViewportSize({width,height:820});
    await expect(manual).toHaveCSS('font-size','24px');
    await expect(spark).toHaveCSS('font-size','24px');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
  await page.locator('.patron-nav').getByRole('link',{name:'Saved'}).click();
  await expect(page.locator('.route-builder')).toBeVisible();
  await page.goBack();
  await expect(routes.locator('h2 button[aria-expanded=false]')).toHaveCount(2);
  await manual.click();
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  await expect(routes.locator('h2 button[aria-expanded=false]')).toHaveCount(2);
  await manual.click();
  await page.reload();
  await expect(routes.locator('h2 button[aria-expanded=false]')).toHaveCount(2);
});

test('account bookmarks and preferences survive a catalog write and keep private fields off device',async({page})=>{
  await preview(page);
  let state={decisions:{},plans:[]}, version=0;
  await page.route('https://visit.test/api/visit-app/session',route=>route.fulfill({json:{user:{id:'visitor'},signInAvailable:true}}));
  await page.route('https://visit.test/api/visit-app/state',route=>{
    if(route.request().method()==='GET')return route.fulfill({json:{state,version}});
    const next=route.request().postDataJSON();
    if(next.viewer!=='visitor'||next.version!==version)return route.fulfill({status:409});
    state=next.state;
    return route.fulfill({json:{version:++version}});
  });
  await page.goto('https://visit.test/saved#account');
  await expect(page.locator('[data-visit-account]')).toHaveText('Sign out');
  await expect(page.getByRole('button',{name:'Manage sign-in'})).toHaveCount(0);
  await page.getByLabel('Preferred name').fill('Visitor');
  await page.getByRole('button',{name:'Save preferences'}).click();
  await expect(page.getByRole('status').first()).toContainText('Preferences saved');
  await page.goto('https://visit.test/taos/galleries/house-of-fire');
  const bookmark=page.locator('[data-save="/taos/galleries/house-of-fire"]').first();
  await bookmark.click();
  await expect(bookmark).toHaveAttribute('aria-pressed','true');
  expect(state.profile.name).toBe('Visitor');
  expect(state.decisions['/taos/galleries/house-of-fire']).toBe('saved');
  await openSaved(page);
  await expect(page.locator('.patron-card')).toContainText('HOUSE of FIRE');
  expect(await page.evaluate(()=>localStorage.getItem('asw-visit-device-v1'))).toBeNull();
  await page.locator('.patron-nav').getByText('My Collection').click();
  await expect(page.getByText('Artist Studio')).toHaveCount(0);
  await expect(page.getByText('Stripe sandbox for artists')).toHaveCount(0);
});

test('signing back in clears the previous sign-out notice',async({page})=>{
  await preview(page);
  let user={id:'first'};
  await page.route('**/api/visit-app/session',route=>route.fulfill({json:{user,signInAvailable:true}}));
  await page.route('**/api/visit-app/state',route=>route.fulfill({json:{state:{decisions:{},plans:[]},version:0}}));
  await page.route('**/api/visit-app/sign-out',route=>{user=null;return route.fulfill({json:{}});});
  await page.route('**/api/visit-app/sign-in/code',route=>route.fulfill({json:{}}));
  await page.route('**/api/visit-app/sign-in',route=>{user={id:'second'};return route.fulfill({json:{}});});
  await page.goto('https://visit.test/saved#account');
  const account=page.locator('[data-visit-account]');
  await expect(account).toHaveText('Sign out');
  await account.click();
  await expect(page.getByText('Signed out.',{exact:true})).toBeVisible();
  await account.click();
  const dialog=page.getByRole('dialog');
  await dialog.getByLabel('Email address').fill('second@example.test');
  await dialog.getByRole('button',{name:'Email me a code'}).click();
  await dialog.getByLabel('Email code').fill('123456');
  await dialog.getByRole('button',{name:'Sign in'}).click();
  await expect(account).toHaveText('Sign out');
  await expect(page.getByText('Signed out.',{exact:true})).toHaveCount(0);
});

test('missing and failed event photos leave usable text in Discover, Saved, routes and sharing',async({page})=>{
  const day='2029-10-14';
  const missing={...exampleEvent,startDate:day,endDate:day};
  const broken={...missing,id:'broken-photo',title:'Second opening',image:'/assets/event-unavailable.webp'};
  await preview(page,{events:[missing,broken]});
  const check=async selector=>{
    const item=page.locator(selector);
    await expect(item).toBeVisible();
    await expect(item.locator('img')).toHaveCount(0);
    await expect(item).not.toContainText(/null|undefined/);
    expect(await item.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBeTruthy();
  };
  await page.goto('https://visit.test/discover?tab=events');
  const deck=page.locator('.visit-deck');
  await expect(deck).toContainText(missing.title);
  await check('.visit-deck .visit-card');
  await deck.locator('.visit-card').press('ArrowLeft');
  await expect(deck).toContainText(broken.title);
  await check('.visit-deck .visit-card');
  await deck.getByRole('button',{name:'Passed 1'}).click();
  await check('dialog .discover-row');
  await page.keyboard.press('Escape');
  await deck.locator('.inline-save').click();
  await deck.getByRole('button',{name:'Saved 1'}).click();
  await check('dialog .discover-row');
  await page.keyboard.press('Escape');
  await openSaved(page);
  await check('[data-saved-object]');
  await page.goto('https://visit.test/routes?city=taos&event=broken-photo&day='+day);
  const modal=page.getByRole('dialog');
  await check('dialog .route-object');
  await modal.getByRole('button',{name:'Add stop'}).click();
  await modal.getByRole('link',{name:'My Routes'}).click();
  await page.locator('.my-routes h2 button').click();
  await check('.route-stops .route-object');
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'canShare',{value:()=>true});
    Object.defineProperty(navigator,'share',{value:async payload=>{window.shared=payload;}});
  });
  await page.getByRole('button',{name:'Share',exact:true}).click();
  await check('dialog .route-object');
  await expect(modal).toContainText(broken.title);
  await modal.getByRole('button',{name:'Share',exact:true}).click();
  expect(await page.evaluate(()=>window.shared.files)).toBeUndefined();
  expect(await page.evaluate(()=>window.shared.text)).toContain(broken.title);
});

test('route shortcuts leave phone listings clear and yield to the inline desktop action', async ({page}) => {
  await preview(page);
  await page.goto('https://visit.test/santa-fe/food');
  const floating=page.locator('.concierge-launch');
  for (const width of [320,390,768,1140]) {
    await page.setViewportSize({width,height:780});
    await expect(floating).toBeHidden();
    await page.locator('.menu-button').click();
    const shortcut=page.locator('.mobile-menu .planner-link');
    await expect(shortcut).toBeVisible();
    await expect(shortcut).toHaveAttribute('href','/routes?city=santa-fe');
    await page.keyboard.press('Escape');
  }
  await page.setViewportSize({width:1440,height:780});
  await expect(floating).toBeVisible();
  await page.getByRole('searchbox').fill('no matching restaurant');
  await expect(page.locator('.ask-band .button')).toBeInViewport();
  await expect(floating).toBeHidden();
  await page.getByRole('button',{name:'Clear search'}).click();
  await expect(floating).toBeVisible();
  await page.locator('.ask-band').scrollIntoViewIfNeeded();
  await expect(floating).toBeHidden();
  await page.locator('.ask-band .button').click();
  await expect(page.getByRole('combobox',{name:'Explore a city'})).toHaveValue('santa-fe');
});

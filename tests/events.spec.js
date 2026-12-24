import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createCatalog } from '../production/site.mjs';

const upcoming=[
  { id:'opening',title:'Looking west',startDate:'2027-04-02',endDate:'2027-04-02',startTime:'17:00',endTime:'19:30',kind:'opening' },
  { id:'later',title:'Spring printmaking workshop',startDate:'2027-05-08',endDate:'2027-05-08',startTime:'10:00',endTime:'13:00',kind:'event',admission:'$15' },
  { id:'ongoing',title:'An exhibition of cyanotypes',startDate:'2027-03-08',endDate:'2027-05-09',hours:'Tuesday to Sunday, 10 a.m. to 5 p.m.',kind:'exhibition' },
  { id:'santa-fe',title:'Santa Fe studio tour',city:'santa-fe',startDate:'2027-05-08',endDate:'2027-05-08',startTime:'09:00',endTime:'11:00',kind:'event' },
].map(item=>({city:'taos',venue:'Example studio',address:'123 Example Street',source:'https://example.test/show',
  summary:'Meet the printmakers and see how they develop an image.',admission:'Free',image:'/assets/event.webp',
  imageAlt:'Test print on a studio wall',imageCredit:'Example photographer',imageSource:'https://example.test/photo',...item}));
const editorial={day:'2027-04-01',week:upcoming.slice(0,1),upcoming,all:upcoming};
const catalog=createCatalog([], {css:'/catalog.css',icon:'/favicon.svg',script:'/interactions.mjs'});
const styles=(await Promise.all(['dist/styles.css','production/layout.css','production/events.css','production/visit.css']
  .map(path=>readFile(new URL('../'+path,import.meta.url),'utf8')))).join('\n');

test.beforeEach(async({page})=>{
  await page.route('https://events.test/**',route=>{
    const {pathname,searchParams:query}=new URL(route.request().url());
    if(pathname==='/catalog.css')return route.fulfill({contentType:'text/css',body:styles});
    if(pathname==='/interactions.mjs')return route.fulfill({contentType:'text/javascript',path:'production/interactions.mjs'});
    if(pathname==='/assets/event.webp')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="100%" height="100%" fill="#8a4432"/></svg>'});
    if(pathname==='/api/visit-app/session')return route.fulfill({json:{user:null}});
    if(pathname.startsWith('/api/')||pathname.startsWith('/assets/'))return route.abort();
    const {status,html}=catalog.render(pathname,[],{editorial,mobileVisit:true,query});
    return route.fulfill({contentType:'text/html',body:html,status});
  });
});

test('calendar saves, local dates and route links work beyond the first week',async({page})=>{
  await page.goto('https://events.test/taos/whats-on');
  await expect(page.locator('.calendar-row')).toHaveCount(3);
  await expect(page.locator('.event-heading a').first()).toHaveAttribute('href','/discover?city=taos&tab=events');
  await page.getByRole('link',{name:'This weekend'}).click();
  await expect(page.locator('.calendar-row')).toHaveCount(2);
  await page.getByLabel('From',{exact:true}).fill('2027-05-08');
  await page.getByLabel('Through (optional)').fill('2027-05-10');
  await page.getByRole('button',{name:'Show dates'}).click();
  await expect(page.locator('.event-title')).toHaveText(['Spring printmaking workshop','An exhibition of cyanotypes']);
  const exhibit=page.locator('.calendar-row').last();
  await expect(exhibit).toContainText('Tuesday to Sunday');
  await expect(exhibit).toContainText('Free');
  await expect(exhibit).toContainText('123 Example Street');
  await expect(exhibit.locator('img')).toHaveAttribute('alt','Test print on a studio wall');
  await expect(exhibit.getByRole('link',{name:'Add to route'})).toHaveAttribute('href','/routes?city=taos&event=ongoing&day=2027-05-08');
  await expect(page.getByRole('navigation',{name:'Calendar city'}).getByText('Santa Fe')).toHaveAttribute('href','/santa-fe/whats-on?day=2027-05-08&until=2027-05-10');
  await exhibit.getByRole('button').click();
  await expect(exhibit.getByRole('button')).toHaveAttribute('aria-pressed','true');
  await exhibit.getByText('View details').click();
  await expect(page.locator('.event-detail [data-save]')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.event-detail h1')).toHaveText('An exhibition of cyanotypes');
  await expect(page.getByRole('link',{name:'Add to route'})).toHaveAttribute('href','/routes?city=taos&event=ongoing&day=2027-05-08');
  await expect(page.locator('.event-detail img')).toHaveAttribute('alt','Test print on a studio wall');
  await expect(page.getByText('Example photographer')).toHaveCount(0);
  await page.goto('https://events.test/taos/whats-on?day=2027-09-27');
  await expect(page.getByText('No listings for those dates.')).toBeVisible();
  await page.getByText('See all upcoming dates').click();
  await expect(page.locator('.calendar-row')).toHaveCount(3);
});

test('single and repeat dates follow the event details without a leading rule before and after filtering',async({page})=>{
  const show=upcoming[0];
  const repeat={...show,id:'repeat',startDate:'2027-04-03',endDate:'2027-04-03'};
  const single={...show,id:'single',title:'Studio tour',summary:'Explore the studio.'};
  await page.route('https://events.test/taos/whats-on**',route=>{
    const {pathname,searchParams:query}=new URL(route.request().url());
    const {html}=catalog.render(pathname,[],{editorial:{...editorial,upcoming:[show,single,repeat]},query});
    return route.fulfill({contentType:'text/html',body:html});
  });
  for(const filtered of [false,true]) {
    await page.goto('https://events.test/taos/whats-on'+(filtered?'?day='+show.startDate:''));
    const grid=page.locator('.event-grid');
    await expect(grid.locator('.calendar-row')).toHaveCount(2);
    await expect(grid.locator('.event-title')).toHaveText([show.title,single.title]);
    await expect(grid.locator('figcaption,.save-button')).toHaveCount(0);
    await expect(grid).not.toContainText(show.imageCredit);
    const rows=grid.locator('.event-program > ul:last-child > .event-occurrence');
    const displayed=filtered?[show,single]:[show,repeat,single];
    await expect(rows).toHaveCount(displayed.length);
    for(const [i,row] of displayed.entries()) {
      const occurrence=rows.nth(i);
      await expect(occurrence).toHaveCSS('border-top-width',row===repeat?'1px':'0px');
      await expect(occurrence.locator('.calendar-date')).toContainText(row===repeat?'Apr 3, 2027':'Apr 2, 2027');
      await expect(occurrence).toContainText('5:00 p.m. – 7:30 p.m.');
      await expect(occurrence.getByText('View details')).toHaveAttribute('href','/taos/whats-on/'+row.id);
      await expect(occurrence.getByRole('link',{name:'Add to route'})).toHaveAttribute('href','/routes?city=taos&event='+row.id+'&day='+row.startDate);
      await expect(occurrence.locator('.inline-save')).toHaveAttribute('data-save','/taos/whats-on/'+row.id);
    }
    for(const width of [1440,768,390,320]) {
      await page.setViewportSize({width,height:900});
      for(const title of await grid.locator('.event-title').all()) await expect(title).toHaveCSS('font-size','18px');
      const gaps=await grid.locator('.event-program').evaluateAll(programs=>programs.map(program=>
        program.querySelector('.event-occurrence').getBoundingClientRect().top -
        program.querySelector('.event-cost').getBoundingClientRect().bottom));
      expect(gaps[0]).toBeCloseTo(gaps[1],0);
      expect(gaps[0]).toBeLessThanOrEqual(16);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    }
  }
});

test('calendar, event and submission fill the shared grid and fit a narrow screen',async({page})=>{
  for(const path of ['/taos/whats-on','/taos/whats-on/opening','/submit-event?city=santa-fe']) {
    await page.goto('https://events.test'+path);
    for(const width of [1820,1024,768,390,320]){
      await page.setViewportSize({width,height:935});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),path+' at '+width).toBe(width);
      expect(await page.locator('main .full-section').first().evaluate(el=>el.clientWidth)).toBe(Math.min(width,1600));
      if(path.startsWith('/submit')) {
        await expect(page.locator('.event-sample h3')).toHaveCSS('font-size','18px');
        const columns=await page.locator('.event-form-column').evaluateAll(items=>items.map(el=>el.getBoundingClientRect().top));
        expect(columns[0]===columns[1]).toBe(width>900);
      }
    }
  }
});

test('public listings require an image and permission and go to review, with retry and a receipt',async({page})=>{
  const requests=[];
  await page.route('https://events.test/api/editorial/submissions/calendar',async route=>{
    const request=route.request();
    const payload=new Response(request.postDataBuffer(),{headers:{'content-type':request.headers()['content-type']}});
    requests.push({fields:await payload.formData(),headers:request.headers()});
    return requests.length===1 ? route.fulfill({status:422,json:{message:'Check the event details.',fields:{admission:'Confirm the price.'}}}) :
      route.fulfill({status:201,json:{id:'123abc45-fa21-4bcc-82cb-07cb81caf367'}});
  });
  await page.goto('https://events.test/submit-event?city=santa-fe');
  const input=name=>page.locator('.event-form [name="'+name+'"]');
  await expect(input('city')).toHaveValue('santa-fe');
  await expect(input('startTime')).toHaveAttribute('required','');
  await input('kind').selectOption('exhibition');
  await expect(input('startTime')).toBeHidden();
  for(const [key,value] of Object.entries({title:'New work',venue:'Example gallery',source:'https://example.test/open',
    summary:'A fictional event for browser tests.',contact:'example@example.test',organizer:'Example organizer',imageCredit:'Example photographer',
    address:'123 Example Street',startDate:'2027-05-01',hours:'Tuesday to Saturday 10 a.m. to 4 p.m.',admission:'Free',imageAlt:'A gallery wall'})) {
    await input(key).fill(value);
  }
  await expect(input('endDate')).toHaveValue('2027-05-01');
  const picture=async width=>input('image').setInputFiles({name:'photo.png',mimeType:'image/png',buffer:Buffer.from(await page.evaluate(width=>{
    const canvas=document.createElement('canvas');
    canvas.width=width;
    canvas.height=600;
    return canvas.toDataURL().split(',')[1];
  },width),'base64')});
  await picture(600);
  await expect(page.locator('[data-image-status]')).toContainText('1,080 pixels');
  await page.getByRole('button',{name:'Remove image'}).click();
  await picture(1200);
  await expect(page.locator('.event-sample')).not.toContainText('Example photographer');
  await expect(page.locator('[data-image-preview]')).toBeVisible();
  await expect(page.locator('[data-preview-title]')).toHaveText('New work');
  const submit=page.getByRole('button',{name:'Submit for review'});
  await submit.click();
  expect(requests).toHaveLength(0);
  await input('imageRights').check();
  await submit.click();
  await expect(page.locator('[data-editorial-errors]')).toContainText('Confirm the price.');
  await expect(input('title')).toHaveValue('New work');
  await submit.click();
  await expect(page.getByRole('heading',{name:'Sent for review'})).toBeFocused();
  await expect(page.locator('.event-confirm')).toContainText('123ABC45');
  await expect(page.locator('.event-confirm a').first()).toHaveAttribute('href','/santa-fe/whats-on');
  expect(requests).toHaveLength(2);
  expect(requests[0].headers['idempotency-key']).toBeTruthy();
  expect(requests[0].headers['idempotency-key']).toBe(requests[1].headers['idempotency-key']);
  expect(requests[0].fields.has('startTime')).toBe(false);
  expect(requests[0].fields.get('imageRights')).toBe('on');
  expect(requests[0].fields.get('imageCredit')).toBe('Example photographer');
  expect(requests[0].fields.get('image').name).toBe('photo.png');
});

test('one poster covers repeated performances while every date keeps its own actions',()=>{
  const source=upcoming[0];
  const entries=[
    {...source,id:'early',image:'/assets/event-gallery.webp',imageSource:'https://example.test/early'},
    {...source,id:'late',image:'/assets/event-gallery.webp',imageSource:'https://example.test/late',startTime:'20:00',endTime:'22:00'},
    {...source,id:'venue-a',title:'At the venue',venueGroup:source.venue},
    {...source,id:'venue-b',title:'Another performance',venueGroup:source.venue},
  ];
  const {html}=catalog.render('/taos/whats-on',[],{editorial:{...editorial,upcoming:entries}});
  expect(html.match(/src="\/assets\/event-gallery.webp"/g)).toHaveLength(1);
  expect(html).not.toContain('src="/assets/event.webp"');
  for(const row of entries){
    expect(html).toContain('data-save="/taos/whats-on/'+row.id+'"');
    expect(html).toContain('event='+row.id+'&amp;day='+row.startDate);
    expect(html).toContain('href="/taos/whats-on/'+row.id+'"');
  }
});

test('a program without a reviewed photo stays available without borrowing another image', async ({page})=>{
  const rows=[
    {...upcoming[0],id:'one',image:'',title:'A watercolor class'},
    {...upcoming[0],id:'two',image:undefined,title:'A second class'},
    {...upcoming[0],id:'three',image:'/assets/event-concert.webp',title:'A concert'},
  ];
  const feed={...editorial,upcoming:rows,all:rows};
  for (const [path,selector] of [['/taos','.event-lineup'],['/taos/whats-on','.event-grid']]) {
    await page.setContent(catalog.render(path,[],{editorial:feed}).html);
    const grid=page.locator(selector);
    await expect(grid.locator('h3')).toHaveCount(3);
    await expect(grid.locator('img')).toHaveCount(1);
    await expect(grid.locator('img')).toHaveAttribute('src',rows[2].image);
    for(const row of rows) await expect(grid.locator('[data-save="/taos/whats-on/'+row.id+'"]')).toHaveCount(1);
  }
  await page.setContent(catalog.render('/taos/whats-on/one',[],{editorial:feed}).html);
  await expect(page.locator('.event-detail img')).toHaveCount(0);
  await expect(page.locator('.event-detail h1')).toHaveText(rows[0].title);
  await expect(page.locator('.event-detail [data-save]')).toHaveCount(1);
});

test('both city selectors carry only valid calendar dates, including on a phone', async ({ page }) => {
  await page.setViewportSize({width:390, height:844});
  for (const [input, expected] of [
    ['?day=2027-05-08&until=2027-05-10&extra=test', '?day=2027-05-08&until=2027-05-10'],
    ['?day=2027-05-08&until=2027-05-06', '?day=2027-05-08'],
    ['?day=2027-02-30&until=2027-05-10', ''],
  ]) {
    await page.goto('https://events.test/taos/whats-on'+input);
    const destination='/santa-fe/whats-on'+expected;
    await page.locator('.region-button').press('Enter');
    const other = page.getByRole('navigation',{name:'Choose a city'}).getByText('Santa Fe');
    await expect(other).toHaveAttribute('href',destination);
    await expect(page.getByRole('navigation',{name:'Calendar city'}).getByText('Santa Fe')).toHaveAttribute('href',destination);
    await other.press('Enter');
    await expect(page).toHaveURL('https://events.test'+destination);
    await expect(page.locator('h1')).toHaveText('What’s On in Santa Fe');
    await expect(page.locator('input[name=day]')).toHaveValue(expected?'2027-05-08':'');
  }
});

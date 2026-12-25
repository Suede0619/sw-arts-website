import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { createCatalog } from '../production/site.mjs';

const base='https://personal.test';
const source=file=>readFileSync(new URL('../production/'+file,import.meta.url));
const css=['../dist/styles.css','layout.css','visit.css','discovery.css','patron-routes.css','spark.css'].map(source).join('\n');
const photo=source('../dist/assets/gallery-hero.webp');
const gallery='/taos/galleries/first', profile='/taos/artists/studio', event='/taos/whats-on/prints';
const catalog=createCatalog(['taos','santa-fe'].map(city=>({
  id:'first',city,category:'gallery',name:'First Gallery',description:'Exhibition space',locality:'Downtown',
  image:{src:'assets/gallery.webp',alt:'Gallery'},visitContact:{address:'1 Test Lane'},
})),{css:'/styles.css',script:'/interactions.mjs',visitScript:'/visit.mjs'});
const artist={slug:'studio',name:'Example Artist',city:'Taos',bio:'Printmaker.',portrait:{id:'studio'},
  visit:{studio:{address:'1 Example Street, Taos, NM',hours:'Friday afternoons'}},
  works:['River','Hills'].map((title,i)=>({id:title.toLowerCase(),title,medium:'Woodcut',
    images:[{id:title}],viewAt:i?[]:['studio']}))};
const editorial={week:[{id:'prints',kind:'exhibition',title:'Winter prints',city:'taos',venue:'First Gallery',
  startDate:'2029-01-05',endDate:'2029-01-15',summary:'Print exhibition.',admission:'Free'}]};
const state={
  decisions:{[gallery]:'saved','/santa-fe/galleries/first':'passed',[profile]:'saved',[profile+'/river']:'saved',
    [profile+'/hills']:'saved',[event]:'saved','/taos/whats-on/past':'saved'},
  trips:[{id:'daytrip',name:'Gallery walk',stops:[{day:'2029-01-10',href:gallery,duration:90},
    {day:'2029-01-11',href:profile+'/hills',duration:60,destination:'studio'}]},
    {id:'old',name:'Past visit',stops:[{day:'2029-01-09',href:profile+'/river',duration:60,destination:'studio'}]}],
};

// Exercise real markup and modules without reading or writing a live account.
async function openOverview(page,account){
  await page.clock.setFixedTime(new Date('2029-01-10T16:00:00Z'));
  const apiRequests=[];
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url()), path=url.pathname;
    if(url.origin!==base)return route.abort();
    if(route.request().resourceType()==='image')return route.fulfill({contentType:'image/webp',body:photo});
    if(path==='/styles.css')return route.fulfill({contentType:'text/css',body:css});
    if(/^\/[a-z-]+\.mjs$/.test(path))return route.fulfill({contentType:'text/javascript',body:source(path.slice(1))});
    if(path.startsWith('/api/')){
      const endpoint=path.replace('/api/visit-app/','');
      apiRequests.push(endpoint);
      if(endpoint==='sign-out')account=null;
      const json={session:{user:account?{id:'example'}:null,signInAvailable:true},state:{state:account,version:1},'sign-out':{}}[endpoint];
      return json?route.fulfill({json}):route.abort();
    }
    const {status,html}=catalog.render(path,[artist],{mobileVisit:true,query:url.searchParams,editorial});
    return route.fulfill({status,contentType:'text/html',body:html});
  });
  await page.goto(base+'/saved');
  return apiRequests;
}

test('personal totals, interests and upcoming visits reflect only current choices and dates',async({page})=>{
  const requests=await openOverview(page,state);
  const overview=page.locator('.personal-panels');
  await expect(page.locator('.personal-totals dd')).toHaveText(['5','1','2','2']);
  await expect(overview.getByRole('row',{name:'Art & Artists 3 0'})).toBeVisible();
  await expect(overview.getByRole('row',{name:'Galleries 1 1'})).toBeVisible();
  await expect(overview.getByRole('link',{name:'Review 1 past or unavailable save'})).toHaveAttribute('href',base+'/saved#saved');
  await expect(overview.locator('time')).toHaveCount(3);
  await expect(overview.locator('.personal-agenda .personal-entry')).toHaveText([
    /Gallery walk.*1 hr 30 min visiting/,/Gallery walk.*Review 1 stop/,/Winter prints.*Ends/,
  ]);
  await expect(overview.getByRole('link',{name:/Winter prints/})).toHaveAttribute('href',base+event);
  await expect(overview.getByRole('link',{name:'3 saved listings ready to plan'})).toBeVisible();
  await expect(overview.getByRole('link',{name:/Example Artist.*2 saved works/})).toHaveAttribute('href',base+profile);
  await expect(overview).toContainText('1 work available to view in person.');
  for(const width of [1440,1024,768,390,320]){
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
  await page.getByLabel('Filter interests by city').selectOption('santa-fe');
  await expect(overview.getByRole('row',{name:'Galleries 0 1'})).toBeVisible();
  expect(requests).not.toContain('works');
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await expect(overview).toHaveCount(0);
  await expect(page.getByText('Where would you like to go?')).toBeVisible();
});

test('device-only bookmarks give a private overview without a collection or route',async({page})=>{
  await page.addInitScript(id=>localStorage.setItem('asw-visit-device-v1',JSON.stringify({decisions:{[id]:'saved'}})),gallery);
  const requests=await openOverview(page);
  await expect(page.locator('.personal-totals dd')).toHaveText(['1','0','0','0']);
  await expect(page.locator('.personal-art')).toHaveCount(0);
  await expect(page.locator('.personal-agenda')).toContainText('No upcoming routes or saved events.');
  await page.getByLabel('Filter interests by city').selectOption('santa-fe');
  await expect(page.locator('.personal-interests')).toContainText('Save or pass a listing in Santa Fe');
  expect(requests).not.toContain('state');
});

test('two plans on one day count once and scheduled saves stay out of ready-to-plan totals',async({page})=>{
  const day='2029-01-10';
  const plans=[{id:'spark',name:'Museum morning',input:{city:'taos',date:day,start:'plaza',transport:'walk'},
    plan:{stops:[{href:gallery,name:'First Gallery',time:'09:30',endTime:'10:30',duration:60}]}}];
  const trips=[{id:'prints',name:'Prints',stops:[{day,href:event,duration:45}]}];
  await openOverview(page,{plans,trips,decisions:{[gallery]:'saved',[event]:'saved'}});
  await expect(page.locator('.personal-totals dd')).toHaveText(['2','0','2','1']);
  await expect(page.locator('.personal-agenda .personal-entry')).toHaveText([/Prints.*45 min visiting/,/Museum morning.*1 hr visiting/]);
  await expect(page.locator('.personal-agenda')).not.toContainText('ready to plan');
  await page.locator('.personal-agenda .personal-entry').first().click();
  await expect(page.locator('.route-toggle[aria-expanded=false]')).toHaveCount(2);
});

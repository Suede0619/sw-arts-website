import { canRoute, listingIcons } from './listing-icons.mjs';
import { timeRange } from './time-labels.mjs';
import { discovery } from './visit-discover.mjs';
import { patron } from './visit-patron.mjs';
import { localNow, dayAfter, routeView, routeMap } from './visit-map.mjs';
import { demoRoute } from './visit-demo.mjs';
import { collections } from './visit-collection.mjs';
import { profileInterests, visitCategories, visitCity, visitHref, visitMarkets, visitTab, visitTitle } from './visit-routing.mjs';
import { visitEvents } from './visit-events.mjs';

const root = document.querySelector('[data-visit-app]');
const view = root.querySelector('#visit-view');
const dialog = root.querySelector('dialog');
const body = dialog.querySelector('[data-visit-dialog-body]');
const status = root.querySelector('.visit-status');
const data = JSON.parse(root.querySelector('#visit-data').textContent);
const standaloneBase=data.standalone ? new URL('.',location.href) : null;
const paths = new RegExp('^/(?:taos|santa-fe)/(?:artists|galleries|experiences|food|lodging|whats-on)/[a-z0-9-]+(?:/[a-z0-9-]+)?$', 'i');
const deviceKey = 'asw-visit-device-v1';
function deviceState() {
  const modern = read(deviceKey, {});
  const saved = read('asw-saved-v2', []);
  const legacy = Object.fromEntries((Array.isArray(saved) ? saved : [])
    .filter(item => paths.test(item?.href)).map(item => [item.href, 'saved']));
  return { decisions: { ...legacy, ...modern.decisions }, plans: modern.plans || read('asw-itineraries-v1', []),
    trips:modern.trips||[], profile:modern.profile };
}
const indexed = new Map([...data.venues,...data.events,...data.works,...data.soldWorks,...data.profiles].map(item=>[item.id,item]));
let { decisions, plans, trips, profile, following=[] } = deviceState();
// Keep guest routes current if another tab creates or changes one.
window.addEventListener('storage',event=>{
  if(!session.user && (event.key===deviceKey || event.key===null)){
    restore(deviceState());
    updatePlanCount();
    if(tab==='collection' && !dialog.open && !view.contains(document.activeElement))draw();
  }
});
let version = 0;
let session = { user:null, signInAvailable:false, demo:data.demo };
let tab = root.dataset.visitDefault;
let city = visitCity(root.dataset.visitCity), locationPoint, activeDay='Today';
let today, tomorrow, plannedInput, plannedDate, busy=false, editing, routeName='', onDismiss, revision=0;
let calendarCheckedAt=Date.now();
const tomorrowIds = new Set();
const skipped = new Set();
const headerAccount=root.querySelector('[data-visit-account]');
const header=document.querySelector('.site-header');
const planLink=header.querySelector('.plan-link');
function updatePlanCount() {
  const count=Object.values(decisions).filter(value=>value==='saved').length;
  header.querySelector('#plan-count').textContent=count>99?'99+':count;
}

// The visit tabs change city without reloading the catalog header.
function updateHeaderCity() {
  const name=visitMarkets[city].name;
  const submit=document.querySelector('.site-footer [href^="/submit-event"]');
  if(submit)submit.search='?city='+city;
  const region=header.querySelector('.region-button');
  region.replaceChildren(region.querySelector('span'),' '+name);
  for(const a of header.querySelectorAll('.region-menu a')) {
    if(a.pathname==='/'+city) a.setAttribute('aria-current','true');
    else a.removeAttribute('aria-current');
  }
  for(const a of header.querySelectorAll('.desktop-nav a, .mobile-menu a')) {
    a.pathname=a.pathname.replace(/^\/(taos|santa-fe)\//,'/'+city+'/');
  }
  const discover=header.querySelector('.discover-link');
  for(const a of header.querySelectorAll('.account-link'))a.href=new URL(visitHref('collection',city),a.href);
  discover.href=new URL(visitHref('now',city),discover.href);
  const planner=header.querySelector('.planner-link');
  planner.href=new URL(visitHref('plan',city),planner.href);
  planLink.href=new URL(visitHref('collection',city)+'#saved',planLink.href);
}

function read(key,fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}
function store(key,value) {
  try { localStorage.setItem(key,JSON.stringify(value)); return true; }
  catch { return false; }
}
function el(tag,text,className) {
  const node=document.createElement(tag);
  if (text!==undefined && text!==null) node.textContent=text;
  if (className) node.className=className;
  return node;
}
function button(label,call,className) {
  const node=el('button',label,className); node.type='button'; node.addEventListener('click',call);
  return node;
}
function link(label,href,className) {
  const anchor=el('a',label,className);
  if(standaloneBase && href.startsWith('#')){anchor.href=href;return anchor;}
  const url=new URL(href,standaloneBase && href.startsWith('/') ? 'https://artsouthwest.com' : location.origin);
  if (url.origin===location.origin || ['https:','mailto:','sms:'].includes(url.protocol)) anchor.href=url.href;
  if (url.origin!==location.origin) { anchor.target='_blank'; anchor.rel='noopener'; }
  return anchor;
}
function announce(message) { status.textContent=message; }
function heading(title,description) {
  document.title = title + ' | ArtSouthwest';
  view.replaceChildren(el('h1',title));
  if (description) view.append(el('p',description,'visit-muted'));
}
function open(title,content,onClose) {
  dialog.querySelector('h2').textContent=title;
  body.replaceChildren(content);
  onDismiss=onClose;
  if (!dialog.open) dialog.showModal();
}
dialog.addEventListener('close',()=>{ onDismiss?.(); onDismiss=null; });
const money = value => Number.isSafeInteger(value) ? new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(value/100) : '';
function labeled(label,input) { const wrapper=el('label',label);wrapper.append(input);return wrapper; }
function field(tag,name,value,attributes={}) {
  const input=el(tag); input.name=name;
  for(const [key,val] of Object.entries(attributes)) input.setAttribute(key,val);
  if (value!==undefined) input.value=value;
  return input;
}
function choices(name,options,value) {
  const control=field('select',name);
  for (const [id,title] of options) { const option=el('option',title);option.value=id;control.append(option); }
  control.value=value;
  return control;
}
async function request(path, { method='GET',payload,raw } = {}) {
  if (data.standalone) {
    if (path==='/routes') return demoRoute(payload);
    if (path==='/visit-app/session') return { user:null,signInAvailable:false,demo:true };
    throw new Error('This feature uses an ArtSouthwest account on the connected site.');
  }
  const headers={ 'X-Intake-Request':'1' };
  if (raw) headers['Content-Type']='application/octet-stream';
  else if (payload) headers['Content-Type']='application/json';
  const res=await fetch('/api'+path,{method,headers,body:raw || (payload && JSON.stringify(payload)),signal:AbortSignal.timeout(raw ? 55000 : 18000)});
  const value=res.status===204 ? null : await res.json().catch(()=>null);
  if (!res.ok) throw Object.assign(new Error(value?.message || 'Try again in a moment.'),{status:res.status,fields:value?.fields});
  return value;
}
function image(item,className) {
  if (!item.image || !item.image.startsWith('/') || item.image.startsWith('//')) return null;
  const photo=el('img',null,className);
  photo.src=standaloneBase ? new URL(item.image.slice(1),standaloneBase).href : item.image;photo.alt=item.alt||item.title;photo.loading='lazy';
  photo.addEventListener('error',()=>{
    if(item.type==='event' && !item.demo) {
      (photo.closest('a[aria-hidden="true"]') || photo).remove();
      return;
    }
    photo.src=new URL('assets/abstract-study-card.webp',standaloneBase||location.origin).href;
    photo.alt='Decorative artwork';
  },{once:true});
  return photo;
}
function listingPhoto(item) {
  if(!item)return null;
  const photo=image(item);
  if(photo || (item.type==='event' && !item.demo))return photo;
  return image({image:'/assets/abstract-study-card.webp',alt:'Decorative artwork'});
}
function stopItem(stop,market=city) {
  if(stop.kind==='events' || stop.href?.includes('/whats-on/')) {
    return indexed.get(stop.href || '/'+market+'/whats-on/'+stop.id) || {type:'event',title:stop.name};
  }
  if(stop.id==='historic-plaza')return {title:stop.name,image:'/assets/route-taos-plaza-4685cdad08d1.webp',alt:'Trees and storefronts around Taos Plaza'};
  if(stop.id==='sf-plaza')return {title:stop.name,image:'/assets/route-santa-fe-plaza-631925e0b127.webp',alt:'Bandstand on Santa Fe Plaza'};
  return indexed.get(stop.href) || indexed.get('/'+market+'/whats-on/'+stop.id) ||
    data.venues.find(item=>item.city===market && (item.planId===stop.id || item.title===stop.name)) ||
    {title:stop.name,alt:'Southwest landscape illustration',image:'/assets/landscape-study-card.webp'};
}
function mapForRoute(plan,openStop) {
  return routeMap({...plan,city:plan.city||city}, {el,link,button,openStop,key:session.mapsEmbedKey,
    lookup:href=>session.waypoints?.[indexed.get(href)?.planId]});
}
function openStripe(value, hostname) {
  const url=new URL(value);
  if (url.protocol!=='https:' || url.host!==hostname || url.username || url.password) {
    throw new Error('Stripe did not return a valid sandbox link.');
  }
  location.assign(url.href);
}
function details(item) {
  const block=el('div');
  if (item.demo) block.append(el('p','Fictional demo','visit-muted'));
  for(const line of [item.kind,item.area,item.address,item.travel,item.start && [item.start,item.time,item.endTime].filter(Boolean).join(' · '),
    item.end&&item.start!==item.end?'Through '+item.end:'',item.fee,item.medium,item.size,money(item.price),
    item.practice,item.open?'Studio open':'',item.visitingHours,item.galleries?.length?'Galleries: '+item.galleries.join(', '):'', item.description]) {
    if (line) block.append(el('p',line));
  }
  if (item.type==='place') {
    const related=data.events.filter(event=>event.city===item.city && event.area?.toLowerCase()===item.title.toLowerCase());
    if (related.length) {
      block.append(el('h3','Upcoming here'));
      for(const event of related) block.append(link(event.title,event.link,'button secondary'));
    }
  }
  const actions=el('div',null,'visit-actions');
  if (item.link) actions.append(link(item.type==='work'?'View artwork':'View details',item.link,'button secondary'));
  if (item.website?.startsWith('https://')) actions.append(link('Artist website',item.website,'button secondary'));
  if ((item.type==='place' && item.address) || item.type==='event') {
    const map='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(item.address || (item.area || item.title)+', '+(item.city==='taos'?'Taos':'Santa Fe')+', NM');
    actions.append(link('Directions',map,'button secondary'));
  }
  if (item.demo && item.type==='work') actions.append(button('Demo checkout',()=>account.demoCheckout(item),'button'));
  if (item.type==='artist') {
    if (item.demo) actions.append(el('span','Messaging unavailable for demo artists.','visit-muted'));
    else if (/^(https:\/\/|mailto:)/i.test(item.contact||'')) actions.append(link('Message to arrange a studio visit',item.contact,'button secondary'));
  }
  if (!item.demo && item.link){
    const saved=decisions[item.id]==='saved';
    actions.append(listingIcons(widgets,item,{saved,onRoute:()=>planner.add(item),onSave:async()=>{
      await decision(item.id,saved?null:'saved');
      dialog.close();
    }}));
  }
  block.append(actions);
  return block;
}
const widgets={ stopItem,mapForRoute,el,button,field,choices,labeled,link,open,dialog,view,heading,image,listingPhoto,announce,request,money,indexed,details,store,read,openStripe };
const visitState={
  city:()=>city, setCity, now:()=>localNow().date, href:name=>visitHref(name,city,data.standalone),
  following:()=>following, trips:()=>trips, profile:()=>profile||{}, events:()=>data.events, apply, choose:decision,
  session:()=>session, plans:()=>plans, decisions:()=>decisions, ready:()=>routesReady,
  signIn:()=>showSignIn(),
  hasGuestSaves:()=>{const guest=deviceState();return Boolean(guest.trips.length||guest.plans.length||Object.keys(guest.decisions).length);},
  importSaves:async()=>{if(await importDevice(deviceState())){draw();announce('Device saves imported.');}},
  refresh:()=>draw(),
  openPlan:record=>{
    setCity(visitCity(record.input.city));
    resetRoute();
    editing=record.id;routeName=record.name;
    input={...input,...record.input,interests:record.input.interests||legacyInterests(record.input.interest)};
    today=removeLocation(record.plan); tomorrow=removeLocation(record.tomorrow);
    plannedInput={...input}; plannedDate=record.input.date;
    activeDay='Today'; activate('plan');
    announce('Saved route opened. Rebuild it to check hours for a new date.');
  },
  removePlan:id=>apply({removePlan:id}),
  removeChoice:id=>decision(id,null),
};
const account=collections(widgets,visitState);
const planner=patron(widgets,visitState,account);
const discover=discovery(widgets,visitState,planner,account,data);
let syncing=Promise.resolve();
function currentState(){return {decisions,plans,trips,profile,following};}
function restore(state){
  ({decisions={},plans=[],trips=[],profile,following=[]}=state);
}
function combined(old,added,max) {
  const together=[...old,...added.filter(item=>!old.some(existing=>existing.id===item.id))];
  if(together.length>max)throw Error('Remove an older route before adding another.');
  return together;
}

function changed(state,change) {
  if(change.routeChange)change={...change,...change.routeChange(state)};
  if (change.choice) {
    const [id,value]=change.choice;
    const entries={...state.decisions};
    if (value) entries[id]=value; else delete entries[id];
    state.decisions=entries;
  }
  if(change.follow){
    const [id,active]=change.follow;
    const list=new Set(state.following||[]);
    if(active)list.add(id);else list.delete(id);
    if(list.size>100)throw Error('You can follow up to 100 collectors.');
    state.following=[...list];
  }
  if(change.profile)state.profile=change.profile;
  if(change.trip)state.trips=combined([change.trip],state.trips||[],24);
  if(change.removeTrip)state.trips=state.trips.filter(trip=>trip.id!==change.removeTrip);
  if(change.plan)state.plans=combined([change.plan],state.plans,12);
  if(change.removePlan) state.plans=state.plans.filter(item=>item.id!==change.removePlan);
  if(change.import){
    const guest=change.import;
    state={...state,decisions:{...guest.decisions,...state.decisions},plans:combined(state.plans,guest.plans,12),
      trips:combined(state.trips||[],guest.trips,24),profile:state.profile||guest.profile};
  }
  return state;
}
async function apply(change) {
  if (!session.user) {
    const next=changed(currentState(),change);
    const persisted=store(deviceKey,next);
    if (persisted && change.choice && change.choice[1] !== 'saved') {
      const saved = read('asw-saved-v2', []);
      if (Array.isArray(saved)) store('asw-saved-v2', saved.filter(item => item?.href !== change.choice[0]));
    }
    if (!persisted && !change.choice) return Promise.reject(new Error('This browser couldn’t save the change.'));
    restore(next); return Promise.resolve(persisted);
  }
  const viewer=session.user.id, load=sessionLoad;
  const currentViewer=()=>load===sessionLoad && session.user?.id===viewer;
  syncing=syncing.catch(()=>{}).then(async ()=>{
    if (!currentViewer()) return;
    let next=changed(currentState(),change);
    for(let attempt=0;attempt<2;attempt++) {
      try {
        const saved=await request('/visit-app/state',{method:'PUT',payload:{state:next,version,viewer}});
        if (!currentViewer()) return;
        version=saved.version; restore(next);
        return;
      } catch(error) {
        if (!currentViewer()) return;
        if (error.status!==409 || attempt) throw error;
        const current=await request('/visit-app/state');
        if (!currentViewer()) return;
        // Even a rejected duplicate must leave the matching state and version together.
        restore(current.state);version=current.version;
        if(change.trip || change.plan){
          draw();
          throw Error('Your routes changed elsewhere. Review the latest stops and try again.');
        }
        next=changed(current.state,change);
      }
    }
  });
  return syncing;
}
async function decision(id,value,animation) {
  try {
    const persisted=await apply({choice:[id,value]});
    if (value==='saved') announce(persisted===false?'Saved for this visit only.':'Added to Saved.');
    if (value==='passed') announce(persisted===false?'Passed for this visit only.':'Passed.');
  } catch(error) { announce(error.message); }
  await animation;
  draw();
}
async function importDevice(guest) {
  const viewer=session.user?.id, load=sessionLoad;
  if(!viewer)return false;
  await apply({import:guest});
  if(load!==sessionLoad || session.user?.id!==viewer)return false;
  try { for(const key of [deviceKey,'asw-saved-v2','asw-itineraries-v1'])localStorage.removeItem(key); }
  catch { announce('Some local copies remain on this device.');return false; }
  return true;
}
// A return from the browser's page cache can overlap a sign-out or another sign-in.
let sessionLoad=0;
let routesReady;
function loadSession(importSaves=false,restored=false) {
  return routesReady=readSession(importSaves,restored);
}
async function readSession(importSaves,restored) {
  const load=++sessionLoad;
  try {
    const current=await request('/visit-app/session');
    if(load!==sessionLoad)return;
    if (session.user && session.user.id!==current.user?.id) resetViewer();
    session=current;
    if (session.user) {
      const result=await request('/visit-app/state');
      if(load!==sessionLoad)return;
      restore(result.state);version=result.version;
      const guest=deviceState();
      if(importSaves && (Object.keys(guest.decisions).length||guest.plans.length||guest.trips.length||guest.profile)){
        try{await importDevice(guest);} catch(error){announce('Your device saves are still here. '+error.message);}
      }
    } else {
      restore(deviceState());
    }
    if(load!==sessionLoad)return;
    updatePlanCount();
    headerAccount.textContent=session.user?'Sign out':'Sign in';
    headerAccount.hidden=!session.user && !session.signInAvailable;
    if(!new URLSearchParams(location.search).has('city') && tab==='collection' && profile?.city)setCity(visitCity(profile.city));
    if (tab==='plan' && !touched && !today && !busy && !view.contains(document.activeElement)) {
      input=initialInput();draw();
    } else if (tab==='collection' || (restored && tab!=='plan') || session.user && !busy && !view.contains(document.activeElement)) draw();
  } catch {
    if(load!==sessionLoad)return;
    session={user:null};headerAccount.hidden=true;restore(deviceState());resetViewer();draw();announce('Could not reach your account. Showing device saves.');
  }
}
function resetViewer(){
  resetRoute();
  planner.reset();account.reset();touched=false;
  dialog.close();body.replaceChildren();announce('');
}
async function signOut() {
  headerAccount.disabled=true;
  try {
    await syncing.catch(()=>{});
    await request('/visit-app/sign-out',{method:'POST',payload:{}});
    session={user:null};restore(deviceState());resetViewer();draw();
    await loadSession();announce('Signed out.');
  } catch(error) {announce(error.message);}
  finally {headerAccount.disabled=false;}
}
function showSignIn() {
  const content=el('div');
  if (!session.signInAvailable) content.append(el('p','Account sign-in isn’t available on this preview. Your choices save on this device.'));
  else {
    const form=el('form');
    const email=field('input','email','',{type:'email',required:'',autocomplete:'email'});
    const otp=field('input','otp','',{type:'text',inputmode:'numeric',autocomplete:'one-time-code',pattern:'[0-9]{6}',maxlength:'6'});
    const codeLabel=labeled('Email code',otp);codeLabel.hidden=true;
    const go=el('button','Email me a code','button');
    const message=el('p');message.setAttribute('role','status');
    const resend=button('Use a different email or resend',()=>{
      sent=false;email.readOnly=false;codeLabel.hidden=true;otp.required=false;otp.value='';go.textContent='Email me a code';resend.hidden=true;email.focus();
    });resend.hidden=true;
    let sent=false;
    form.append(labeled('Email address',email),codeLabel,go,resend,message);
    form.addEventListener('submit',async event=>{
      event.preventDefault();go.disabled=true;
      try {
        if (sent) {
          await request('/visit-app/sign-in',{method:'POST',payload:{email:email.value,otp:otp.value}});
          announce('');
          await loadSession(true);draw();dialog.close();
        } else {
          await request('/visit-app/sign-in/code',{method:'POST',payload:{email:email.value}});
          sent=true;codeLabel.hidden=false;otp.required=true;email.readOnly=true;resend.hidden=false;go.textContent='Sign in';
          message.textContent='Check your email for the six-digit code.';otp.focus();
        }
      } catch(error) {message.textContent=error.message;}
      finally {go.disabled=false;}
    });
    content.append(form);
  }
  open('Sign in to ArtSouthwest',content);
}
headerAccount.addEventListener('click',()=>session.user?signOut():showSignIn());
function setCity(next) {
  if(next===city) return;
  city=next;locationPoint=undefined;editing=null;routeName='';revision++;
  updateHeaderCity();
  input={...input,start:visitMarkets[city].landmarks[0][0]};
  today=null;tomorrow=null;plannedInput=null;plannedDate=null;activeDay='Today';
  tomorrowIds.clear();skipped.clear();
}
function citySelect() {
  const select=choices('city',[['taos','Taos'],['santa-fe','Santa Fe']],city);
  select.addEventListener('change',()=>{
    setCity(visitCity(select.value));
    if(!data.standalone) history.replaceState(null,'',visitHref(tab,city));
    draw();view.querySelector('select[name=city]')?.focus();
  });
  return labeled('Explore a city',select);
}
async function refreshCalendar() {
  if (data.standalone || !['now','lineup','collection','plan'].includes(tab) || Date.now()-calendarCheckedAt<90000) return;
  calendarCheckedAt=Date.now();
  try {
    const { entries }=await request('/editorial/calendar');
    const events=visitEvents(entries,data.venues);
    for (const event of data.events) indexed.delete(event.id);
    for (const event of events) indexed.set(event.id,event);
    data.events=events;
    if (['now','lineup'].includes(tab) && !dialog.open && !discover.pending() && !view.querySelector('.is-dragging')) draw();
  } catch { /* Keep the last reviewed calendar if refresh is unavailable. */ }
}
const legacyInterests=interest=>interest==='art'?['art','galleries']:interest==='history'?['art','experiences']:['art','food'];
function initialInput(){
  const favorites=visitCategories.map(([key])=>key).filter(key=>profileInterests[key].some(value=>profile?.interests?.includes(value)));
  const now=localNow(new Date(Date.now()+5*60000)), afterHours=now.time>='16:30';
  return {date:afterHours?dayAfter(now.date):now.date,startTime:afterHours||now.time<'10:00'?'10:00':now.time,
    start:visitMarkets[city].landmarks[0][0],hours:'3',interest:'mixed',interests:favorites.length?favorites:['art','food'],transport:'walk',preference:''};
}
let input=initialInput(), touched=false;
function resetRoute(){
  revision++;editing=null;routeName='';locationPoint=undefined;today=null;tomorrow=null;plannedInput=null;plannedDate=null;
  activeDay='Today';tomorrowIds.clear();skipped.clear();input=initialInput();
}
function planForm() {
  const form=el('form');
  const fields=el('div',null,'visit-field-grid');
  const market=visitMarkets[city];
  const duration=[['1','1 hour'],['1.5','90 minutes'],['2','2 hours'],['2.5','2½ hours'],['3','3 hours'],['3.5','3½ hours'],['4','4 hours'],
    ['4.5','4½ hours'],['5','5 hours'],['5.5','5½ hours'],['6','6 hours'],['6.5','6½ hours'],['7','7 hours'],['7.5','7½ hours'],['8','8 hours']];
  form.className='spark-form';
  fields.append(citySelect(),labeled('Visit date',field('input','date',input.date,{type:'date',min:localNow().date,required:''})),
    labeled('Start time',field('input','startTime',input.startTime,{type:'time',min:'08:00',max:'22:59',required:''})),
    labeled('Starting point',choices('start',market.landmarks,input.start)),
    labeled('Time available',choices('hours',duration,input.hours)),
    labeled('Getting around',choices('transport',[['walk','Walking'],['drive','Driving']],input.transport)));
  const interests=el('fieldset',null,'spark-interests');
  interests.append(el('legend','Interests · choose any'));
  for(const [key,label] of visitCategories) {
    const check=field('input','interests',key,{type:'checkbox'});
    check.checked=input.interests.includes(key);
    const option=el('label');option.append(check,label);interests.append(option);
  }
  const start=fields.querySelector('[name=start]');
  start.disabled=Boolean(locationPoint);
  if(locationPoint)start.replaceChildren(el('option','Current location'));
  const locate=button(locationPoint?'Use selected landmark instead':'Use my current location',()=>{
    if (locationPoint) {locationPoint=undefined;draw();return;}
    if (!navigator.geolocation) return announce('Location is unavailable. Choose a starting point.');
    const askedAt=revision;
    navigator.geolocation.getCurrentPosition(({coords})=>{
      if(askedAt!==revision||market!==visitMarkets[city]) return;
      const [south,north,west,east]=market.bounds;
      if(coords.latitude<south||coords.latitude>north||coords.longitude<west||coords.longitude>east) {
        announce('You’re outside the '+market.name+' planner area. Choose a local landmark.');
        return;
      }
      locationPoint=[coords.latitude,coords.longitude];draw();announce('Using your location for this route.');
    },()=>announce('Location is unavailable. Choose a starting point.'),{timeout:8000,maximumAge:30000});
  });
  const locationOptions=el('div');
  const notice=el('p','If you use your current location, Google Maps receives it when its map opens. Choose a landmark to keep your location private.','visit-muted');
  notice.id='spark-location';
  locate.setAttribute('aria-describedby',notice.id);
  locationOptions.append(notice,locate);
  form.append(fields,locationOptions);
  const notes=field('input','preference',input.preference,{maxlength:'180',autocomplete:'off',placeholder:'Include a stop for lunch'});
  form.append(interests,labeled('Anything else to consider?',notes));
  const help=el('p',session.aiAvailable?'Spark may share your notes and preferences with a service that compares routes. Leave out personal information.':
    'Spark uses catalog hours and travel estimates. Try “include lunch” or “skip lunch”.','visit-muted spark-help');
  const go=el('button',busy?'Building route…':today?'Rebuild route':'Build route','button');
  const actions=el('div',null,'visit-actions');
  actions.append(go);
  if(today)actions.append(button('Start over',()=>{resetRoute();draw();}));
  form.append(help,actions);
  for(const control of form.elements)if(busy)control.disabled=true;
  function update() {
    touched=true;
    const values=new FormData(form);
    values.delete('city');
    const settings=Object.fromEntries(values);
    input={...input,...settings,interests:values.getAll('interests')};
  }
  form.addEventListener('input',update);
  form.addEventListener('submit',async event=>{
    event.preventDefault();update();
    if(!input.interests.length){
      help.textContent='Choose at least one interest.';announce(help.textContent);
      form.querySelector('[name=interests]').focus();return;
    }
    const before=today;
    const message=await build();announce(message);
    if(tab!=='plan')return;
    if(!today||today===before||!plannedInput||plannedInput.date!==input.date){
      view.querySelector('.spark-help').textContent=message;
      return;
    }
    const output=view.querySelector('.spark-output');
    if(output){
      output.focus({preventScroll:true});
      if(output.getBoundingClientRect().top>window.innerHeight*.65)output.scrollIntoView({block:'start'});
    }
  });
  return form;
}
async function requestPlan(payload) {
  return request('/routes',{method:'POST',payload});
}
async function build({first,swap,move,bring}={}) {
  if (busy) return 'The route is still updating.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date||'') || !/^\d{2}:\d{2}$/.test(input.startTime||'')) {
    return 'Choose a visit date and start time.';
  }
  busy=true;
  const routeCity=city, generation=revision;
  view.setAttribute('aria-busy','true');
  if (tab==='plan' && !dialog.open) draw();
  const previousToday=today, previousTomorrow=tomorrow;
  const deferred=new Set(tomorrowIds);
  const omitted=new Set(skipped);
  if (move) deferred.add(move);
  if (bring) { deferred.delete(bring);omitted.delete(bring); }
  if (swap) omitted.add(swap);
  try {
    const adjusting=first||swap||move||bring;
    const priorities=[...new Set([...(first?[first]:[]),
      ...(adjusting?today?.stops.map(stop=>stop.id)||[]:[]),...deferred])].filter(id=>!omitted.has(id)).slice(0,24);
    const date=input.date;
    const requestInput={...input, city:routeCity, location:locationPoint, priority:priorities,
      avoid:[...new Set([...deferred,...omitted])].slice(0,24), first, only:Boolean(move)&&priorities.some(id=>!deferred.has(id)),
      retain:swap ? (previousToday?.stops||[]).map(stop=>stop.id).filter(id=>id!==swap) : [] };
    let next=await requestPlan(requestInput);
    if(generation!==revision) return '';
    if (move && previousToday?.stops.length===1 && !next.stops.length) {
      next={...next,note:'This stop moved to the next day. Add another priority or rebuild for today.'};
    }
    if (!next.stops.length && (first||swap)) return next.note;
    const selected=new Set(next.stops.map(stop=>stop.id));
    const overflow=[...deferred].filter(id=>!selected.has(id));
    const nextDate=dayAfter(date);
    const following=overflow.length ? await requestPlan({...requestInput,location:undefined,date:nextDate,startTime:'10:00',first:undefined,avoid:[],retain:[],
      priority:overflow,only:true,afternoonCutoff:false}) : null;
    if(generation!==revision) return '';
    if (move && !following?.stops.some(stop=>stop.id===move)) return 'That stop does not fit on the next day. The existing route is still here.';
    if (bring && !selected.has(bring)) return 'That stop does not fit the first day. The existing route is still here.';
    today=next;tomorrow=following;
    tomorrowIds.clear();for(const id of deferred) tomorrowIds.add(id);
    skipped.clear();for(const id of omitted) skipped.add(id);
    plannedInput={...input,city:routeCity};plannedDate=date;
    activeDay=move?'Tomorrow':'Today';
    if (!next.stops.length && !following?.stops.length) return next.note;
    return '';
  } catch(error) {
    if(generation===revision) {today=previousToday; tomorrow=previousTomorrow;}
    return error.message;
  } finally {
    busy=false;view.removeAttribute('aria-busy');if(tab==='plan')draw();
  }
}
function showStop(plan,index) {
  const stop=plan.stops[index];
  const detail=el('div');
  const item=stopItem(stop);
  const photo=image(item,'visit-detail-image');
  if(photo)detail.append(photo);
  if(item.link)detail.append(link('View listing',item.link,'button secondary'));
  detail.append(el('p',timeRange(stop.time,stop.endTime)),el('p',stop.street),el('p',stop.reason),el('p',stop.availability));
  if (!item.link && stop.source?.startsWith('https://')) detail.append(link('Official site',stop.source,'button secondary'));
  const actions=el('div',null,'visit-actions');
  const act=(label,change)=>button(label,async event=>{
    event.currentTarget.disabled=true;
    announce(await build(change));dialog.close();view.focus();
  });
  if (activeDay==='Tomorrow') actions.append(act('Move to first day',{first:stop.id,bring:stop.id}));
  else {
    if(index>0) actions.append(act('Go here first',{first:stop.id}));
    actions.append(act('Move to next day',{move:stop.id}),act('Swap this stop',{swap:stop.id}));
  }
  detail.append(actions);open(stop.name,detail);
}
function removeLocation(plan) {
  if (plan?.origin!=='Your location') return plan;
  const { originPoint, map, ...safe }=plan;
  return {...safe,origin:'Your original starting point'};
}
const dayLabel=value=>new Date(value+'T12:00:00Z').toLocaleDateString('en-US',{
  timeZone:'UTC',weekday:'short',month:'short',day:'numeric',year:'numeric',
});
function savedHref(section) {
  return (data.standalone?'':visitState.href('collection'))+'#'+section;
}
function drawPlan() {
  heading(visitTitle(tab,city));
  const layout=el('div',null,'patron-pair spark-layout');
  const tools=el('section'), result=el('section',null,'spark-output');
  result.tabIndex=-1;
  const form=planForm();
  tools.append(el('p','Choose your starting point, time and interests. Spark will suggest stops in '+visitMarkets[city].name+'.'),form);
  layout.append(tools,result);view.append(layout);
  if (!today) {
    const preview=el('article',null,'spark-intro');
    const saved=planner.saved().filter(item=>item.city===city&&!item.demo);
    const hero=saved.find(item=>item.image) || (!saved.some(item=>item.type==='event') &&
      data.venues.find(item=>item.city===city && item.kind==='Gallery' && item.image));
    const photo=hero && image(hero);
    if(photo)preview.append(photo);
    const text=el('div');
    text.append(el('p','From Saved','eyebrow'),el('h2','Pick your own stops'),
      el('p','Choose the places you’ve saved, set visit times and drag stops into order. Both options save to My Routes.'));
    const actions=el('div',null,'visit-actions');
    actions.append(link('Build from Saved',savedHref('saved'),'button secondary'),link('My Routes',savedHref('routes'),'button secondary'));
    text.append(actions);preview.append(text);result.append(preview);
  } else {
    if(tomorrow?.stops.length) {
      const actions=el('div',null,'visit-actions');
      for(const day of ['Today','Tomorrow']) {
        const pick=button(dayLabel(day==='Today'?plannedDate:dayAfter(plannedDate)),()=>{
          activeDay=day;draw();view.querySelector('.spark-output [aria-pressed=true]')?.focus();
        });
        pick.setAttribute('aria-pressed',String(day===activeDay));actions.append(pick);
      }
      result.append(actions);
    }
    const route=activeDay==='Today'?today:tomorrow;
    const date=activeDay==='Today'?plannedDate:dayAfter(plannedDate);
    result.setAttribute('aria-label','Spark itinerary for '+dayLabel(date));
    result.setAttribute('aria-describedby','spark-summary');
    const {area,extras}=planner.additions(sparkRecord(),date);
    result.append(routeView({extras,plan:{...route,transport:plannedInput.transport},date,label:dayLabel(date),
      openStop:index=>showStop(route,index),el,button,image,stopItem,mapForRoute}));
    if(area)result.append(area);
    if(today.stops.length || tomorrow?.stops.length)result.append(saveForm());
  }
  const calendar=el('section');view.append(calendar);
  function showDates(){calendar.replaceChildren();planner.lineup(calendar,input.date);}
  form.elements.date.addEventListener('change',showDates);showDates();
}
function sparkRecord() {
  const {date,startTime,start,hours,interest,interests,transport,city:planCity}=plannedInput;
  const record={id:editing,input:{date,startTime,start,hours,interest,interests,transport,city:planCity||city},
    plan:removeLocation(today),...(tomorrow?.stops.length ? {tomorrow:removeLocation(tomorrow)} : {})};
  return planner.withAdditions(record,plans.find(plan=>plan.id===editing));
}
function saveForm() {
  const form=el('form',null,'spark-save');
  const name=field('input','name',routeName,{maxlength:'80',placeholder:visitMarkets[city].name+' route'});
  name.addEventListener('input',()=>{routeName=name.value;});
  const control=el('button',editing?'Update route':'Save route','button');
  control.disabled=busy;
  form.append(labeled('Route name',name),control);
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(!plannedInput || busy)return;
    control.disabled=true;
    try {
      await apply({plan:{...sparkRecord(),id:editing||crypto.randomUUID(),name:name.value.trim()||visitMarkets[city].name+' route'}});
      resetRoute();
      history.pushState(null,'',savedHref('routes'));
      tab='collection';draw();view.focus();window.scrollTo(0,0);
      announce(session.user?'Route saved to your account.':'Route saved on this device.');
    } catch(error) {announce(error.message);}
    finally {control.disabled=false;}
  });
  return form;
}
function draw() {
  root.dataset.mode=tab;
  updatePlanCount();
  root.querySelector('[data-visit-catalog]').href=(data.standalone?'https://artsouthwest.com':'')+'/'+city;
  const other=root.querySelector('[data-visit-other]');
  other.hidden=tab==='collection';
  other.href=tab==='plan'?visitState.href('now'):visitState.href('plan');
  other.textContent=tab==='plan'?'Discover':'Build with Spark';
  if(tab==='plan')drawPlan();
  else if(tab==='collection')planner.draw();
  else discover.draw();
  refreshCalendar();
}
function activate(section, { replace=false, showSaved=false }={}) {
  tab=section;

  const route=showSaved && data.standalone?'#saved':visitHref(section,city,data.standalone)+(showSaved?'#saved':'');
  history[replace?'replaceState':'pushState'](null,'',route);
  draw();view.focus({preventScroll:true});window.scrollTo(0,0);
}
function fromRoute() {
  if(!data.standalone && location.pathname==='/plan')history.replaceState(null,'','/routes'+location.search+location.hash);
  if(location.hash==='#itineraries')history.replaceState(null,'','#routes');
  const path=data.standalone?'/discover':location.pathname.replace(/\/$/,'');
  return visitTab(path,new URLSearchParams(location.search),location.hash);
}
if(!data.standalone) planLink.addEventListener('click',event=>{
  if(event.altKey||event.metaKey||event.ctrlKey||event.shiftKey) return;
  event.preventDefault();
  activate('collection',{showSaved:true});
});
addEventListener('popstate',()=>{
  const next=visitCity(new URLSearchParams(location.search).get('city'));
  if(!data.standalone) setCity(next);
  tab=fromRoute();draw();
});
window.addEventListener('pageshow',event=>{ if(event.persisted) loadSession(false,true); });
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshCalendar();});

tab=fromRoute();draw();
loadSession().then(()=>{
  const query=new URLSearchParams(location.search);
  if(tab!=='plan')return;
  if(query.has('stop')){
    const item=indexed.get(query.get('stop'));
    history.replaceState(null,'',visitHref('plan',city));
    if(!canRoute(item) || item.city!==city || item.type==='event'){
      announce('This listing has no available visit location. Check its details before planning a stop.');
      return;
    }
    planner.add(item);
    return;
  }
  if(!query.has('event'))return;
  const event=indexed.get('/'+city+'/whats-on/'+query.get('event'));
  if(!event){announce('This listing is no longer available.');return;}
  const day=query.get('day');
  if(day>=event.start && day<=event.end && day>=localNow().date)input.date=day;
  history.replaceState(null,'',visitHref('plan',city));draw();planner.add(event,input.date);
});

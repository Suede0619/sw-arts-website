import { patron, when } from './visit-patron.mjs';
import { localNow, dayAfter, routeView, travel } from './visit-map.mjs';
import { demoRoute } from './visit-demo.mjs';
import { collections } from './visit-collection.mjs';
import { visitCity, visitHref, visitMarkets, visitTab, visitTitle } from './visit-routing.mjs';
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
const indexed = new Map([...data.venues,...data.events,...data.works,...data.profiles].map(item=>[item.id,item]));
let { decisions, plans, trips, profile, following=[] } = deviceState();
let version = 0;
let session = { user:null, signInAvailable:false, demo:data.demo };
let tab = root.dataset.visitDefault;
let city = visitCity(root.dataset.visitCity), artSection='Art', locationPoint, flipped, activeDay='Today';
let today, tomorrow, plannedInput, plannedDate, busy=false, pinned, closeSpeech;
let actionPending=false;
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
  if (url.origin===location.origin || ['https:','mailto:'].includes(url.protocol)) anchor.href=url.href;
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
  closeSpeech=onClose;
  if (!dialog.open) dialog.showModal();
}
dialog.addEventListener('close',()=>{ closeSpeech?.(); closeSpeech=null; });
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
    if (path==='/itinerary') return demoRoute(payload);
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
  return photo;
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
  if (item.credit)block.append(el('small',item.credit,'visit-muted'));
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
      for(const event of related) block.append(link(event.title,event.link,'text-link'));
    }
  }
  const actions=el('div',null,'visit-actions');
  if (item.link) actions.append(link(item.type==='work'?'View artwork':'View details',item.link,'text-link'));
  if (item.website?.startsWith('https://')) actions.append(link('Artist website',item.website,'text-link'));
  if ((item.type==='place' && item.address) || item.type==='event') {
    const map='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(item.address || (item.area || item.title)+', '+(item.city==='taos'?'Taos':'Santa Fe')+', NM');
    actions.append(link('Directions',map,'text-link'));
  }
  if (item.demo && item.type==='work') actions.append(button('Demo checkout',()=>account.demoCheckout(item),'button'));
  if (item.type==='artist') {
    if (item.demo) actions.append(el('span','Messaging unavailable for demo artists.','visit-muted'));
    else if (/^(https:\/\/|mailto:)/i.test(item.contact||'')) actions.append(link('Message to arrange a studio visit',item.contact,'text-link'));
  }
  if (!item.demo && ['place','event'].includes(item.type))actions.append(button('Add to itinerary',()=>planner.add(item)));
  if (item.planId) actions.append(button('Add to my route',()=>{
    decision(item.id,'saved');dialog.close();activate('plan');announce(item.title+' added to your route priorities.');
  }));
  block.append(actions);
  return block;
}
const widgets={ el,button,field,choices,labeled,link,open,dialog,view,heading,image,announce,request,money,indexed,details,store,read,openStripe };
const visitState={
  city:()=>city, setCity, now:()=>localNow().date, href:name=>visitHref(name,city,data.standalone),
  following:()=>following, trips:()=>trips, profile:()=>profile||{}, events:()=>data.events, apply, choose:decision,
  session:()=>session, plans:()=>plans, decisions:()=>decisions,
  signIn:()=>showSignIn(),
  refresh:()=>draw(),
  openPlan:record=>{
    setCity(visitCity(record.input.city));
    input={...record.input};
    today=record.plan; tomorrow=record.tomorrow;
    plannedInput={...input}; plannedDate=record.input.date;
    activeDay='Today'; activate('plan');
    announce('Saved route opened. Rebuild it to check hours for a new date.');
  },
  removePlan:id=>apply({removePlan:id}),
  removeChoice:id=>decision(id,null),
};
const account=collections(widgets,visitState);
const planner=patron(widgets,visitState,account);
let syncing=Promise.resolve();
function currentState(){return {decisions,plans,trips,profile,following};}
function restore(state){
  ({decisions={},plans=[],trips=[],profile,following=[]}=state);
}
function combined(old,added,max) {
  const together=[...old,...added.filter(item=>!old.some(existing=>existing.id===item.id))];
  if(together.length>max)throw Error('Remove an older itinerary before adding another.');
  return together;
}

function changed(state,change) {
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
  const viewer=session.user.id;
  syncing=syncing.catch(()=>{}).then(async ()=>{
    if (session.user?.id!==viewer) return;
    let next=changed(currentState(),change);
    for(let attempt=0;attempt<2;attempt++) {
      try {
        const saved=await request('/visit-app/state',{method:'PUT',payload:{state:next,version,viewer}});
        if (session.user?.id!==viewer) return;
        version=saved.version; restore(next);
        return;
      } catch(error) {
        if (error.status!==409 || attempt) throw error;
        const current=await request('/visit-app/state');
        version=current.version; next=changed(current.state,change);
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
  await apply({import:guest});
  try { for(const key of [deviceKey,'asw-saved-v2','asw-itineraries-v1'])localStorage.removeItem(key); }
  catch { announce('Some local copies remain on this device.'); }
}
async function loadSession(importSaves=false) {
  try {
    session=await request('/visit-app/session');
    if (session.user) {
      const result=await request('/visit-app/state');
      restore(result.state);version=result.version;
      const guest=deviceState();
      if(importSaves && (Object.keys(guest.decisions).length||guest.plans.length||guest.trips.length||guest.profile)){
        try{await importDevice(guest);} catch(error){announce('Your device saves are still here. '+error.message);}
      }
    } else {
      restore(deviceState());
    }
    updatePlanCount();
    headerAccount.textContent=session.user?'Account':'Sign in';
    headerAccount.hidden=!session.user && !session.signInAvailable;
    if(!new URLSearchParams(location.search).has('city') && tab==='collection' && profile?.city)setCity(visitCity(profile.city));
    if (tab==='collection'||session.user && !busy && !view.contains(document.activeElement)) draw();
  } catch {
    session={user:null};restore(deviceState());account.reset();draw();announce('Could not reach your account. Showing device saves.');
  }
}
function showSignIn() {
  const content=el('div');
  if (session.user) {
    content.append(el('p','Your account keeps your choices and named plans across devices.'));
    const guest = deviceState();
    if (guest.trips.length || guest.plans.length || Object.keys(guest.decisions).length) {
      content.append(button('Import saves from this device',async ()=>{
        try { await importDevice(guest);draw();announce('Device saves imported.');dialog.close(); }
        catch(error) { announce(error.message); }
      }));
    }
    content.append(button('Sign out',async ()=>{
      try { await syncing;await request('/visit-app/sign-out',{method:'POST',payload:{}});account.reset();await loadSession();draw();dialog.close(); }
      catch(error) { content.append(el('p',error.message)); }
    }));
  } else if (!session.signInAvailable) content.append(el('p','Account sign-in isn’t available on this preview. Your choices save on this device.'));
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
  open(session.user?'ArtSouthwest account':'Sign in to ArtSouthwest',content);
}
headerAccount.addEventListener('click',showSignIn);
function setCity(next) {
  if(next===city) return;
  city=next;locationPoint=undefined;flipped=null;pinned=null;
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
let lineupDay='';
function cardsFor(kind) {
  if(kind==='lineup')return data.events.filter(item=>item.city===city && (!lineupDay||item.start<=lineupDay&&item.end>=lineupDay));
  if (kind==='art') return data.works.filter(item=>item.city===city);
  const visited = data.venues.filter(item=>item.city===city).map(item=>{
    const position=locationPoint;const point=stopPoints[item.planId];
    return { ...item, travel:point ? 'About '+travel(position||visitMarkets[city].origin,point) : '' };
  });
  const near=dayAfter(dayAfter(localNow().date));
  const events=data.events.filter(item=>item.city===city && (!item.start||item.start<=near));
  if(!events.length)events.push(...data.events.filter(item=>item.city===city).slice(0,1));
  return [...events,...visited];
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
    if (['now','lineup'].includes(tab) && !dialog.open && !actionPending && !view.querySelector('.is-dragging')) draw();
  } catch { /* Keep the last reviewed calendar if refresh is unavailable. */ }
}
function orderForDiscovery(items) {
  const scores=new Map((profile?.interests||[]).map(tag=>[tag,2]));
  const tags=item=>[item.kind,item.medium].filter(Boolean);
  for (const item of items) {
    const feedback=decisions[item.id];
    if (!feedback) continue;
    for (const tag of tags(item)) scores.set(tag,(scores.get(tag)||0)+(feedback==='saved'?2:-1));
  }
  const score=item=>tags(item).reduce((sum,tag)=>sum+(scores.get(tag)||0),0);
  return items.filter(item=>!decisions[item.id]).sort((a,b)=>{
    if(a.type!==b.type && (a.type==='event' || b.type==='event')) return Number(b.type==='event')-Number(a.type==='event');
    return score(b)-score(a) || Number(Boolean(b.image))-Number(Boolean(a.image));
  });
}
function review(cards,filter) {
  const content=el('div');
  for (const card of cards.filter(item=>decisions[item.id]===filter)) {
    const panel=el('article',null,'visit-panel');
    const alternate=filter==='saved'?'passed':'saved';
    const actions=el('div',null,'visit-actions');
    actions.append(button(alternate==='saved'?'Move to saved':'Move to passed',async()=>{await decision(card.id,alternate);review(cards,filter);}),
      button('Put back on top',async()=>{pinned=card.id;await decision(card.id,null);dialog.close();view.querySelector('.visit-flip')?.focus();}));
    panel.append(el('h3',card.title),actions);content.append(panel);
  }
  if (!content.childElementCount) content.append(el('p','No '+filter+' cards.'));
  open(filter==='saved'?'Saved cards':'Passed cards',content);
}
function drawDeck(kind) {
  const all=cardsFor(kind);
  const unseen=orderForDiscovery(all);
  if(kind==='now'){
    const events=unseen.filter(item=>item.type==='event');
    const lead=all.filter(item=>decisions[item.id]).length%2;
    const places=unseen.filter(item=>item.type!=='event');
    unseen.length=0;
    for(let i=0;i<Math.max(events.length,places.length);i++){
      for(const item of lead?[places[i],events[i]]:[events[i],places[i]])if(item)unseen.push(item);
    }
  }
  const card=unseen.find(item=>item.id===pinned)||unseen[0];
  const deck=el('div',null,'visit-deck');
  const stacks=el('div',null,'visit-stacks');
  for (const state of ['passed','saved']) {
    stacks.append(button((state==='passed'?'Passed ':'Saved ')+all.filter(item=>decisions[item.id]===state).length,()=>review(all,state)));
  }
  deck.append(stacks,el('span',unseen.length+' cards left','visit-deck-count'));
  if (!card) {
    view.append(deck,el('p',all.length?'You’ve reviewed this deck. Open a stack to change a choice.':kind==='lineup'?'No listings for this date. Choose another day or browse the calendar.':'New artwork appears here after curator approval.'));
    if (!all.length && kind!=='lineup') view.append(link('Browse the '+(city==='santa-fe'?'Santa Fe':'Taos')+' catalog','/'+city+'/art','text-link'));
    return;
  }
  const current=el('article',null,'visit-card'); current.dataset.kind=card.type;
  const photo=image(card);if(photo) {photo.draggable=false;current.append(photo);}
  const front=el('div',null,'visit-card-body');
  front.append(el('p',card.kind,'eyebrow'),el('h2',card.title),el('p',card.area));
  if(card.type==='event'){
    front.append(el('p',when(card),'visit-when'),el('p',card.description,'visit-muted'));
    if(card.credit)front.append(el('small',card.credit,'visit-muted'));
    if(!card.demo)front.append(button('Add to itinerary',()=>planner.add(card,lineupDay)));
  }
  const flip=button(flipped===card.id?'Hide details':'See details',()=>{
    flipped=flipped===card.id?null:card.id;draw();view.querySelector('.visit-flip')?.focus();
  },'visit-flip');
  flip.setAttribute('aria-expanded',String(flipped===card.id));front.append(flip);
  if (flipped===card.id) front.append(details(card));
  const actions=el('div',null,'visit-actions visit-deck-actions');
  const stamp=el('span',null,'visit-stamp');stamp.hidden=true;stamp.setAttribute('aria-hidden','true');current.append(stamp);
  function showStamp(state) {
    stamp.hidden=!state;
    stamp.textContent=state==='saved'?'Save':'Pass';
    stamp.dataset.direction=state || '';
  }
  const choose=async state=>{
    if(actionPending)return;
    actionPending=true;
    current.classList.remove('is-dragging');current.classList.add('is-leaving');
    showStamp(state);stamp.textContent=state==='saved'?'Saved':'Passed';
    const direction=state==='saved'?1:-1;
    current.style.setProperty('--visit-drag',direction*110+'%');
    current.style.setProperty('--visit-angle',direction*12+'deg');
    flipped=null;pinned=null;
    const animation = matchMedia('(prefers-reduced-motion: reduce)').matches ? null : new Promise(done=>setTimeout(done,165));
    try {await decision(card.id,state,animation);}
    finally {actionPending=false;view.querySelector('.visit-flip')?.focus({preventScroll:true});}
  };
  const pass=button('Pass',()=>choose('passed')), save=button('Save',()=>choose('saved'),'button');
  pass.prepend(el('span','← '));save.append(el('span',' →'));
  pass.querySelector('span').setAttribute('aria-hidden','true');save.querySelector('span').setAttribute('aria-hidden','true');
  actions.append(pass,save);
  let down, muteClick=false;
  function resetDrag() {
    down=null;current.classList.remove('is-dragging');
    current.style.removeProperty('--visit-drag');current.style.removeProperty('--visit-angle');showStamp(null);
  }
  current.addEventListener('pointerdown',event=>{
    if (actionPending || !event.isPrimary || event.button!==0 || event.target.closest('button,a')) return;
    down={id:event.pointerId,x:event.clientX,y:event.clientY,horizontal:false};muteClick=false;
  });
  current.addEventListener('pointermove',event=>{
    if (!down || down.id!==event.pointerId) return;
    const dx=event.clientX-down.x,dy=event.clientY-down.y;
    if (!down.horizontal) {
      if (Math.abs(dy)>10 && Math.abs(dy)>Math.abs(dx)) {resetDrag();muteClick=true;return;}
      if (Math.abs(dx)<10 || Math.abs(dx)<Math.abs(dy)*1.3) return;
      down.horizontal=true;muteClick=true;current.classList.add('is-dragging');
      current.setPointerCapture(event.pointerId);
    }
    current.style.setProperty('--visit-drag',dx+'px');
    current.style.setProperty('--visit-angle',Math.max(-10,Math.min(10,dx/15))+'deg');
    showStamp(Math.abs(dx)>=22 ? dx>0?'saved':'passed' : null);
  });
  current.addEventListener('pointerup',event=>{
    if(!down || down.id!==event.pointerId) return;
    const dx=event.clientX-down.x,dy=event.clientY-down.y;
    if(Math.abs(dx)>=55 && Math.abs(dx)>Math.abs(dy)*1.3) {
      down=null;muteClick=true;choose(dx>0?'saved':'passed');
    } else {
      muteClick=down.horizontal || Math.abs(dy)>8;resetDrag();
    }
  });
  current.addEventListener('pointercancel',()=>{muteClick=true;resetDrag();});
  current.addEventListener('click',event=>{
    if(!actionPending && !muteClick && !event.target.closest('button,a')) flip.click();
    muteClick=false;
  });
  current.addEventListener('keydown',event=>{
    if(!['ArrowRight','ArrowLeft'].includes(event.key))return;
    event.preventDefault();choose(event.key==='ArrowRight'?'saved':'passed');
  });
  front.append(actions);current.append(front);deck.append(current);view.append(deck);
}
const stopPoints={
  harwood:[36.4054,-105.5765], 'couse-sharp':[36.4063,-105.5717], fechin:[36.4138,-105.5709],
  wilder:[36.4066,-105.5722], manzanita:[36.4073,-105.5727], lamberts:[36.4085,-105.5725],
  'historic-plaza':[36.4070,-105.5734],
  'sf-okeeffe':[35.6887,-105.9413],'sf-art-museum':[35.6881,-105.9392],'sf-site':[35.6814,-105.9497],
};

const initial = localNow();
const afterHours = initial.time >= '16:30';
let input={ date:afterHours?dayAfter(initial.date):initial.date,startTime:afterHours||initial.time<'10:00'?'10:00':initial.time,
  start:visitMarkets[city].landmarks[0][0],hours:'3',interest:'mixed',transport:'walk',preference:'' };
function planForm() {
  const form=el('form');
  const fields=el('div',null,'visit-field-grid');
  const market=visitMarkets[city];
  const duration=[['1','1 hour'],['1.5','90 minutes'],['2','2 hours'],['2.5','2½ hours'],['3','3 hours'],['3.5','3½ hours'],['4','4 hours'],
    ['4.5','4½ hours'],['5','5 hours'],['5.5','5½ hours'],['6','6 hours'],['6.5','6½ hours'],['7','7 hours'],['7.5','7½ hours'],['8','8 hours']];
  fields.append(labeled('Visit date',field('input','date',input.date,{type:'date',min:localNow().date,required:''})),
    labeled('Start time',field('input','startTime',input.startTime,{type:'time',min:'08:00',max:'16:59',required:''})),
    labeled('Starting point',choices('start',market.landmarks,input.start)),
    labeled('Time available',choices('hours',duration,input.hours)),
    labeled('Interests',choices('interest',[['mixed',city==='taos'?'Art and food':'Art and local landmarks'],['art','Galleries and museums'],['history','Art and local history']],input.interest)),
    labeled('Getting around',choices('transport',[['walk','Walking'],['drive','Driving']],input.transport)));
  form.append(fields,button(locationPoint?'Use selected landmark instead':'Use my current location',()=>{
    if (locationPoint) {locationPoint=undefined;draw();return;}
    if (!navigator.geolocation) return announce('Location is unavailable. Choose a starting point.');
    navigator.geolocation.getCurrentPosition(({coords})=>{
      if(market!==visitMarkets[city]) return;
      const [south,north,west,east]=market.bounds;
      if(coords.latitude<south||coords.latitude>north||coords.longitude<west||coords.longitude>east) {
        announce('You’re outside the '+market.name+' planner area. Choose a local landmark.');
        return;
      }
      locationPoint=[coords.latitude,coords.longitude];draw();announce('Using your location for this route.');
    },()=>announce('Location is unavailable. Choose a starting point.'),{timeout:8000,maximumAge:30000});
  }));
  form.append(labeled('Anything else to consider?',field('input','preference',input.preference,{maxlength:'180',autocomplete:'off'})));
  const go=el('button',busy?'Building route…':today?'Rebuild itinerary':'Make my itinerary','button');
  go.disabled=busy;
  form.append(go);
  form.addEventListener('input',()=>{ input=Object.fromEntries(new FormData(form)); });
  form.addEventListener('submit',event=>{event.preventDefault();input=Object.fromEntries(new FormData(form));build().then(announce,error=>announce(error.message));});
  return form;
}
async function requestPlan(payload) {
  return request('/itinerary',{method:'POST',payload});
}
async function build({first,swap,move,bring}={}) {
  if (busy) return 'The itinerary is still updating.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date||'') || !/^\d{2}:\d{2}$/.test(input.startTime||'')) {
    return 'Choose a visit date and start time.';
  }
  busy=true;
  const routeCity=city;
  view.setAttribute('aria-busy','true');
  if (tab==='plan' && !dialog.open) draw();
  const previousToday=today, previousTomorrow=tomorrow;
  const deferred=new Set(tomorrowIds);
  const omitted=new Set(skipped);
  if (move) deferred.add(move);
  if (bring) { deferred.delete(bring);omitted.delete(bring); }
  if (swap) omitted.add(swap);
  try {
    const priorities=[...new Set([...Object.entries(decisions).filter(([id,decision])=>decision==='saved'&&indexed.get(id)?.city===routeCity)
      .map(([id])=>indexed.get(id)?.planId).filter(Boolean), ...(first?[first]:[]),
      ...(today?.stops.map(stop=>stop.id)||[]), ...deferred])].filter(id=>!omitted.has(id)).slice(0,7);
    const date=input.date;
    const [hour,minute]=input.startTime.split(':').map(Number);
    const beforeClosing=hour*60+minute<17*60;
    const requestInput={...input, city:routeCity, location:locationPoint, priority:priorities,
      avoid:[...new Set([...deferred,...omitted])].slice(0,7), afternoonCutoff:beforeClosing, first, only:Boolean(move)&&priorities.some(id=>!deferred.has(id)),
      retain:swap ? (previousToday?.stops||[]).map(stop=>stop.id).filter(id=>id!==swap) : [] };
    let next=await requestPlan(requestInput);
    if(routeCity!==city) return '';
    if (move && previousToday?.stops.length===1 && !next.stops.length) {
      next={...next,note:'This stop moved to tomorrow. Add another priority or rebuild for today.'};
    }
    if (!next.stops.length && (first||swap)) return next.note;
    const selected=new Set(next.stops.map(stop=>stop.id));
    const overflow=priorities.filter(id=>!selected.has(id));
    const nextDate=dayAfter(date);
    const following=overflow.length ? await requestPlan({...requestInput,location:undefined,date:nextDate,startTime:'10:00',first:undefined,avoid:[],retain:[],
      priority:overflow,only:true,afternoonCutoff:true}) : null;
    if(routeCity!==city) return '';
    if (move && !following?.stops.some(stop=>stop.id===move)) return 'That stop does not fit tomorrow. The existing route is still here.';
    if (bring && !selected.has(bring)) return 'That stop does not fit the first day. The existing route is still here.';
    today=next;tomorrow=following;
    tomorrowIds.clear();for(const id of deferred) tomorrowIds.add(id);
    skipped.clear();for(const id of omitted) skipped.add(id);
    plannedInput={...input,city:routeCity};plannedDate=date;
    activeDay=move?'Tomorrow':'Today';
    if (!next.stops.length && !following?.stops.length) return next.note;
    return 'I found '+next.stops.length+' '+(next.stops.length===1?'stop':'stops')+' for '+date+
      (following?.stops.length?' and '+following.stops.length+' for the next day.':'.');
  } catch(error) {
    if(routeCity===city) {today=previousToday; tomorrow=previousTomorrow;}
    return error.message;
  } finally {
    busy=false;view.removeAttribute('aria-busy');if(tab==='plan')draw();
  }
}
function showStop(plan,index) {
  const stop=plan.stops[index];
  const detail=el('div');
  detail.append(el('p',stop.time+'–'+stop.endTime),el('p',stop.street),el('p',stop.reason),el('p',stop.availability));
  if (stop.source?.startsWith('https://')) detail.append(link('Official site',stop.source,'text-link'));
  const actions=el('div',null,'visit-actions');
  const act=(label,change)=>button(label,async event=>{
    event.currentTarget.disabled=true;
    announce(await build(change));dialog.close();view.focus();
  });
  if (activeDay==='Tomorrow') actions.append(act('Do it today',{first:stop.id,bring:stop.id}));
  else {
    if(index>0) actions.append(act('Go here first',{first:stop.id}));
    actions.append(act('Move to tomorrow',{move:stop.id}),act('Swap this stop',{swap:stop.id}));
  }
  detail.append(actions);open(stop.name,detail);
}
function removeLocation(plan) {
  if (plan?.origin!=='Your location') return plan;
  const { originPoint, map, ...safe }=plan;
  return {...safe,origin:'Your original starting point'};
}
function drawPlan() {
  heading(visitTitle(tab, city),'Plan a day in '+visitMarkets[city].name+' around art, places and your available time.');
  view.append(citySelect(),planForm());
  if (!today) return;
  const actions=el('div',null,'visit-actions');
  for(const day of ['Today','Tomorrow']) {
    const pick=button(day,()=>{activeDay=day;draw();view.querySelector('[aria-pressed=true]')?.focus();});
    pick.setAttribute('aria-pressed',String(day===activeDay));
    actions.append(pick);
  }
  view.append(actions);
  const route=activeDay==='Today'?today:tomorrow;
  const date=activeDay==='Today'?plannedDate:dayAfter(plannedDate);
  if (route) view.append(routeView({plan:route,date,label:date,openStop:index=>showStop(route,index),el,link}));
  else view.append(el('p','Nothing moved to tomorrow. You can move a stop from the first day.'));
  if (!today.stops.length && !tomorrow?.stops.length) return;
  const form=el('form');
  const name=field('input','name','',{maxlength:'80',placeholder:visitMarkets[city].name+' art day'});
  form.append(labeled('Name this itinerary',name),el('button','Save itinerary','button secondary'));
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (!plannedInput) return;
    const {date,startTime,start,hours,interest,transport,city:planCity}=plannedInput;
    const control=form.querySelector('button');control.disabled=true;
    try { await apply({plan:{id:crypto.randomUUID(),name:name.value.trim()||visitMarkets[city].name+' visit '+date,
      input:{date,startTime,start,hours,interest,transport,city:planCity || city},plan:removeLocation(today),
      ...(tomorrow ? {tomorrow:removeLocation(tomorrow)} : {})}});
    name.value='';announce(session.user?'Itinerary saved to your account.':'Itinerary saved on this device.');
    } catch(error) {announce(error.message);}
    finally {control.disabled=false;}
  });
  view.append(form);
}
function drawArt() {
  heading(visitTitle(tab, city),'Browse approved artwork and find artists to visit.');
  view.append(citySelect());
  const tabs=el('div',null,'visit-actions');
  for(const section of ['Art','Artists']) {
    const pick=button(section,()=>{artSection=section;flipped=null;draw();view.querySelector('[aria-pressed=true]')?.focus();});
    pick.setAttribute('aria-pressed',String(section===artSection));tabs.append(pick);
  }
  view.append(tabs);
  if(artSection==='Art'){drawDeck('art');return;}
  const profiles=data.profiles.filter(item=>item.city===city).sort((a,b)=>Number(Boolean(b.open))-Number(Boolean(a.open)));
  const list=el('div',null,'visit-card-list');
  for(const item of profiles) {
    const row=el('article',null,'visit-card'); const photo=image(item);if(photo)row.append(photo);
    const inner=el('div');inner.append(el('h3',item.title),el('p',[item.kind,item.open?'Studio open':'',item.area].filter(Boolean).join(' · ')),
      button('Artist profile',()=>open(item.title,details(item))));
    row.append(inner);list.append(row);
  }
  view.append(profiles.length?list:el('p','Approved artist profiles will appear here.'));
}
function draw() {
  root.dataset.mode=tab;
  root.querySelector('.visit-tabs').hidden=tab==='collection';
  root.querySelector('[data-ask]').hidden=tab==='collection';
  updatePlanCount();
  root.querySelector('[data-visit-catalog]').href=(data.standalone?'https://artsouthwest.com':'')+'/'+city;
  for(const anchor of root.querySelectorAll('[data-visit-tab]')) {
    anchor.href=visitHref(anchor.dataset.visitTab,city,data.standalone)+(anchor.dataset.visitTab==='collection'?'#saved':'');
    if(anchor.dataset.visitTab===tab) anchor.setAttribute('aria-current','page');else anchor.removeAttribute('aria-current');
  }
  if(tab==='plan') {
    drawPlan();
    const layout=el('div',null,'patron-pair');
    const tools=el('section'), result=el('section');
    const [,intro,select,form,...route]=view.children;
    tools.append(intro,select,form);
    if(route.length)result.append(...route);
    else {
      result.className='patron-panel';
      result.append(el('h2','Planning more than a day?'),el('p','Put places and calendar listings together by date, then share your itinerary.'),
        link('My Itineraries',visitState.href('collection')+'#itineraries','button secondary'));
      const saved=planner.saved().filter(item=>!item.demo && ['place','event'].includes(item.type));
      for(const item of saved.slice(0,6)){
        const line=el('div',null,'patron-row');
        line.append(el('span',item.title),button('Add to itinerary',()=>planner.add(item,input.date)));result.append(line);
      }
    }
    layout.append(tools,result);view.append(layout);
    const calendar=el('section');view.append(calendar);
    function showDates(){calendar.replaceChildren();planner.lineup(calendar,input.date);}
    form.elements.date.addEventListener('change',showDates);showDates();
  }
  if(tab==='lineup'){
    heading(visitTitle(tab,city),'Swipe through exhibitions, openings and performances. Save a favorite or add it to a day.');
    const controls=el('div',null,'visit-discovery-controls');
    const day=field('input','lineup',lineupDay,{type:'date',min:localNow().date});
    day.onchange=()=>{lineupDay=day.value;draw();};
    controls.append(citySelect(),labeled('Filter by date',day),button('All dates',()=>{lineupDay='';draw();}),link('Full calendar','/'+city+'/whats-on','text-link'));
    view.append(controls);drawDeck('lineup');refreshCalendar();
  }
  if(tab==='now') {
    heading(visitTitle(tab, city),'Swipe right to save or left to pass. Tap a card for details.');
    const controls=el('div',null,'visit-discovery-controls');
    controls.append(citySelect(),link('See the calendar','/'+city+'/whats-on','text-link'));
    view.append(controls);drawDeck('now');
    refreshCalendar();
  }
  if(tab==='art') drawArt();
  if(tab==='collection') planner.draw();
}
function activate(section, { replace=false, showSaved=false }={}) {
  tab=section;
  flipped=null;pinned=null;
  const route=showSaved && data.standalone?'#saved':visitHref(section,city,data.standalone)+(showSaved?'#saved':'');
  history[replace?'replaceState':'pushState'](null,'',route);
  draw({showSaved});view.focus({preventScroll:true});window.scrollTo(0,0);
}
function fromRoute() {
  const path=data.standalone?'/discover':location.pathname.replace(/\/$/,'');
  return visitTab(path,new URLSearchParams(location.search),location.hash);
}
for(const anchor of root.querySelectorAll('[data-visit-tab]')) anchor.addEventListener('click',event=>{
  if (event.altKey||event.metaKey||event.ctrlKey||event.shiftKey) return;
  event.preventDefault();activate(anchor.dataset.visitTab,{showSaved:anchor.dataset.visitTab==='collection'});
});
if(!data.standalone) planLink.addEventListener('click',event=>{
  if(event.altKey||event.metaKey||event.ctrlKey||event.shiftKey) return;
  event.preventDefault();
  activate('collection',{showSaved:true});
});
addEventListener('popstate',()=>{
  const next=visitCity(new URLSearchParams(location.search).get('city'));
  if(!data.standalone) setCity(next);
  tab=fromRoute();flipped=null;pinned=null;draw({showSaved:location.hash==='#saved'});
});
window.addEventListener('pageshow',event=>{ if(event.persisted) loadSession(); });
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshCalendar();});

const transcript = [];
async function respond(text) {
  const lower=text.toLowerCase();
  if (/\btucson\b/.test(lower)) return 'I can plan visits in Taos and Santa Fe.';
  const market=lower.match(/\b(santa\s+fe|taos)\b/)?.[1];
  if(market) {
    setCity(market==='taos'?'taos':'santa-fe');
    if(!data.standalone) history.replaceState(null,'',visitHref(tab,city));
  }
  const numbered=lower.match(/(?:stop\s+)([123])\b/)?.[1];
  const item=(numbered && (activeDay==='Tomorrow'?tomorrow:today)?.stops[Number(numbered)-1]) || (today?.stops||[]).concat(tomorrow?.stops||[]).find(stop=>lower.includes(stop.name.toLowerCase())||
    lower.includes(stop.name.toLowerCase().split(' ')[0]));
  if (item && /swap|replace|remove/.test(lower)) return build({swap:item.id});
  if (item && /first|bring back|do.*today/.test(lower)) return build({first:item.id,bring:item.id});
  if (item && /tomorrow/.test(lower)) return build({move:item.id});
  if (/what.?s on|events|openings|exhibitions/.test(lower) && !/plan|route|itinerary|hours?/.test(lower)) {
    const now=localNow().date;
    const day=lower.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0] || (/tomorrow/.test(lower)?dayAfter(now):/today|tonight/.test(lower)?now:'');
    const events=data.events.filter(event=>event.city===city && (!day||event.start<=day&&event.end>=day)).slice(0,4);
    lineupDay=day;
    activate('lineup');
    return events.length ? events.map(event=>event.title+' · '+when(event)+' · '+event.area).join('\n') :
      'There are no published calendar events for '+visitMarkets[city].name+' for those dates. Check its calendar and venue pages for updates.';
  }
  const words={one:1,two:2,couple:2,three:3,four:4,five:5,six:6,seven:7,eight:8};
  const wordsDuration=lower.match(/\b(one|two|couple|three|four|five|six|seven|eight)(?: of)? hours?\b/);
  const hours=lower.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?\b)/);
  const minutes=lower.match(/(\d+)\s*min(?:utes?)?\b/);
  if (wordsDuration) input.hours=String(words[wordsDuration[1]]);
  else if (hours||minutes) input.hours=String(Math.max(1,Math.min(8,Math.round((hours ? Number(hours[1]) : Number(minutes[1])/60)*2)/2)));
  if (/tomorrow/.test(lower)) input.date=dayAfter(localNow().date);
  const date=lower.match(/\b\d{4}-\d{2}-\d{2}\b/);if(date)input.date=date[0];
  if (city==='taos' && /ledoux/.test(lower)) input.start='ledoux';
  if (city==='taos' && /fechin|taos art museum/.test(lower)) input.start='fechin';
  if (city==='santa-fe' && /okeeffe|o[’']keeffe/.test(lower)) input.start='sf-okeeffe';
  if (city==='santa-fe' && /railyard|site santa fe/.test(lower)) input.start='sf-site';
  if (/plaza/.test(lower)) input.start=visitMarkets[city].landmarks[0][0];
  if (/walk|on foot/.test(lower)) input.transport='walk';
  if (/drive|driving|car\b/.test(lower)) input.transport='drive';
  if (/history|historic|architecture/.test(lower)) input.interest='history';
  else if (/food|meal|lunch|coffee/.test(lower)) input.interest='mixed';
  else if (/art|gallery|galleries|museum/.test(lower)) input.interest='art';
  const time=lower.match(/\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b/);
  const time24=lower.match(/\b([01]\d):([0-5]\d)\b/);
  if(time) {
    const hour=Number(time[1])%12+(time[3].startsWith('p')?12:0);
    input.startTime=String(hour).padStart(2,'0')+':'+(time[2]||'00');
  } else if(time24) input.startTime=time24[0];
  else if(/\bnoon\b/.test(lower)) input.startTime='12:00';
  if (!/plan|route|visit|gallery|art|museum|hours?|minutes?|historic|history|walk|drive|landmark|food|start|swap|tomorrow|earlier|later/.test(lower)) {
    return 'I can plan a Taos or Santa Fe visit. Tell me where you’re starting, how much time you have and what interests you.';
  }
  input.preference=text.slice(0,180);
  return build();
}

function concierge() {
  const section=el('div');
  const log=el('div',null,'visit-chat');log.setAttribute('role','log');log.setAttribute('aria-live','polite');
  function line(person,text) {
    const item=el('p',text);item.dataset.person=person;log.append(item);log.scrollTop=log.scrollHeight;
  }
  transcript.forEach(({person,text})=>line(person,text));
  const form=el('form');
  const box=field('textarea','message','',{rows:'3',maxlength:'180',placeholder:'I’m at '+visitMarkets[city].landmarks[0][1]+' and have two hours for art.'});
  const speak=field('input','speak',undefined,{type:'checkbox'});speak.checked=true;
  const meter=el('meter');meter.max=1;meter.value=0;meter.setAttribute('aria-label','Microphone level');
  const timer=el('span','0:00');const recording=el('div',null,'visit-recording');
  recording.append(timer,meter);recording.hidden=true;
  const cancel=button('Cancel recording',()=>stopRecording(false));cancel.hidden=true;
  const control=el('button','Record','button');
  const response=el('p');response.setAttribute('role','status');
  const controls=el('div',null,'visit-actions');
  const showPlan=button('Show itinerary',()=>{dialog.close();activate('plan');});showPlan.hidden=!today;
  controls.append(control,cancel,showPlan);
  let recognition, stream, audio, tick, started, frame, disposed=false, sendRecording=false, working=false, speechActive=false;
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  function update() {
    control.textContent=recognition||speechActive?'Stop':box.value.trim()?'Send':'Record';
    control.disabled=working;
  }
  box.addEventListener('input',update);
  function release() {
    clearInterval(tick);cancelAnimationFrame(frame);stream?.getTracks().forEach(track=>track.stop());stream=null;
    audio?.close().catch(()=>{});audio=null;
    recording.hidden=true;cancel.hidden=true;meter.value=0;
  }
  function stopRecording(send) {
    sendRecording=send;
    if(recognition) { if(send) recognition.stop();else recognition.abort(); }
    if(!send) {recognition=null;box.value='';release();update();}
  }
  async function speakAnswer(text) {
    if (!speak.checked || !('speechSynthesis' in window) || disposed) return;
    window.speechSynthesis.cancel();
    const utterance=new SpeechSynthesisUtterance(text);
    utterance.lang='en-US';speechActive=true;update();
    utterance.onend=utterance.onerror=()=>{speechActive=false;update();};
    window.speechSynthesis.speak(utterance);
  }
  async function send() {
    const text=box.value.trim();
    if(!text||working||disposed)return;
    box.value='';working=true;update();
    transcript.push({person:'you',text});line('you',text);
    response.textContent='Working on your request…';
    let answer;
    try {answer=await respond(text);}
    catch(error) {answer=error.message || 'Try that request again.';}
    transcript.push({person:'concierge',text:answer});
    if(transcript.length>24)transcript.splice(0,2);
    working=false;
    if(disposed)return;
    response.textContent='';line('concierge',answer);showPlan.hidden=!today;update();speakAnswer(answer);
  }
  function record() {
    if(!Recognition) {response.textContent='This browser doesn’t support dictation. You can type here.';box.focus();return;}
    recognition=new Recognition();const instance=recognition;
    instance.lang='en-US';instance.interimResults=true;instance.continuous=false;
    sendRecording=true;started=Date.now(); recording.hidden=false;cancel.hidden=false;timer.textContent='0:00';
    tick=setInterval(()=>{
      const seconds=Math.floor((Date.now()-started)/1000);
      timer.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
      if(seconds>=60 && recognition===instance)stopRecording(true);
    },250);
    instance.onresult=event=>{
      if(recognition!==instance)return;
      box.value=Array.from(event.results).map(result=>result[0].transcript).join(' ').slice(0,180);
    };
    instance.onerror=()=>{sendRecording=false;response.textContent='Dictation was interrupted. You can type or try again.';};
    instance.onend=()=>{
      if(recognition!==instance)return;
      recognition=null;release();update();
      if(sendRecording&&box.value.trim())send();
    };
    try {instance.start();update();}
    catch {stopRecording(false);response.textContent='The microphone couldn’t start. You can type here.';return;}
    const Audio=window.AudioContext||window.webkitAudioContext;
    if (!Audio || !navigator.mediaDevices) return;
    navigator.mediaDevices.getUserMedia({audio:true}).then(captured=>{
      if(recognition!==instance || disposed){captured.getTracks().forEach(track=>track.stop());return;}
      stream=captured;audio=new Audio();
      const analyser=audio.createAnalyser();audio.createMediaStreamSource(stream).connect(analyser);
      const levels=new Uint8Array(analyser.fftSize);
      function level() {
        analyser.getByteTimeDomainData(levels);
        meter.value=Math.min(1,Math.max(...levels.map(value=>Math.abs(value-128)))/50);
        frame=requestAnimationFrame(level);
      }
      level();
    }).catch(()=>{});
  }
  form.addEventListener('submit',event=>{
    event.preventDefault();
    if(recognition)stopRecording(true);
    else if(speechActive){window.speechSynthesis.cancel();speechActive=false;update();}
    else if(box.value.trim())send();
    else record();
  });
  section.append(el('p','Try “What’s on tomorrow?” or “Plan a two-hour art walk.”'),log);
  const lineup=button('Show Lineup',()=>{dialog.close();activate('lineup');});
  controls.append(lineup);
  form.append(labeled('Ask Spark',box),labeled('Read answers aloud',speak),recording,controls,response);section.append(form);
  open('Ask Spark',section,()=>{
    disposed=true;stopRecording(false);release();window.speechSynthesis?.cancel();
  });
}
root.querySelector('[data-visit-concierge]').addEventListener('click',concierge);
root.querySelector('[data-ask]').addEventListener('click',concierge);
tab=fromRoute();draw();
loadSession().then(()=>{
  const query=new URLSearchParams(location.search);
  if(tab!=='plan'||!query.has('event'))return;
  const event=indexed.get('/'+city+'/whats-on/'+query.get('event'));
  if(!event){announce('This listing is no longer available.');return;}
  const day=query.get('day');
  if(day>=event.start && day<=event.end && day>=localNow().date)input.date=day;
  history.replaceState(null,'',visitHref('plan',city));draw();planner.add(event,input.date);
});

import { localNow, dayAfter, routeView, travel } from './visit-map.mjs';
import { demoRoute } from './visit-demo.mjs';
import { collections } from './visit-collection.mjs';

const root = document.querySelector('[data-visit-app]');
const view = root.querySelector('#visit-view');
const dialog = root.querySelector('dialog');
const body = dialog.querySelector('[data-visit-dialog-body]');
const status = root.querySelector('.visit-status');
const data = JSON.parse(root.querySelector('#visit-data').textContent);
const standaloneBase=data.standalone ? new URL('.',location.href) : null;
const mapOrigin = [36.4070,-105.5734];
const paths = new RegExp('^/(?:taos|santa-fe)/(?:artists|galleries|experiences|food|lodging|whats-on)/[a-z0-9-]+(?:/[a-z0-9-]+)?$', 'i');
const deviceKey = 'asw-visit-device-v1';
const modern = read(deviceKey,{});
const legacy = Object.fromEntries(read('asw-saved-v2',[]).filter?.(item=>paths.test(item?.href)).map(item=>[item.href,'saved']) || []);
const indexed = new Map([...data.venues,...data.events,...data.works,...data.profiles].map(item=>[item.id,item]));
const device = { decisions:{ ...legacy,...modern.decisions }, plans:modern.plans || read('asw-itineraries-v1',[]) };
let decisions = device.decisions, plans=device.plans, version=0;
let session = { user:null, signInAvailable:false, demo:data.demo };
let tab = root.dataset.visitDefault;
let city = 'taos', artSection='Art', locationPoint, flipped, activeDay='Today';
let today, tomorrow, plannedInput, plannedDate, busy=false, pinned, closeSpeech;
let actionPending=false;
const tomorrowIds = new Set();
const skipped = new Set();
const headerAccount=root.querySelector('[data-visit-account]');
const deckContext={ now:'Now', art:'Art' };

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
  const url=new URL(href,standaloneBase && href.startsWith('/') ? 'https://artsouthwest.com' : location.origin);
  if (url.origin===location.origin || ['https:','mailto:'].includes(url.protocol)) anchor.href=url.href;
  if (url.origin!==location.origin) { anchor.target='_blank'; anchor.rel='noopener'; }
  return anchor;
}
function announce(message) { status.textContent=message; }
function heading(title,description) {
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
  if (item.link) actions.append(link(item.type==='work'?'View or inquire':'View details',item.link,'text-link'));
  if (item.website?.startsWith('https://')) actions.append(link('Artist website',item.website,'text-link'));
  if (item.type==='place'||item.type==='event') {
    const map='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(item.address || (item.area || item.title)+', '+(item.city==='taos'?'Taos':'Santa Fe')+', NM');
    actions.append(link('Directions',map,'text-link'));
  }
  if (item.demo && item.type==='work') actions.append(button('Demo checkout',()=>account.demoCheckout(item),'button'));
  if (session.artStripe && item.type==='work' && item.directSeller && item.price) {
    const message=el('p');
    message.setAttribute('role','status');
    const checkout=button('Buy in Stripe sandbox',async ()=>{
      if (!session.user) return showSignIn();
      checkout.disabled=true;
      try {
        const result=await request('/visit-app/art-stripe/checkout',{method:'POST',payload:{artist:item.artistSlug,work:item.workId}});
        openStripe(result.url,'checkout.stripe.com');
      } catch(error) {
        message.textContent=error.message;
        checkout.disabled=false;
      }
    },'button');
    actions.append(checkout,message);
  }
  if (item.type==='artist') {
    if (item.demo) actions.append(el('span','Messaging unavailable for demo artists.','visit-muted'));
    else if (/^(https:\/\/|mailto:)/i.test(item.contact||'')) actions.append(link('Message to arrange a studio visit',item.contact,'text-link'));
  }
  if (item.planId) actions.append(button('Add to my route',()=>{
    decision(item.id,'saved');dialog.close();activate('plan');announce(item.title+' added to your route priorities.');
  }));
  block.append(actions);
  return block;
}
const widgets={ el,button,field,choices,labeled,link,open,dialog,view,heading,image,announce,request,money,indexed,details,store,read,openStripe };
const account=collections(widgets,{
  session:()=>session, plans:()=>plans, decisions:()=>decisions,
  signIn:()=>showSignIn(),
  refresh:()=>{ if (tab==='collection') draw(); },
  openPlan:record=>{
    input={...record.input};
    today=record.plan; tomorrow=record.tomorrow;
    plannedInput={...input}; plannedDate=record.input.date;
    activeDay='Today'; activate('plan');
    announce('Saved route opened. Rebuild it to check hours for a new date.');
  },
  removePlan:id=>apply({removePlan:id}),
  removeChoice:id=>decision(id,null),
});
let syncing=Promise.resolve();
function changed(state,change) {
  if (change.choice) {
    const [id,value]=change.choice;
    const entries={...state.decisions};
    if (value) entries[id]=value; else delete entries[id];
    state.decisions=entries;
  }
  if (change.plan) state.plans=[change.plan,...state.plans.filter(item=>item.id!==change.plan.id)].slice(0,12);
  if (change.removePlan) state.plans=state.plans.filter(item=>item.id!==change.removePlan);
  if (change.import) state={ decisions:{...change.import.decisions,...state.decisions},
    plans:[...state.plans,...change.import.plans.filter(item=>!state.plans.some(existing=>existing.id===item.id))].slice(0,12) };
  return state;
}
function apply(change) {
  if (!session.user) {
    const next=changed({decisions,plans},change);
    if (!store(deviceKey,next)) return Promise.reject(new Error('This browser couldn’t save the change.'));
    decisions=next.decisions; plans=next.plans; return Promise.resolve();
  }
  const viewer=session.user.id;
  syncing=syncing.catch(()=>{}).then(async ()=>{
    if (session.user?.id!==viewer) return;
    let next=changed({decisions,plans},change);
    for(let attempt=0;attempt<2;attempt++) {
      try {
        const saved=await request('/visit-app/state',{method:'PUT',payload:{state:next,version}});
        if (session.user?.id!==viewer) return;
        version=saved.version; decisions=next.decisions; plans=next.plans;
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
async function decision(id,value) {
  try { await apply({choice:[id,value]}); }
  catch(error) { announce(error.message);return; }
  if (value) announce(value==='saved'?'Saved to My collection.':'Passed.');
  draw();
}
async function loadSession() {
  try {
    session=await request('/visit-app/session');
    if (session.user) {
      const result=await request('/visit-app/state');
      decisions=result.state.decisions;plans=result.state.plans;version=result.version;
    } else {
      const saved=read(deviceKey,device);
      decisions=saved.decisions;plans=saved.plans;
    }
    headerAccount.textContent=session.user?'Account':'Sign in';
    if (tab==='collection') draw();
  } catch { headerAccount.textContent='Account'; }
}
function showSignIn() {
  const content=el('div');
  if (session.user) {
    content.append(el('p','Your account keeps your choices and named plans across devices.'));
    const guest=read(deviceKey,device);
    if (guest.plans.length || Object.keys(guest.decisions).length) {
      content.append(button('Import saves from this device',async ()=>{
        try { await apply({import:guest});draw();announce('Device saves imported.');dialog.close(); }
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
          await loadSession();draw();dialog.close();announce('Signed in. You can import any device saves from Account.');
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
function citySelect() {
  const select=choices('city',[['taos','Taos'],['santa-fe','Santa Fe']],city);
  select.addEventListener('change',()=>{city=select.value;flipped=null;pinned=null;draw();view.querySelector('select[name=city]')?.focus();});
  return labeled('Explore a city',select);
}
function cardsFor(kind) {
  if (kind==='art') return data.works.filter(item=>item.city===city);
  const visited = data.venues.filter(item=>item.city===city).map(item=>{
    const position=locationPoint;const point=stopPoints[item.planId];
    return { ...item, travel:city==='taos'&&point ? 'About '+travel(position||mapOrigin,point) : '' };
  });
  const events=data.events.filter(item=>item.city===city);
  return [...events,...visited];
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
  const unseen=all.filter(item=>!decisions[item.id]);
  const card=unseen.find(item=>item.id===pinned)||unseen[0];
  const deck=el('div',null,'visit-deck');
  const stacks=el('div',null,'visit-stacks');
  for (const state of ['passed','saved']) {
    stacks.append(button((state==='passed'?'Passed ':'Saved ')+all.filter(item=>decisions[item.id]===state).length,()=>review(all,state)));
  }
  deck.append(stacks,el('span',unseen.length+' cards left','visit-deck-count'));
  if (!card) {view.append(deck,el('p',all.length?'You’ve reviewed this deck. Open a stack to change a choice.':'No approved cards are available here yet.'));return;}
  const current=el('article',null,'visit-card'); current.dataset.kind=card.type;
  const photo=image(card);if(photo) current.append(photo);
  const front=el('div');
  front.append(el('p',card.kind,'eyebrow'),el('h2',card.title),el('p',card.area));
  const flip=button(flipped===card.id?'Hide details':'See details',()=>{
    flipped=flipped===card.id?null:card.id;draw();view.querySelector('.visit-flip')?.focus();
  },'visit-flip');
  flip.setAttribute('aria-expanded',String(flipped===card.id));front.append(flip);
  if (flipped===card.id) front.append(details(card));
  const actions=el('div',null,'visit-actions');
  const choose=async state=>{
    if(actionPending)return;
    actionPending=true;
    current.append(el('span',state==='saved'?'Saved':'Passed','visit-stamp'));
    flipped=null;pinned=null;
    await new Promise(done=>setTimeout(done,120));await decision(card.id,state);actionPending=false;view.querySelector('.visit-flip')?.focus();
  };
  actions.append(button('Pass',()=>choose('passed')),button('Save',()=>choose('saved'),'button'));
  let down;
  current.addEventListener('pointerdown',event=>{if(!event.target.closest('button,a'))down=[event.clientX,event.clientY];});
  current.addEventListener('pointerup',event=>{
    if(!down)return;const [x,y]=down;down=null;
    const dx=event.clientX-x;
    if(Math.abs(dx)>=55 && Math.abs(dx)>Math.abs(event.clientY-y)*1.3) choose(dx>0?'saved':'passed');
    else if(Math.abs(dx)<8 && Math.abs(event.clientY-y)<8 && !event.target.closest('button,a')) flip.click();
  });
  current.addEventListener('pointercancel',()=>{down=null;});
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
};

const initial = localNow();
const afterHours = initial.time >= '16:30';
let input={ date:afterHours?dayAfter(initial.date):initial.date,startTime:afterHours||initial.time<'10:00'?'10:00':initial.time,
  start:'plaza',hours:'3',interest:'mixed',transport:'walk',preference:'' };
function planForm() {
  const form=el('form');
  const fields=el('div',null,'visit-field-grid');
  const duration=[['1','1 hour'],['1.5','90 minutes'],['2','2 hours'],['2.5','2½ hours'],['3','3 hours'],['3.5','3½ hours'],['4','4 hours'],
    ['4.5','4½ hours'],['5','5 hours'],['5.5','5½ hours'],['6','6 hours'],['6.5','6½ hours'],['7','7 hours'],['7.5','7½ hours'],['8','8 hours']];
  fields.append(labeled('Visit date',field('input','date',input.date,{type:'date',min:localNow().date,required:''})),
    labeled('Start time',field('input','startTime',input.startTime,{type:'time',min:'08:00',max:'16:59',required:''})),
    labeled('Starting point',choices('start',[['plaza','Taos Plaza'],['ledoux','Ledoux Street'],['fechin','Fechin House']],input.start)),
    labeled('Time available',choices('hours',duration,input.hours)),
    labeled('Interests',choices('interest',[['mixed','Art and food'],['art','Galleries and museums'],['history','Art and local history']],input.interest)),
    labeled('Getting around',choices('transport',[['walk','Walking'],['drive','Driving']],input.transport)));
  form.append(fields,button(locationPoint?'Use selected landmark instead':'Use my current location',()=>{
    if (locationPoint) {locationPoint=undefined;draw();return;}
    if (!navigator.geolocation) return announce('Location is unavailable. Choose a starting point.');
    navigator.geolocation.getCurrentPosition(({coords})=>{
      if(coords.latitude<36.30||coords.latitude>36.53||coords.longitude< -105.79||coords.longitude> -105.44) {
        announce('You’re outside the Taos planner area. Choose a Taos landmark.');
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
async function planner(payload) {
  return request('/itinerary',{method:'POST',payload});
}
async function build({first,swap,move,bring}={}) {
  if (busy) return 'The itinerary is still updating.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date||'') || !/^\d{2}:\d{2}$/.test(input.startTime||'')) {
    return 'Choose a visit date and start time.';
  }
  busy=true;
  view.setAttribute('aria-busy','true');
  if (tab==='plan' && !dialog.open) draw();
  const previousToday=today, previousTomorrow=tomorrow;
  const deferred=new Set(tomorrowIds);
  const omitted=new Set(skipped);
  if (move) deferred.add(move);
  if (bring) { deferred.delete(bring);omitted.delete(bring); }
  if (swap) omitted.add(swap);
  try {
    const priorities=[...new Set([...Object.entries(decisions).filter(([,decision])=>decision==='saved')
      .map(([id])=>indexed.get(id)?.planId).filter(Boolean), ...(first?[first]:[]),
      ...(today?.stops.map(stop=>stop.id)||[]), ...deferred])].filter(id=>!omitted.has(id)).slice(0,7);
    const date=input.date;
    const [hour,minute]=input.startTime.split(':').map(Number);
    const beforeClosing=hour*60+minute<17*60;
    const requestInput={...input, location:locationPoint, priority:priorities,
      avoid:[...new Set([...deferred,...omitted])].slice(0,7), afternoonCutoff:beforeClosing, first, only:Boolean(move)&&priorities.some(id=>!deferred.has(id)),
      retain:swap ? (previousToday?.stops||[]).map(stop=>stop.id).filter(id=>id!==swap) : [] };
    let next=await planner(requestInput);
    if (move && previousToday?.stops.length===1 && !next.stops.length) {
      next={...next,note:'This stop moved to tomorrow. Add another priority or rebuild for today.'};
    }
    if (!next.stops.length && (first||swap)) return next.note;
    const selected=new Set(next.stops.map(stop=>stop.id));
    const overflow=priorities.filter(id=>!selected.has(id));
    const nextDate=dayAfter(date);
    const following=overflow.length ? await planner({...input,date:nextDate,startTime:'10:00',
      priority:overflow,only:true,afternoonCutoff:true}) : null;
    if (move && !following?.stops.some(stop=>stop.id===move)) return 'That stop does not fit tomorrow. The existing route is still here.';
    if (bring && !selected.has(bring)) return 'That stop does not fit the first day. The existing route is still here.';
    today=next;tomorrow=following;
    tomorrowIds.clear();for(const id of deferred) tomorrowIds.add(id);
    skipped.clear();for(const id of omitted) skipped.add(id);
    plannedInput={...input};plannedDate=date;
    activeDay=move?'Tomorrow':'Today';
    if (!next.stops.length && !following?.stops.length) return next.note;
    return 'I found '+next.stops.length+' '+(next.stops.length===1?'stop':'stops')+' for '+date+
      (following?.stops.length?' and '+following.stops.length+' for the next day.':'.');
  } catch(error) {
    today=previousToday; tomorrow=previousTomorrow;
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
  heading('Your itinerary','Plan a day in Taos around art, places and your available time.');
  view.append(planForm());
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
  const name=field('input','name','',{maxlength:'80',placeholder:'Taos art day'});
  form.append(labeled('Name this itinerary',name),el('button','Save itinerary','button secondary'));
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (!plannedInput) return;
    const {date,startTime,start,hours,interest,transport}=plannedInput;
    const control=form.querySelector('button');control.disabled=true;
    try { await apply({plan:{id:crypto.randomUUID(),name:name.value.trim()||'Taos visit '+date,
      input:{date,startTime,start,hours,interest,transport},plan:removeLocation(today),
      ...(tomorrow ? {tomorrow:removeLocation(tomorrow)} : {})}});
    name.value='';announce(session.user?'Itinerary saved to your account.':'Itinerary saved on this device.');
    } catch(error) {announce(error.message);}
    finally {control.disabled=false;}
  });
  view.append(form);
}
function drawArt() {
  heading('Art and artists','Browse approved artwork and find artists to visit.');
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
  for(const anchor of root.querySelectorAll('[data-visit-tab]')) {
    if(anchor.dataset.visitTab===tab) anchor.setAttribute('aria-current','page');else anchor.removeAttribute('aria-current');
  }
  if(tab==='plan') drawPlan();
  if(tab==='now') {heading('What’s on now','Explore events and places. Swipe right to save or left to pass.'); view.append(citySelect());drawDeck('now');}
  if(tab==='art') drawArt();
  if(tab==='collection') account.draw();
}
function activate(section, { replace=false }={}) {
  tab=section;
  const route=data.standalone?'#'+section:section==='collection'?'/saved':section==='plan'?'/plan':'/plan#'+section;
  history[replace?'replaceState':'pushState'](null,'',route);
  draw();view.focus({preventScroll:true});window.scrollTo(0,0);
}
function fromRoute() {
  if(location.pathname==='/saved' || (data.standalone && location.hash==='#collection'))return 'collection';
  const hash=location.hash.slice(1);
  return Object.hasOwn(deckContext,hash)?hash:'plan';
}
for(const anchor of root.querySelectorAll('[data-visit-tab]')) anchor.addEventListener('click',event=>{
  if (event.altKey||event.metaKey||event.ctrlKey||event.shiftKey) return;
  event.preventDefault();activate(anchor.dataset.visitTab);
});
addEventListener('popstate',()=>{tab=fromRoute();draw();});

const transcript = [];
async function respond(text) {
  const lower=text.toLowerCase();
  const numbered=lower.match(/(?:stop\s+)([123])\b/)?.[1];
  const item=(numbered && (activeDay==='Tomorrow'?tomorrow:today)?.stops[Number(numbered)-1]) || (today?.stops||[]).concat(tomorrow?.stops||[]).find(stop=>lower.includes(stop.name.toLowerCase())||
    lower.includes(stop.name.toLowerCase().split(' ')[0]));
  if (item && /swap|replace|remove/.test(lower)) return build({swap:item.id});
  if (item && /first|bring back|do.*today/.test(lower)) return build({first:item.id,bring:item.id});
  if (item && /tomorrow/.test(lower)) return build({move:item.id});
  if (/santa fe|tucson/.test(lower)) return 'The route planner covers central Taos. You can explore Santa Fe galleries and artists in Now and Art.';
  const words={one:1,two:2,couple:2,three:3,four:4,five:5,six:6,seven:7,eight:8};
  const wordsDuration=lower.match(/\b(one|two|couple|three|four|five|six|seven|eight)(?: of)? hours?\b/);
  const hours=lower.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?\b)/);
  const minutes=lower.match(/(\d+)\s*min(?:utes?)?\b/);
  if (wordsDuration) input.hours=String(words[wordsDuration[1]]);
  else if (hours||minutes) input.hours=String(Math.max(1,Math.min(8,Math.round((hours ? Number(hours[1]) : Number(minutes[1])/60)*2)/2)));
  if (/tomorrow/.test(lower)) input.date=dayAfter(localNow().date);
  const date=lower.match(/\b\d{4}-\d{2}-\d{2}\b/);if(date)input.date=date[0];
  if (/ledoux/.test(lower)) input.start='ledoux';
  if (/fechin|taos art museum/.test(lower)) input.start='fechin';
  if (/plaza/.test(lower)) input.start='plaza';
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
  if (!/plan|route|visit|gallery|art|museum|hours?|minutes?|historic|history|walk|drive|landmark|food|start|swap|tomorrow|earlier|later/.test(lower)) {
    return 'I can plan a Taos visit or revise a stop. Tell me where you’re starting, how much time you have and what interests you.';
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
  const box=field('textarea','message','',{rows:'3',maxlength:'180',placeholder:'I’m at Taos Plaza and have two hours for art.'});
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
  section.append(el('p','Ask by typing or using your browser’s dictation.'),log);
  form.append(labeled('Ask the concierge',box),labeled('Read answers aloud',speak),recording,controls,response);section.append(form);
  open('ArtSouthwest concierge',section,()=>{
    disposed=true;stopRecording(false);release();window.speechSynthesis?.cancel();
  });
}
root.querySelector('[data-visit-concierge]').addEventListener('click',concierge);
tab=fromRoute();draw();loadSession();

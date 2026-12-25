import { canRoute, listingIcons } from './listing-icons.mjs';
import { dayAfter } from './visit-map.mjs';
import { timeRange } from './time-labels.mjs';
import {visitCategories,categoryOf,visitMarkets,profileInterests as interests} from './visit-routing.mjs';
import {measure} from './analytics.mjs';
import {personalOverview} from './personal-overview.mjs';
import {shareRoute} from './visit-share.mjs';

const shortDate=new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
const dayLabel=day=>day && !isNaN(Date.parse(day)) ? shortDate.format(new Date(day+'T12:00Z')) : '';
function clock(value) {
  if(!value)return '';
  const [h,m]=value.split(':');
  return (Number(h)%12||12)+(m==='00'?'':':'+m)+(Number(h)<12?' am':' pm');
}
const hours=item=>[clock(item.time),clock(item.endTime)].filter(Boolean).join(' – ')||item.hours;
const metadata=parts=>parts.filter(Boolean).join(' · ');
export function when(item) {
  if(!item.start)return '';
  const dates=item.end && item.end!==item.start ? dayLabel(item.start)+' – '+dayLabel(item.end) : dayLabel(item.start);
  return metadata([dates,hours(item)||'See venue hours',item.fee]);
}
const sections={overview:'Overview',saved:'Saved',routes:'My Routes',collection:'My Collection',account:'Account'};
const markets=Object.fromEntries(Object.entries(visitMarkets).map(([key,value])=>[key,value.name]));
const fits=(item,day)=>!(item.start && day<item.start || item.end && day>item.end);
const inMinutes=time=>Number(time.slice(0,2))*60+Number(time.slice(3,5));
function estimate(item) {
  if(!item)return 0;
  if(item.time && item.endTime) {
    const length=inMinutes(item.endTime)-inMinutes(item.time);
    if(length>=5 && length<=720)return length;
  }
  if(/\bmuseum\b/i.test(item.title) || ['events','experiences'].includes(categoryOf(item)))return 120;
  return 60;
}
// Routes keep a reference to an approved viewing place, never a copy of its address.
const destinationId=place=>place.href||place.key;
const hostDirections='Confirm the exhibition location with the host museum for directions.';
const isArt=item=>item?.type==='artist'||item?.type==='work';
const visitLabel=place=>metadata([place.name,place.address,place.hours]);
const duration=minutes=>[minutes>=60?Math.floor(minutes/60)+' hr':'',minutes%60?minutes%60+' min':''].filter(Boolean).join(' ');

export function patron(ui,state,collection) {
  const {el,button,field,choices,labeled,link,open,dialog,view,heading,image,listingPhoto,announce,indexed,details}=ui;
  const saved=()=>Object.keys(state.decisions()).filter(id=>state.decisions()[id]==='saved').reverse().map(id=>indexed.get(id)).filter(Boolean);
  const panel=(tag='section')=>el(tag,null,'patron-panel');
  const row=()=>el('div',null,'patron-row');
  const actions=()=>el('div',null,'visit-actions');
  const secondary=(title,run)=>button(title,run,'button secondary');
  const href=id=>state.href('collection').startsWith('#')?'#'+id:state.href('collection')+(id==='overview'?'':'#'+id);
  let filter,active,draft,busy=false;
  function reset(){filter=active=draft=undefined;closeRoute();}
  function section() {
    const key=location.hash.slice(1);
    if(['stripe-success','stripe-canceled','offers','purchases','collectors'].includes(key))return 'collection';
    return Object.hasOwn(sections,key)?key:'overview';
  }
  function nav() {
    const bar=el('nav',null,'patron-nav');
    bar.setAttribute('aria-label','My ArtSouthwest');
    for(const [id,title] of Object.entries(sections)){
      const entry=link(title,href(id));
      if(section()===id)entry.setAttribute('aria-current','page');
      bar.append(entry);
    }
    bar.append(link('Discover',state.href('now'),'spark-link'));
    view.append(bar);
  }
  function titleOf(item,tag='h3'){
    const title=el(tag,null,'route-title');
    if(item.link)title.append(link(item.title,item.link));
    else title.textContent=item.title;
    return title;
  }
  function card(item,fromSaved=false,day) {
    const block=el('article',null,'patron-card patron-object');
    if(fromSaved)block.dataset.savedObject=item.id;
    const photo=listingPhoto(item);
    if(photo && item.link){
      const art=link('',item.link);art.tabIndex=-1;art.setAttribute('aria-hidden','true');art.append(photo);block.append(art);
    }else if(photo)block.append(photo);
    const copy=el('div');
    block.dataset.type=item.type;
    block.dataset.listing=item.id;
    copy.append(el('p',metadata([item.kind,markets[item.city]]),'eyebrow'),titleOf(item));
    const info=metadata([item.area,item.medium]);
    if(info)copy.append(el('p',info,'visit-muted'));
    if(item.exhibitionsOnly)copy.append(el('p',hostDirections,'visit-muted'));
    if(item.type==='event'){
      copy.append(el('p',when(item)),el('p',item.description,'patron-summary'));
    }
    const controls=actions();
    if(!item.link)controls.append(button('Details',()=>open(item.title,details(item))));
    if(isArt(item) && item.destinations?.length){
      for(const place of item.destinations)copy.append(el('p',visitLabel(place),'visit-muted'));
    }
    const saved=state.decisions()[item.id]==='saved';
    const added=fromSaved && includesStop(currentRoute(),item,draft.day);
    controls.append(listingIcons(ui,item,{
      saved,added,removeLabel:fromSaved?'Remove':'Remove from Saved',
      onSave:()=>saved?state.removeChoice(item.id):state.choose(item.id,'saved'),
      onRoute:event=>add(item,day,fromSaved?event.currentTarget:null),
    }));
    copy.append(controls);block.append(copy);
    return block;
  }
  function grid(items,fromSaved=false,day) {
    const list=el('div',null,'patron-objects');
    for(const item of items)list.append(card(item,fromSaved,day));
    return list;
  }
  function lineup(target,day,limit=4) {
    const seen=new Set();
    const events=state.events().filter(item=>{
      if(item.city!==state.city() || day && !fits(item,day))return false;
      const key=item.area+'/'+item.title;
      if(seen.has(key))return false;
      seen.add(key);return true;
    }).slice(0,limit);
    const label=row();
    const calendar='/'+state.city()+'/whats-on'+(day?'?day='+day+'&until='+day:'');
    label.append(el('h2',day?'On '+dayLabel(day):'What’s On in '+markets[state.city()]),link('Full calendar',calendar,'button secondary'));
    target.append(label);
    if(events.length)target.append(grid(events,false,day));
    else target.append(el('p','No listings for these dates yet. Browse the full calendar for more ideas.','visit-muted'));
  }
  function prompt(picks,summary) {
    const area=el('div',null,'patron-start');
    const copy=el('div');
    const sample=picks.find(item=>item.image && item.type==='place')||
      [...indexed.values()].find(item=>item.image && item.type==='place' && item.city===state.city());
    const controls=actions();
    const count=state.trips().length+state.plans().length;
    copy.append(el('p',summary?'All cities':markets[state.city()],'eyebrow'),
      el('h2',summary?'Pick up where you left off':'Where would you like to go?'),
      summary?.totals || el('p','Save a gallery, an opening or a favorite work. Build a route from your picks or let Spark suggest one.'));
    if(picks.length)controls.append(link('View saved',href('saved'),'button'));
    else controls.append(link('Browse galleries','/'+state.city()+'/galleries','button'));
    controls.append(count?link('My Routes',href('routes'),'button secondary'):link('Try Spark',state.href('plan'),'button secondary'));
    copy.append(controls);
    if(!state.session().user)copy.append(el('p','Your routes and saves stay on this device.','visit-muted'));
    area.append(copy);
    if(sample) {
      const photo=image(sample);
      if(photo){
        const anchor=link('',sample.link||href('saved'));
        anchor.setAttribute('aria-label',sample.title);
        anchor.append(photo);
        area.append(anchor);
      }
    }
    return area;
  }
  function account() {
    const layout=el('div',null,'patron-pair');
    const prefs=state.profile();
    const form=panel('form'), who=panel(), member=state.session().user;
    who.append(el('h2',member?'Signed in as '+(prefs.name||member.name||'Collector'):'On this device'),
      el('p',member?'Your bookmarks and routes follow you when you sign in. Artwork stays private until you choose to share it.':
        'You can plan here without signing in. Sign in to keep your saves across devices and manage your private collection.'));
    if(member){
      if(state.hasGuestSaves?.())who.append(button('Import device saves',async event=>{
        const action=event.currentTarget;
        action.disabled=true;
        try { await state.importSaves(); }
        catch(error){announce(error.message);action.disabled=false;}
      }));
    }else if(state.session().signInAvailable)who.append(button('Sign in',state.signIn,'button'));
    else who.lastChild.textContent='Your saved places, art and routes stay in this browser. Sign-in is currently unavailable.';
    form.append(el('h2','Planning preferences'),labeled('Preferred name',field('input','name',prefs.name||'',{maxlength:120})),
      labeled('Favorite city',choices('city',Object.entries(markets),prefs.city||state.city())));
    const options=el('fieldset');options.append(el('legend','What would you like to see more of?'));
    for(const [key,name] of visitCategories){
      const check=field('input','interests',key,{type:'checkbox'});check.checked=interests[key].some(value=>prefs.interests?.includes(value));
      options.append(labeled(name,check));
    }
    const save=el('button','Save preferences','button');
    form.append(options,save);
    form.onsubmit=async event=>{
      event.preventDefault();save.disabled=true;
      const data=new FormData(form);
      try {
        await state.apply({profile:{name:data.get('name').trim(),city:data.get('city'),interests:data.getAll('interests').flatMap(key=>interests[key])}});
        state.setCity(data.get('city'));state.refresh();announce('Preferences saved.');
      }catch(error){announce(error.message);}finally{save.disabled=false;}
    };
    layout.append(who,form);view.append(layout);
  }

  const routesList=()=>[...state.trips(),...state.plans()];
  const currentRoute=()=>routesList().find(record=>record.id===active);
  const manualStops=record=>record.plan?record.extraStops||[]:record.stops;
  function scheduled(record,item,day) {
    if(!record?.plan)return false;
    const plan=day===record.input.date?record.plan:day===dayAfter(record.input.date)?record.tomorrow:null;
    return plan?.stops.some(stop=>stop.href===item.id || ui.stopItem(stop,record.input.city)?.id===item.id);
  }
  function includesStop(record,item,day){
    return record && (scheduled(record,item,day) || manualStops(record).some(stop=>stop.day===day && stop.href===item.id &&
      (!isArt(item) || item.destinations?.some(place=>destinationId(place)===stop.destination))));
  }
  function preferredDay(record,item) {
    if(!record)return;
    const valid=day=>day>=state.now() && (!item || fits(item,day));
    if(record.plan){
      const {date}=record.input;
      if(valid(date))return date;
      if(record.tomorrow && valid(dayAfter(date)))return dayAfter(date);
    }
    return manualStops(record).map(stop=>stop.day).filter(valid).sort().at(-1);
  }
  function selectRoute(id,day) {
    active=id;
    const trip=currentRoute();
    draft={name:trip?.name||'',day:day||preferredDay(trip)||state.now()};
  }
  function routeSelect(value) {
    const options=[['','New route']];
    const used=new Set(['New route']);
    for(const route of routesList()){
      const base=route.name+(route.plan?' · Spark':'');
      let label=base;
      for(let i=2;used.has(label);i++)label=base+' ('+i+')';
      used.add(label);
      options.push([route.id,label]);
    }
    return choices('trip',options,options.some(([id])=>id===value)?value:'');
  }
  const nameField=(value,limit=120)=>field('input','name',value,{required:'',maxlength:limit});
  function defaultName(item,day){
    const base=markets[item.city]+' · '+dayLabel(day);
    const names=new Set(routesList().map(trip=>trip.name));
    let name=base;
    for(let i=2;names.has(name);i++)name=base+' ('+i+')';
    return name;
  }
  async function insert(item,{id,name,day,destination}){
    if(!canRoute(item))throw Error('This listing has no public visit location.');
    if(isArt(item) && !item.destinations.some(place=>destinationId(place)===destination)){
      throw Error('Choose where to visit.');
    }
    if(busy)throw Error('Please wait for the previous change to save.');
    if(!day || day<state.now() || !fits(item,day))throw Error('Choose a valid date for this stop.');
    const newId=id||crypto.randomUUID();
    // Resolve against the latest saved record, including after a version conflict.
    function change({trips=[],plans=[]}){
      const record=id?[...trips,...plans].find(route=>route.id===id):{id:newId,name:name.trim()||defaultName(item,day),stops:[]};
      if(!record)throw Error('This route is no longer available. Choose another route.');
      if(includesStop(record,item,day))throw Error('This stop is already on that day.');
      const stops=[...manualStops(record)];
      const index=stops.findIndex(stop=>stop.day===day && stop.href===item.id);
      if(index!==-1){
        // Reconnect a legacy stop or a location the artist has since removed.
        stops[index]={...stops[index],destination};
      }else{
        if(stops.length>=60)throw Error('Start another route to add more stops.');
        stops.push({day,href:item.id,duration:estimate(item),...(isArt(item)?{destination}:{})});
      }
      stops.sort((a,b)=>a.day.localeCompare(b.day));
      return record.plan?{plan:{...record,extraStops:stops}}:{trip:{...record,stops}};
    }
    const viewer=state.session().user?.id;
    busy=true;
    try{
      const persisted=await state.apply({routeChange:change,choice:[item.id,'saved']});
      if(viewer!==state.session().user?.id)return;
      selectRoute(newId,day);
      const trip=currentRoute();
      if(!trip)return;
      state.refresh();
      announce(persisted===false?'Added for this visit only. This browser couldn’t save your route.':'Added to '+trip.name+'.');
      return trip;
    }finally{busy=false;}
  }
  async function add(item,selectedDay,trigger) {
    await state.ready();
    const top=trigger?.getBoundingClientRect().top;
    function restorePosition(){
      if(!trigger || section()!=='saved')return;
      const card=view.querySelector('[data-saved-object="'+CSS.escape(item.id)+'"]');
      const icon=card?.querySelector('.inline-route');
      if(icon){
        window.scrollBy(0,icon.getBoundingClientRect().top-top);
        icon.focus({preventScroll:true});
      }
    }
    if(!canRoute(item)){announce('This listing has no public visit location.');return;}
    const box=el('form',null,'route-form');
    const choose=routeSelect(active);
    const min=item.start>state.now()?item.start:state.now();
    const requested=selectedDay||draft?.day;
    const date=field('input','day',requested>=min && fits(item,requested)?requested:min,
      {type:'date',required:'',min,...(item.end?{max:item.end}:{})});
    const name=nameField(draft?.name && !active?draft.name:defaultName(item,date.value));
    const save=el('button','Add stop','button');
    const report=el('p');report.setAttribute('role','status');
    const nameLabel=labeled('Route name',name);
    const hint=el('p',null,'visit-muted');
    let editedDay=false,newDay=date.value,previous=choose.value,autoName=!draft?.name || Boolean(active);
    function updateChoice(){
      report.textContent='';
      const record=routesList().find(route=>route.id===choose.value);
      nameLabel.hidden=name.disabled=Boolean(record);
      hint.hidden=!record?.plan;
      hint.textContent=record?.plan?'Spark keeps its schedule. Confirm the timing of this added stop.':'';
      if(includesStop(record,item,date.value))report.textContent='This stop is already on that day. Choose a different route or date.';
    }
    choose.onchange=()=>{
      if(!previous)newDay=date.value;
      previous=choose.value;
      const route=routesList().find(route=>route.id===choose.value);
      if(!editedDay)date.value=selectedDay && selectedDay>=min && fits(item,selectedDay)?selectedDay:preferredDay(route,item)||newDay;
      if(autoName)name.value=defaultName(item,date.value);
      updateChoice();
    };
    updateChoice();
    name.oninput=()=>{autoName=false;};
    date.onchange=()=>{editedDay=true;if(autoName)name.value=defaultName(item,date.value);updateChoice();};
    const stop=el('div',null,'route-object'),info=el('div');
    info.append(titleOf(item),el('p',metadata([item.area,when(item)]),'visit-muted'));
    const photo=listingPhoto(item);
    if(photo)stop.append(photo);
    stop.append(info);
    if(item.exhibitionsOnly)info.append(el('p',hostDirections));
    box.append(stop);
    const destinations=item.destinations||[];
    let destination;
    if(destinations.length){
      const preview=el('p',null,'visit-muted');
      preview.setAttribute('aria-live','polite');
      if(destinations.length>1){
        const picker=choices('destination',[['','Choose a location'],...destinations.map(place=>[destinationId(place),place.name])],'');
        picker.required=true;
        picker.onchange=()=>{
          destination=destinations.find(place=>destinationId(place)===picker.value);
          preview.textContent=destination?visitLabel(destination):'';
        };
        box.append(labeled('Where would you like to visit?',picker));
      }else{
        destination=destinations[0];
        preview.textContent=visitLabel(destination);
      }
      box.append(preview);
    }
    box.append(labeled('Route',choose),nameLabel,labeled('Visit date',date),hint,report,save);
    box.onsubmit=async event=>{
      event.preventDefault();save.disabled=true;
      try{
        const trip=await insert(item,{id:choose.value,name:name.value,day:date.value,destination:destination && destinationId(destination)});
        if(!trip)return;
        const done=el('div'),controls=actions();
        const routes=link('My Routes',href('routes'),'button');
        routes.addEventListener('click',()=>dialog.close());
        controls.append(routes,button('Keep exploring',()=>dialog.close(),'button secondary'));
        done.append(el('p',metadata([item.title,destination?.name,dayLabel(date.value)])),controls);
        open('Added to '+trip.name,done,restorePosition);
        routes.focus();
      }catch(error){report.textContent=error.message;}finally{save.disabled=false;}
    };
    open('Add to route',box);
    (box.elements.destination||choose).focus();
  }
  function builder(){
    const trip=currentRoute();
    if(!draft || active && !trip)selectRoute('');
    const area=panel(),head=el('div',null,'route-heading'),fields=el('div',null,'route-fields');
    area.classList.add('route-builder');
    if(trip)area.dataset.routeId=trip.id;
    head.append(el('h2',trip?'Your route':'Create a route'));
    if(trip)head.append(link('View routes',href('routes'),'button secondary'));
    const choose=routeSelect(active);
    choose.onchange=()=>{selectRoute(choose.value);state.refresh();view.querySelector('[name=trip]')?.focus();};
    if(routesList().length)fields.append(labeled('Route',choose));
    if(!trip){
      const name=field('input','name',draft.name,{maxlength:120,placeholder:'Give your route a name'});
      name.oninput=()=>{draft.name=name.value;};
      fields.append(labeled('Route name',name));
    }
    const date=field('input','day',draft.day,{type:'date',min:state.now(),required:''});
    date.onchange=()=>{draft.day=date.value;if(date.reportValidity()) {state.refresh();view.querySelector('[name=day]')?.focus();}};
    fields.append(labeled('Visit date',date));
    if(trip)fields.append(secondary('Rename',()=>rename(trip)),secondary('Start another route',()=>{selectRoute('');state.refresh();}));
    area.append(head,fields,el('p',trip?.plan?
      'Choose a route for each stop below. Added stops keep their dates outside the Spark schedule.':trip?
      'Add another stop below or choose a date for a new day. Drag stops to reorder within a day. Changes save automatically.':
      'Choose a date, then use the route icon below to confirm a route for each stop. Your first stop saves this route to My Routes.','visit-muted'));
    if(trip)for(const day of daysFor(trip))area.append(dayView(trip,day));
    return area;
  }
  function favorites() {
    const items=saved(),filters=el('div',null,'saved-categories');
    filters.setAttribute('role','group');filters.setAttribute('aria-label','Filter saved items');
    view.append(builder());
    for(const [key,name] of visitCategories){
      const pick=button(name,()=>{
        filter=filter===key?undefined:key;
        state.refresh();
        view.querySelector('[data-category="'+key+'"]')?.focus();
      });
      pick.dataset.category=key;pick.setAttribute('aria-pressed',String(filter===key));filters.append(pick);
    }
    view.append(filters);
    const shown=visitCategories.flatMap(([key])=>filter && filter!==key?[]:items.filter(item=>categoryOf(item)===key));
    if(shown.length)view.append(grid(shown,true));
    else {
      const empty=el('div',null,'route-empty');
      empty.append(el('p',items.length?'Nothing saved here yet. Choose another category or select this one again to see everything.':
        'Save art, places and events while you explore. Your picks will appear here.'),link('Discover '+markets[state.city()],state.href('now'),'button'));
      view.append(empty);
      if(!items.length)lineup(view);
    }
    const gone=Object.entries(state.decisions()).filter(([id,d])=>d==='saved'&&!indexed.has(id));
    if(gone.length){
      const area=el('details');
      area.append(el('summary',gone.length+' unavailable or past saves'));
      for(const [id] of gone)area.append(el('p',id.split('/').at(-1).replaceAll('-',' ')),button('Remove',()=>state.removeChoice(id)));
      view.append(area);
    }
  }

  // Normalize old saved plans, new Spark routes and manual routes for the same
  // chronological list and share preview, without rewriting stored records.
  function daysFor(record) {
    const days=new Map();
    if(record.plan) {
      const city=record.input.city||'taos';
      const date=record.input.date;
      [record.plan,record.tomorrow].forEach((plan,index)=>{
        if(!plan?.stops.length)return;
        const day=index?dayAfter(date):date;
        const stops=plan.stops.map(stop=>{
          const item=ui.stopItem(stop,city);
          return {item,title:stop.name,address:stop.street,time:timeRange(stop.time,stop.endTime),duration:stop.duration,
            info:metadata([stop.travelMinutes && stop.travelMinutes+' min travel',stop.wait && stop.wait+' min until open'])};
        });
        // GPS routes can retain the form's start selection. Check the saved origin too.
        const landmark=visitMarkets[city]?.landmarks.find(([id,label,name=label])=>
          (!record.input.start || record.input.start===id) &&
          [label,name,name+', '+markets[city]+', NM'].includes(plan.origin));
        const map={city,transport:record.input.transport,stops:plan.stops};
        if(landmark){
          map.origin=plan.origin;
          map.originPoint=state.session().waypoints?.[landmark[0]] || plan.originPoint;
        }
        days.set(day,{day,label:dayLabel(day),stops,map});
      });
    }
    manualStops(record).forEach((stop,index)=>{
      const {day}=stop;
      if(!days.has(day))days.set(day,{day,label:dayLabel(day),stops:[]});
      const item=indexed.get(stop.href);
      if(isArt(item)){
        const place=item.destinations?.find(place=>destinationId(place)===stop.destination);
        days.get(day).stops.push({index,item,title:item.title,duration:place?(stop.duration||estimate(item)):0,
          address:place?.address,locationHref:place?.href,
          visitLength:place?duration(stop.duration||estimate(item)):'',
          info:place?metadata([place.name,place.hours]):'Viewing location unavailable. Check the listing before visiting.'});
        return;
      }
      const event=item?.type==='event';
      const minutes=stop.duration||estimate(item);
      days.get(day).stops.push({index,item,title:item?.title||'Past or unavailable stop',duration:minutes,visitLength:duration(minutes),
        address:item?.address||'',time:event?hours(item):'',
        info:item?.exhibitionsOnly?hostDirections:event?metadata([item.area,item.fee,!fits(item,day)&&'The dates changed. Review this stop.']):''});
    });
    if(record.plan)for(const day of days.values()){
      const extras=day.stops.filter(stop=>stop.index!=null);
      for(const stop of extras)stop.info=metadata(['Added stop · confirm timing',stop.info]);
      if(day.map)day.map.stops=[...day.map.stops,...extras.map(mapStop)];
      else day.transport=record.input.transport;
    }
    return Array.from(days.values()).sort((a,b)=>a.day.localeCompare(b.day));
  }
  const mapStop=({title,item,locationHref,address})=>({name:title,address,href:locationHref||item?.id});
  function mapForDay(day) {
    if(day.map)return day.map;
    const first=day.stops.find(stop=>stop.address);
    if(!first)return null;
    // Preserve list positions until the map numbers the stops, even for missing addresses.
    return {city:first.item.city,transport:day.transport||'walk',stops:day.stops.map(mapStop)};
  }
  async function saveChange(change,message) {
    if(busy)return false;
    const viewer=state.session().user?.id;
    busy=true;
    try {
      await state.apply(change);
      if(viewer!==state.session().user?.id)return false;
      state.refresh();announce(message);
      return true;
    }catch(error){announce(error.message);return false;}
    finally{busy=false;}
  }
  function rename(record) {
    const form=el('form',null,'route-form'),name=nameField(record.name),save=el('button','Save','button');
    form.append(labeled('Route name',name),save);
    name.oninput=()=>name.setCustomValidity('');
    form.onsubmit=async event=>{
      event.preventDefault();
      if(!name.value.trim()){name.setCustomValidity('Name your route.');name.reportValidity();return;}
      save.disabled=true;
      if(await saveChange({[record.plan?'plan':'trip']:{...record,name:name.value.trim()}},'Route renamed.'))dialog.close();
      else save.disabled=false;
    };
    open('Rename route',form);
  }
  function dragHandle(list,entry,move) {
    // Pointer capture keeps the gesture on the handle even when a finger leaves
    // the row. Scrolling the rest of a card is never intercepted.
    const grip=el('span','⠿','route-grip');grip.setAttribute('aria-hidden','true');grip.title='Drag to reorder';
    let target;
    grip.onpointerdown=event=>{
      if(!event.isPrimary || event.button!==0)return;
      grip.setPointerCapture(event.pointerId);entry.classList.add('moving');
    };
    grip.onpointermove=event=>{
      if(!grip.hasPointerCapture(event.pointerId))return;
      const dest=document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-route-stop]');
      if(dest===target)return;
      target?.classList.remove('drop-before','drop-after');
      target=dest && dest!==entry && dest.parentElement===list?dest:null;
      target?.classList.add(Number(target.dataset.routeStop)>Number(entry.dataset.routeStop)?'drop-after':'drop-before');
    };
    grip.onlostpointercapture=()=>{
      entry.classList.remove('moving');
      target?.classList.remove('drop-before','drop-after');target=null;
    };
    grip.onpointerup=event=>{
      if(grip.hasPointerCapture(event.pointerId) && target)move(Number(target.dataset.routeStop));
    };
    return grip;
  }
  function editor(trip,day,list,entry,stop,position) {
    const controls=actions();
    const update=async(stops,message,focus)=>{
      const saved=await saveChange({trip:{...trip,stops}},message);
      if(saved && focus!==undefined){
        view.querySelector('[data-route-id="'+CSS.escape(trip.id)+'"] [data-route-stop="'+focus+'"]')?.focus();
      }
      return saved;
    };
    const move=to=>{
      const stops=[...trip.stops];
      stops.splice(to,0,...stops.splice(stop.index,1));
      update(stops,stop.title+' moved.',to);
    };
    if(stop.item && stop.duration){
      const values=[15,30,45,60,90,120,150,180,240,stop.duration];
      const length=choices('duration',Array.from(new Set(values)).sort((a,b)=>a-b).map(n=>[n,duration(n)]),stop.duration);
      length.setAttribute('aria-label','Visit length for '+stop.title);
      length.onchange=async()=>{
        const stops=[...trip.stops];
        stops[stop.index]={...stops[stop.index],duration:Number(length.value)};
        length.disabled=true;
        if(!await update(stops,'Visit length updated.',stop.index)){
          length.value=stop.duration;
          length.disabled=false;
          length.focus();
        }
      };
      controls.append(length);
    }
    if(day.stops.length>1){
      controls.append(dragHandle(list,entry,move));
      for(const [delta,arrow,label] of [[-1,'↑','Move up'],[1,'↓','Move down']]){
        const neighbor=day.stops[position+delta];
        const action=button(arrow,()=>move(neighbor.index));
        action.setAttribute('aria-label',label);action.title=label;action.disabled=!neighbor;controls.append(action);
      }
    }
    controls.append(secondary('Remove stop',()=>update(trip.stops.filter((_,i)=>i!==stop.index),'Stop removed. Your bookmarks are unchanged.')));
    return controls;
  }
  function dayView(record,day){
    const area=el('div',null,'route-day'),head=el('div',null,'route-heading');
    const minutes=day.stops.reduce((n,stop)=>n+stop.duration,0);
    head.append(el('h3',day.label),el('span',metadata([day.stops.length+(day.stops.length===1?' stop':' stops'),minutes && duration(minutes)+' visiting']),'visit-muted'));
    area.append(head);
    const plan=mapForDay(day);
    if(plan && ui.mapForRoute){
      const map=el('div',null,'route-map');
      map.hidden=true;
      const toggle=secondary('View map',()=>{
        if(!map.childElementCount)map.append(ui.mapForRoute(plan)||el('p','No mapped stops are available for this day.'));
        map.hidden=!map.hidden;
        toggle.setAttribute('aria-expanded',String(!map.hidden));toggle.textContent=map.hidden?'View map':'Hide map';
      });
      toggle.setAttribute('aria-expanded','false');
      head.append(toggle);area.append(map);
    }
    const list=el('ol',null,'route-stops');
    day.stops.forEach((stop,index)=>{
      const entry=el('li',null,'route-object'),copy=el('div');
      entry.tabIndex=-1;
      entry.dataset.routeStop=record.plan?index:stop.index;
      const info=metadata([stop.time,record.plan && duration(stop.duration)]);
      if(info)copy.append(el('p',info,'route-time'));
      const title=el('h4',null,'route-title');
      title.append(el('span',(index+1)+'. '),stop.item?.link?link(stop.title,stop.item.link):stop.title);
      copy.append(title);
      if(stop.address)copy.append(el('p',stop.address,'visit-muted'));
      if(stop.info)copy.append(el('p',stop.info,'visit-muted'));
      const photo=listingPhoto(stop.item);
      if(photo)entry.append(photo);
      entry.append(copy);
      if(!record.plan)entry.append(editor(record,day,list,entry,stop,index));
      else if(stop.index!=null)entry.append(secondary('Remove stop',()=>{
        const extraStops=record.extraStops.filter((_,i)=>i!==stop.index);
        saveChange({plan:{...record,extraStops}},'Stop removed. Your bookmarks are unchanged.');
      }));
      list.append(entry);
    });
    area.append(list);return area;
  }
  const openRoute=()=>view.querySelector('.my-routes .route-toggle[aria-expanded=true]');
  function closeRoute(){
    const toggle=openRoute();
    if(!toggle)return;
    toggle.setAttribute('aria-expanded','false');
    document.getElementById(toggle.getAttribute('aria-controls')).hidden=true;
  }
  window.addEventListener('pagehide',closeRoute);
  function routes(expandedId) {
    const controls=actions();
    const create=link('Create from Saved',href('saved'),'button');
    create.addEventListener('click',()=>selectRoute(''));
    controls.append(create,link('Build with Spark',state.href('plan'),'button secondary'));
    view.append(controls);
    const list=el('section',null,'my-routes');
    const records=routesList().map(record=>({record,days:daysFor(record)}));
    records.sort((a,b)=>(a.days[0]?.day||'9999').localeCompare(b.days[0]?.day||'9999'));
    for(const {record,days} of records) {
      const block=panel('article'),head=el('div',null,'route-heading'),tools=actions();
      const title=el('h2'),body=el('div');
      block.dataset.routeId=record.id;
      body.id='route-details-'+list.childElementCount;
      const toggle=button(record.name,()=>{
        const opening=body.hidden;
        closeRoute();
        if(opening){
          measure('route_reopen',undefined,record.plan?'spark':'manual');
          expand();
        }
        // Closing a long route above this one can move the new heading off screen.
        if(toggle.getBoundingClientRect().top<0)toggle.scrollIntoView({block:'nearest'});
      },'route-toggle');
      toggle.setAttribute('aria-controls',body.id);
      title.append(toggle);
      function expand(){
        toggle.setAttribute('aria-expanded','true');
        body.hidden=false;
        if(body.childElementCount)return;
        for(const day of days)body.append(dayView(record,day));
        if(!days.length)body.append(el('p','No stops yet. Add some from Saved to choose a date.','visit-muted'));
      }
      body.hidden=true;
      toggle.setAttribute('aria-expanded','false');
      if(expandedId && record.id===expandedId)expand();
      if(days.length)tools.append(button('Share',()=>shareRoute(ui,record.name,days,()=>measure('route_share',undefined,record.plan?'spark':'manual')),'button'));
      if(record.plan)tools.append(secondary('Open in Spark',()=>state.openPlan(record)));
      else {
        const edit=link('Add stops',href('saved'),'button secondary');
        edit.addEventListener('click',()=>selectRoute(record.id));tools.append(edit);
      }
      tools.append(secondary('Rename',()=>rename(record)),secondary('Delete route',()=>{
        if(confirm('Delete '+record.name+'? Your bookmarks will stay saved.')){
          saveChange({[record.plan?'removePlan':'removeTrip']:record.id},'Route deleted.');
        }
      }));
      head.append(title,tools);block.append(head,body);
      list.append(block);
    }
    if(!records.length)list.append(el('h2','Start with one stop'),el('p','Build your own route from Saved or let Spark suggest one for the time you have. Both appear here by visit date.'));
    view.append(list);lineup(view);
  }
  function draw() {
    const key=section();
    // Keep the open panel through an edit, but never save it with the route.
    const expandedId=openRoute()?.closest('article').dataset.routeId;
    if(key==='collection')collection.draw();
    else {
      heading(key==='overview'?state.profile().name?'Welcome, '+state.profile().name:'My ArtSouthwest':sections[key]);
      if(key==='saved')favorites();
      if(key==='routes')routes(expandedId);
      if(key==='account')account();
      if(key==='overview'){
        const picks=saved();
        const records=routesList().map(record=>({name:record.name,dates:daysFor(record)}));
        const summary=personalOverview(ui,state,{picks,routes:records,href,formatDuration:duration});
        view.append(prompt(picks,summary));
        if(summary)view.append(summary.panels);
        lineup(view);
        if(picks.length)view.append(el('h2','Recently saved'),grid(picks.slice(0,4)));
      }
    }
    nav();view.querySelector('h1').after(view.querySelector('.patron-nav'));
    if(key==='collection'&&view.querySelector('.patron-collection-start'))view.querySelector('.patron-nav + p')?.remove();
  }
  // A rebuild may already have scheduled one of the visitor's additions.
  function withAdditions(plan,previous){
    if(!previous?.extraStops?.length)return plan;
    const extraStops=previous.extraStops.filter(({href,day})=>!scheduled(plan,indexed.get(href)||{id:href},day));
    return {...plan,extraStops};
  }
  function additions(plan,day){
    if(!plan.extraStops?.length)return {};
    const extras=daysFor(plan).find(entry=>entry.day===day)?.stops.filter(stop=>stop.index!=null)||[];
    const area=el('section',null,'route-additions');
    area.append(el('h3','Added stops'));
    if(extras.length){
      area.append(el('p','Confirm timing. Spark’s schedule and travel estimates cover the suggested stops only.','visit-muted'));
      const list=el('ol');
      list.start=1+((day===plan.input.date?plan.plan:plan.tomorrow)?.stops.length||0);
      for(const stop of extras){
        const entry=el('li');
        entry.append(titleOf(stop,'strong'),el('p',metadata([stop.address,stop.time,stop.info]),'visit-muted'));
        list.append(entry);
      }
      area.append(list);
    }
    if(extras.length<plan.extraStops.length)area.append(el('p','This route also has stops on other dates.'));
    area.append(link('View all dates in My Routes',href('routes'),'text-link'));
    return {extras,area};
  }
  return {draw,add,lineup,saved,reset,withAdditions,additions};
}

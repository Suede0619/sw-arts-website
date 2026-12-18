const shortDate=new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
const dayLabel=day=>day && !isNaN(Date.parse(day)) ? shortDate.format(new Date(day+'T12:00Z')) : '';
function clock(value) {
  if(!value)return '';
  const [h,m]=value.split(':');
  return (Number(h)%12||12)+(m==='00'?'':':'+m)+(Number(h)<12?' am':' pm');
}
export function when(item) {
  if(!item.start)return '';
  const dates=item.end && item.end!==item.start ? dayLabel(item.start)+' – '+dayLabel(item.end) : dayLabel(item.start);
  return [dates,[clock(item.time),clock(item.endTime)].filter(Boolean).join(' – ')||item.hours||'See venue hours',item.fee].filter(Boolean).join(' · ');
}
const planTypes=['event','place'];
const sections={overview:'Overview',saved:'Saved',itineraries:'My Itineraries',collection:'My Collection',account:'Account'};
const markets={taos:'Taos','santa-fe':'Santa Fe'};
const types={event:'What’s On',place:'Places',work:'Art',artist:'Artists'};
export function patron(ui,state,collection) {
  const {el,button,field,choices,labeled,link,open,dialog,view,heading,image,announce,indexed,details}=ui;
  const saved=()=>Object.keys(state.decisions()).filter(id=>state.decisions()[id]==='saved').reverse().map(id=>indexed.get(id)).filter(Boolean);
  const panel=(tag='section')=>el(tag,null,'patron-panel');
  const row=()=>el('div',null,'patron-row');
  const actions=()=>el('div',null,'visit-actions');
  const href=id=>state.href('collection').startsWith('#')?'#'+id:state.href('collection')+(id==='overview'?'':'#'+id);
  let filter='all';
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
    bar.append(link('Explore with Spark',state.href('now'),'spark-link'));
    view.append(bar);
  }
  function card(item,remove=false) {
    const block=el('article',null,'patron-card');
    const photo=image(item);
    const title=el('h3');
    const show=()=>open(item.title,details(item));
    if(item.link) {
      const anchor=link(item.title,item.link);
      title.append(anchor);
      if(photo){const art=link('',item.link);art.tabIndex=-1;art.append(photo);block.append(art);}
    }else{
      if(photo)block.append(photo);
      title.append(button(item.title,show));
    }
    block.dataset.type=item.type;
    block.append(el('p',[item.kind,markets[item.city]].filter(Boolean).join(' · '),'eyebrow'),title,
      el('p',[item.area,item.medium].filter(Boolean).join(' · '),'visit-muted'));
    if(item.type==='event'){
      block.append(el('p',when(item)),el('p',item.description,'patron-summary'));
      if(item.credit)block.append(el('small',item.credit,'visit-muted'));
    }
    const controls=actions();
    if(planTypes.includes(item.type) && !item.demo)controls.append(button('Add to itinerary',()=>add(item)));
    if(remove)controls.append(button('Remove',()=>state.removeChoice(item.id)));
    else controls.append(button(state.decisions()[item.id]==='saved'?'Remove from Saved':'Save',()=>state.choose(item.id,state.decisions()[item.id]==='saved'?null:'saved')));
    block.append(controls);
    return block;
  }
  function grid(items,remove) {
    const list=el('div',null,'patron-grid');
    for(const item of items)list.append(card(item,remove));
    return list;
  }
  function lineup(target,day,limit=4) {
    const seen=new Set();
    const events=state.events().filter(item=>{
      if(item.city!==state.city() || day && (item.start>day || item.end<day))return false;
      const key=item.area+'/'+item.title;
      if(seen.has(key))return false;
      seen.add(key);return true;
    }).slice(0,limit);
    const label=row();
    const calendar='/'+state.city()+'/whats-on'+(day?'?day='+day+'&until='+day:'');
    label.append(el('h2',day?'On '+dayLabel(day):'What’s On in '+markets[state.city()]),link('Full calendar',calendar,'text-link'));
    target.append(label);
    if(events.length)target.append(grid(events));
    else target.append(el('p','No listings for these dates yet. Browse the full calendar for more ideas.','visit-muted'));
  }
  function prompt() {
    const area=el('div',null,'patron-start');
    const copy=el('div');
    const picks=saved();
    const sample=picks.find(item=>item.image && item.type==='place')||
      [...indexed.values()].find(item=>item.image && item.type==='place' && item.city===state.city());
    const controls=actions();
    const savedCount=picks.length;
    const count=state.trips().length+state.plans().length;
    copy.append(el('p',markets[state.city()],'eyebrow'),el('h2',picks.length?'Pick up where you left off':'Where would you like to go?'),
      el('p',picks.length?savedCount+' saved · '+count+' '+(count===1?'itinerary':'itineraries'):
        'Bookmark a gallery, an opening or a favorite work. Return here to put your days together.'));
    if(picks.length)controls.append(link('View saved',href('saved'),'button'));
    else controls.append(link('Browse galleries','/'+state.city()+'/galleries','button'));
    controls.append(link(count?'View itineraries':'Plan a visit',href('itineraries'),'button secondary'));
    copy.append(controls);
    if(!state.session().user)copy.append(el('p','Your plans and saves stay on this device.','visit-muted'));
    area.append(copy);
    if(sample) {
      const photo=image(sample);
      if(photo){const anchor=link('',sample.link||href('saved'));anchor.append(photo,el('span',sample.title));area.append(anchor);}
    }
    return area;
  }
  function favorites() {
    const items=saved();
    const filters=actions();
    for(const [key,name] of Object.entries({all:'All',...types})){
      const pick=button(name+' · '+items.filter(item=>key==='all'||item.type===key).length,()=>{filter=key;state.refresh();view.querySelector('[aria-pressed=true]')?.focus();});
      pick.setAttribute('aria-pressed',String(filter===key));filters.append(pick);
    }
    if(items.length)view.append(filters);else filter='all';
    const shown=items.filter(item=>filter==='all'||item.type===filter);
    if(shown.length)view.append(grid(shown,true));
    else {
      if(items.length)view.append(el('p','No saves in this category yet.'));
      else view.append(prompt());
      lineup(view);
    }
    const gone=Object.entries(state.decisions()).filter(([id,d])=>d==='saved'&&!indexed.has(id));
    if(gone.length){
      const area=el('details');
      area.append(el('summary',gone.length+' unavailable or past saves'));
      for(const [id] of gone)area.append(el('p',id.split('/').at(-1).replaceAll('-',' ')),button('Remove',()=>state.removeChoice(id)));
      view.append(area);
    }
  }
  function account() {
    const layout=el('div',null,'patron-pair');
    const prefs=state.profile();
    const form=panel('form'), who=panel(), member=state.session().user;
    who.append(el('h2',member?'Signed in as '+(prefs.name||member.name||'Collector'):'On this device'),
      el('p',member?'Your bookmarks and itineraries follow you when you sign in. Artwork stays private until you choose to share it.':
        'You can plan here without signing in. Sign in to keep your saves across devices and manage your private collection.'));
    if(member||state.session().signInAvailable)who.append(button(member?'Manage sign-in':'Sign in',state.signIn,'button'));
    else who.lastChild.textContent='Your saved places, art and itineraries stay in this browser. Sign-in is currently unavailable.';
    form.append(el('h2','Planning preferences'),labeled('Preferred name',field('input','name',prefs.name||'',{maxlength:120})),
      labeled('Favorite city',choices('city',Object.entries(markets),prefs.city||state.city())));
    const interests=el('fieldset');interests.append(el('legend','What would you like to see more of in Spark?'));
    for(const name of ['Gallery','Experience','Dining','Lodging','Event','Exhibition','Artwork']){
      const check=field('input','interests',name,{type:'checkbox'});check.checked=prefs.interests?.includes(name)||false;
      interests.append(labeled(({Gallery:'Galleries',Experience:'Experiences',Event:'Events',Exhibition:'Exhibitions'})[name]||name,check));
    }
    const save=el('button','Save preferences','button');
    form.append(interests,save);
    form.onsubmit=async event=>{
      event.preventDefault();save.disabled=true;
      const data=new FormData(form);
      try {
        await state.apply({profile:{name:data.get('name').trim(),city:data.get('city'),interests:data.getAll('interests')}});
        state.setCity(data.get('city'));state.refresh();announce('Preferences saved.');
      }catch(error){announce(error.message);}finally{save.disabled=false;}
    };
    layout.append(who,form);view.append(layout);
  }
  function add(item,selectedDay,chosenTrip) {
    const trips=state.trips();
    const box=el('form');
    const choose=choices('trip',[['','New itinerary'],...trips.map(trip=>[trip.id,trip.name])],chosenTrip||trips[0]?.id||'');
    const name=field('input','name',markets[item.city]+' visit',{maxlength:120,required:''});
    const today=state.now();
    const min=item.start>today?item.start:today;
    const date=field('input','day',selectedDay&&selectedDay>=min && (!item.end || selectedDay<=item.end)?selectedDay:min,
      {type:'date',required:'',min,...(item.end?{max:item.end}:{})});
    const save=el('button','Add stop','button');
    const report=el('p');report.setAttribute('role','status');
    const nameLabel=labeled('Itinerary name',name);
    choose.onchange=()=>{nameLabel.hidden=name.disabled=Boolean(choose.value);};
    choose.onchange();
    box.append(el('h3',item.title),el('p',[item.area,when(item)].filter(Boolean).join(' · ')),labeled('Itinerary',choose),nameLabel,labeled('Visit date',date),save,report);
    box.onsubmit=async event=>{
      event.preventDefault();save.disabled=true;
      try{
        const record=state.trips().find(trip=>trip.id===choose.value)||{name:name.value.trim(),id:crypto.randomUUID(),stops:[]};
        if(!record.name)throw Error('Name your itinerary.');
        if(record.stops.some(stop=>stop.day===date.value && stop.href===item.id))throw Error('This stop is already on that day.');
        if(record.stops.length>=60)throw Error('Start another itinerary to add more stops.');
        const trip={...record,stops:[...record.stops,{day:date.value,href:item.id}].sort((a,b)=>a.day.localeCompare(b.day))};
        await state.apply({trip,choice:[item.id,'saved']});
        state.refresh();announce('Added to '+trip.name+'.');
        const done=el('div');done.append(el('p',item.title+' · '+dayLabel(date.value)),link('My Itineraries',href('itineraries'),'button'),button('Keep exploring',()=>dialog.close()));
        done.querySelector('a').addEventListener('click',()=>dialog.close());
        open('Added to '+trip.name,done);
      }catch(error){report.textContent=error.message;}finally{save.disabled=false;}
    };
    open('Add to itinerary',box);
  }
  function share(title,lines) {
    const box=el('div');
    const copy=field('textarea','itinerary',[title,...lines].join('\n'),{readonly:'',rows:9});
    box.append(labeled('Share only the itinerary shown below',copy),button('Copy itinerary',async()=>{
      try{await navigator.clipboard.writeText(copy.value);dialog.close();announce('Itinerary copied.');}
      catch{copy.select();copy.focus();}
    }));
    open('Share itinerary',box);
  }
  function itineraries() {
    const controls=actions();
    controls.append(link('Build a route with Spark',state.href('plan'),'button'),link('Browse What’s On','/'+state.city()+'/whats-on','button secondary'));
    view.append(controls);
    const layout=el('div',null,'patron-pair');
    const list=el('section'), picks=panel('aside');
    picks.append(el('h2','Plan from Saved'));
    const options=saved().filter(item=>planTypes.includes(item.type)&&!item.demo);
    for(const item of options){
      const line=row();line.append(el('span',item.title),button('Add to itinerary',()=>add(item)));picks.append(line);
    }
    if(!options.length)picks.append(el('p','Save places or choose a date from the calendar to plan your first stop.'),link('Browse places','/'+state.city()+'/experiences','text-link'));
    for(const trip of state.trips()){
      const block=panel(),lines=[];let day='';
      const write=async change=>{
        try{await state.apply(change);state.refresh();}catch(error){announce(error.message);}
      };
      block.append(el('h2',trip.name));
      trip.stops.forEach((stop,i)=>{
        const item=indexed.get(stop.href),line=row();
        if(day!==stop.day){day=stop.day;block.append(el('h3',dayLabel(day)));lines.push(dayLabel(day));}
        const info=el('div');
        if(item){
          const label=[item.title, item.area, item.time?clock(item.time):item.hours,item.fee,item.address].filter(Boolean).join(' · ');
          info.append(link(item.title,item.link,'text-link'),el('p',item.type==='event'?item.area+' · '+when(item):item.address||item.area));
          if(item.start && (day<item.start || day>item.end))info.append(el('p','The dates changed. Review this stop.'));
          lines.push(label+' '+new URL(item.link,location.origin).href);
        }else info.append(el('p','Past or unavailable stop · '+stop.href.split('/').at(-1)));
        const buttons=actions();
        if(i && trip.stops[i-1].day===stop.day)buttons.append(button('Move up',()=>{
          const stops=[...trip.stops];[stops[i-1],stops[i]]=[stops[i],stops[i-1]];write({trip:{...trip,stops}});
        }));
        buttons.append(button('Remove stop',()=>write({trip:{...trip,stops:trip.stops.filter((_,j)=>i!==j)}})));
        line.append(info,buttons);block.append(line);
      });
      const tools=actions();
      tools.append(button('Share',()=>share(trip.name,lines)),button('Rename',()=>{
        const form=el('form'),name=field('input','name',trip.name,{required:'',maxlength:120});
        form.append(labeled('Itinerary name',name),el('button','Save','button'));
        form.onsubmit=e=>{e.preventDefault();if(name.value.trim()){write({trip:{...trip,name:name.value.trim()}});dialog.close();}};
        open('Rename itinerary',form);
      }),button('Delete itinerary',()=>{if(confirm('Delete '+trip.name+'? Your bookmarks will stay saved.'))write({removeTrip:trip.id});}));
      block.append(tools);list.append(block);
    }
    for(const record of state.plans()){
      const block=panel(),tools=actions();
      const lines=[record.input.date,...[record.plan,record.tomorrow].filter(Boolean).flatMap(route=>route.stops.map(stop=>stop.time+' · '+stop.name+' · '+stop.street))];
      tools.append(button('Open plan',()=>state.openPlan(record)),button('Share',()=>share(record.name,lines)),
        button('Remove plan',async()=>{try{await state.removePlan(record.id);state.refresh();}catch(error){announce(error.message);}}));
      block.append(el('h2',record.name),el('p',dayLabel(record.input.date)),tools);list.append(block);
    }
    if(!list.childElementCount)list.append(el('h2','Start with one stop'),el('p','Choose an opening or a place, then add stops for each day. Or let Spark suggest a route for the time you have.'));
    layout.append(list,picks);view.append(layout);lineup(view);
  }
  function draw() {
    const key=section();
    if(key==='collection')collection.draw();
    else {
      heading(key==='overview'?state.profile().name?'Welcome, '+state.profile().name:'My ArtSouthwest':sections[key]);
      if(key==='saved')favorites();
      if(key==='itineraries')itineraries();
      if(key==='account')account();
      if(key==='overview'){
        view.append(prompt());lineup(view);
        if(saved().length)view.append(el('h2','Recently saved'),grid(saved().slice(0,4),true));
      }
    }
    nav();view.querySelector('h1').after(view.querySelector('.patron-nav'));
    if(key==='collection'&&view.querySelector('.patron-collection-start'))view.querySelector('.patron-nav + p')?.remove();
  }
  return {draw,add,lineup,saved};
}

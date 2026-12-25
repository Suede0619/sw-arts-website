import { listingIcons } from './listing-icons.mjs';
import { visitCategories, categoryOf, visitMarkets } from './visit-routing.mjs';
import { when } from './visit-patron.mjs';
import { visitDates } from './visit-events.mjs';

// Shuffle a copy once per deck. A swipe or a session refresh must not reorder the rest.
function shuffle(cards) {
  const deck=cards.slice();
  for(let i=deck.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1));
    [deck[i],deck[j]]=[deck[j],deck[i]];
  }
  return deck;
}

function byStart(a,b) {
  return (a.start||'').localeCompare(b.start||'') || (a.time||'').localeCompare(b.time||'');
}

export function discovery(ui,state,planner,account,data) {
  const {el,button,field,choices,labeled,link,open,dialog,view,heading,listingPhoto,money}=ui;
  const cities=Object.entries(visitMarkets).map(([id,market])=>[id,market.name]);
  const decks=new Map();
  let actionPending=false, pinned, offlineTab;
  let lineupDay='', lineupEnd='';

  function setDay(day) {
    lineupDay=lineupEnd=day;
    if(!data.standalone)history.replaceState(null,'',href('events'));
    state.refresh();
  }

  function href(category) {
    if(data.standalone)return '#now';
    const url=new URL(state.href('now'),location.origin);
    url.searchParams.set('tab',category);
    if(category==='events' && lineupDay) {
      url.searchParams.set('day',lineupDay);
      if(lineupEnd!==lineupDay)url.searchParams.set('until',lineupEnd);
    }
    return url.pathname+url.search;
  }
  function select(category,replace=false) {
    pinned=null;
    offlineTab=category;
    history[replace?'replaceState':'pushState'](null,'',href(category));
    state.refresh();
    view.querySelector(replace?'select[name=city]':'.discover-tabs [aria-current]')?.focus({preventScroll:true});
  }
  function categoryMenu(active) {
    const nav=el('nav',null,'discover-tabs');
    nav.setAttribute('aria-label','Discover by category');
    for(const [key,label] of visitCategories) {
      const choice=link(label,href(key));
      if(key===active)choice.setAttribute('aria-current','page');
      choice.addEventListener('click',event=>{
        if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
        event.preventDefault();
        if(key!==active)select(key);
      });
      nav.append(choice);
    }
    return nav;
  }
  function appendPhoto(container,card) {
    const photo=listingPhoto(card);
    if(!photo)return;
    photo.draggable=false;
    container.append(photo);
  }
  function review(cards,filter) {
    const content=el('div');
    const alternate=filter==='saved'?'passed':'saved';
    for(const card of cards.filter(item=>state.decisions()[item.id]===filter)) {
      const row=el('article',null,'discover-row');
      const body=el('div');
      const actions=el('div',null,'visit-actions');
      actions.append(button('Return to deck',async()=>{
        pinned=card.id;
        await state.choose(card.id,null);
        dialog.close();
        view.querySelector('.visit-card')?.focus();
      }),button(alternate==='saved'?'Move to saved':'Move to passed',async()=>{
        await state.choose(card.id,alternate);
        review(cards,filter);
      },alternate==='saved'?'button':'button secondary'));
      body.append(el('h3',card.title),actions);
      appendPhoto(row,card);
      row.append(body);
      content.append(row);
    }
    if(!content.childElementCount)content.append(el('p','No '+filter+' cards in this selection.'));
    open(filter==='saved'?'Saved cards':'Passed cards',content);
  }
  function controls(active,cards,count) {
    const bar=el('div',null,'discover-tools');
    const city=choices('city',cities,state.city());
    city.setAttribute('aria-label','Explore a city');
    city.onchange=()=>{state.setCity(city.value);select(active,true);};
    const stacks=el('div',null,'visit-stacks');
    for(const filter of ['passed','saved']) {
      const total=cards.filter(item=>state.decisions()[item.id]===filter).length;
      stacks.append(button((filter==='passed'?'Passed ':'Saved ')+total,()=>review(cards,filter)));
    }
    bar.append(city,stacks);
    if(active==='events') {
      const day=field('input','lineup',lineupDay,{type:'date',min:state.now()});
      day.onchange=()=>{
        if(!day.reportValidity())return;
        setDay(day.value);
        view.querySelector('[name=lineup]')?.focus({preventScroll:true});
      };
      bar.append(labeled('Filter by date',day));
      if(lineupEnd!==lineupDay) {
        const end=new Date(lineupEnd+'T12:00Z');
        bar.append(el('span','Through '+end.toLocaleDateString('en-US',{dateStyle:'medium',timeZone:'UTC'})));
      }
      if(lineupDay)bar.append(button('All dates',()=>setDay('')));
    }
    const summary=el('div',null,'discover-remaining');
    summary.append(el('span',count+(count===1?' card left':' cards left'),'visit-deck-count'),
      link('View Calendar','/'+state.city()+'/whats-on'+(active==='events'&&lineupDay?'?day='+lineupDay+'&until='+lineupEnd:''),'button secondary'));
    bar.append(summary);
    return bar;
  }
  function details(card) {
    const body=el('div',null,'visit-card-body');
    body.append(el('p',card.kind,'eyebrow'),el('h2',card.title));
    const venue=card.area && card.area!==card.title && !card.address?.includes(card.area)?card.area:'';
    const info=[
      [venue,card.address].filter(Boolean).join(' · '),
      card.type==='event'?when(card)||card.fee:'',
      [card.medium,card.size,money(card.price)].filter(Boolean).join(' · '),
      [card.practice,card.open?'Studio open':'',card.visitingHours].filter(Boolean).join(' · '),
      card.galleries?.join(', '),
    ];
    for(const line of new Set(info))if(line)body.append(el('p',line,'visit-when'));
    if(card.description)body.append(el('p',card.description,'discover-copy'));
    const actions=el('div',null,'visit-actions discover-links');
    if(card.link) {
      const labels={work:'View artwork',artist:'Artist profile',place:'View listing',event:'View event'};
      actions.append(link(labels[card.type],card.link,'button secondary'));
    }
    if(card.website?.startsWith('https://'))actions.append(link('Artist website',card.website,'button secondary'));
    if(card.type==='artist'&&!card.demo&&/^(https:\/\/|mailto:)/i.test(card.contact||'')) {
      actions.append(link('Contact artist',card.contact,'button secondary'));
    }
    if(!card.demo && (card.address || card.type==='event')) {
      const destination=card.address||(card.area||card.title)+', '+visitMarkets[card.city].name+', NM';
      actions.append(link('Directions','https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(destination),'button secondary'));
    }
    if(card.demo && card.type==='work')actions.append(button('Demo checkout',()=>account.demoCheckout(card)));
    if(actions.childElementCount)body.append(actions);
    return body;
  }
  function draw() {
    const city=state.city();
    const items=[...data.works,...data.profiles,...data.venues,...state.events()].filter(item=>item.city===city);
    const requested=['#lineup','#art'].includes(location.hash)?location.hash.slice(1)
      :data.standalone?offlineTab:new URLSearchParams(location.search).get('tab');
    const active=visitCategories.find(([id])=>id===(requested==='lineup'?'events':requested))?.[0]
      ||visitCategories.find(([id])=>items.some(item=>categoryOf(item)===id))?.[0]||'art';
    let cards=items.filter(item=>categoryOf(item)===active);
    let ordered;
    if(active==='events') {
      // The feed can prioritize featured events. Always use the latest dates here.
      if(!data.standalone) {
        const dates=visitDates(new URLSearchParams(location.search),state.now());
        lineupDay=dates.day;
        lineupEnd=dates.until;
      }
      if(lineupDay)cards=cards.filter(item=>item.start<=lineupEnd && (item.end||item.start)>=lineupDay);
      ordered=cards.sort(byStart);
    } else {
      const key=city+'/'+active;
      if(!decks.has(key))decks.set(key,shuffle(cards));
      ordered=decks.get(key);
    }
    const unseen=ordered.filter(item=>!state.decisions()[item.id]);
    const card=unseen.find(item=>item.id===pinned)||unseen[0];
    heading('Discover '+visitMarkets[city].name,'Swipe right to save, left to pass.');
    const deck=el('div',null,'visit-deck');
    deck.append(controls(active,cards,unseen.length));
    view.append(categoryMenu(active),deck);
    if(!card) {
      const empty=el('p',cards.length?'You’ve reviewed this category. Revisit your choices in Passed or Saved.'
        :active==='events'&&lineupDay?'No listings on this date. Try another day.':'No listings here yet. Try another category.','discover-empty');
      empty.tabIndex=-1;
      deck.append(empty);
      return;
    }
    const current=el('article',null,'visit-card');
    current.dataset.kind=card.type;
    current.dataset.listing=card.id;
    current.tabIndex=0;
    current.setAttribute('aria-label',card.title);
    current.setAttribute('aria-keyshortcuts','ArrowLeft ArrowRight');
    const front=details(card);
    appendPhoto(current,card);
    current.append(front);
    const actions=el('div',null,'visit-actions visit-deck-actions');
    const kind=front.querySelector('.eyebrow');
    const stamp=el('span',null,'visit-stamp');
    stamp.setAttribute('aria-hidden','true');
    function showStamp(state) {
      kind.replaceChildren(state ? stamp : card.kind);
      stamp.textContent=state==='saved'?'Save':'Pass';
      stamp.dataset.direction=state || '';
    }
    const choose=async choice=>{
      if(actionPending)return;
      actionPending=true;
      current.classList.remove('is-dragging');current.classList.add('is-leaving');
      showStamp(choice);stamp.textContent=choice==='saved'?'Saved':'Passed';
      const direction=choice==='saved'?1:-1;
      current.style.setProperty('--visit-drag',direction*110+'%');
      current.style.setProperty('--visit-angle',direction*12+'deg');
      pinned=null;
      const animation = matchMedia('(prefers-reduced-motion: reduce)').matches ? null : new Promise(done=>setTimeout(done,165));
      try {await state.choose(card.id,choice,animation);}
      finally {actionPending=false;view.querySelector('.visit-card,.discover-empty')?.focus({preventScroll:true});}
    };
    const onSave=()=>choose('saved');
    const pass=button('Pass',()=>choose('passed'));
    const save=button('Save',onSave,'button');
    pass.prepend(el('span','← '));
    save.append(el('span',' →'));
    for(const control of [pass,save])control.querySelector('span').setAttribute('aria-hidden','true');
    actions.append(pass,save,listingIcons(ui,card,{
      onRoute:()=>planner.add(card,card.type==='event'?lineupDay:undefined),
      onSave,
    }));
    let down;
    function resetDrag() {
      down=null;current.classList.remove('is-dragging');
      current.style.removeProperty('--visit-drag');current.style.removeProperty('--visit-angle');showStamp(null);
    }
    current.addEventListener('pointerdown',event=>{
      if (actionPending || !event.isPrimary || event.button!==0 || event.target.closest('button,a')) return;
      down={id:event.pointerId,x:event.clientX,y:event.clientY,horizontal:false};
    });
    current.addEventListener('pointermove',event=>{
      if (!down || down.id!==event.pointerId) return;
      const dx=event.clientX-down.x,dy=event.clientY-down.y;
      if (!down.horizontal) {
        if (Math.abs(dy)>10 && Math.abs(dy)>Math.abs(dx)) {resetDrag();return;}
        if (Math.abs(dx)<10 || Math.abs(dx)<Math.abs(dy)*1.3) return;
        down.horizontal=true;current.classList.add('is-dragging');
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
        down=null;choose(dx>0?'saved':'passed');
      } else {
        resetDrag();
      }
    });
    current.addEventListener('pointercancel',()=>{resetDrag();});
    current.addEventListener('keydown',event=>{
      if(event.altKey||event.metaKey||event.ctrlKey||event.repeat||!['ArrowRight','ArrowLeft'].includes(event.key))return;
      event.preventDefault();choose(event.key==='ArrowRight'?'saved':'passed');
    });
    front.append(actions);current.append(front);deck.append(current);
  }
  return {draw,pending:()=>actionPending};
}

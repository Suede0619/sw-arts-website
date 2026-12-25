import { canRoute } from './listing-icons.mjs';
import { validDay } from './visit-events.mjs';
import { timeText } from './time-labels.mjs';
import { categoryOf, visitCategories, visitMarkets } from './visit-routing.mjs';

const plural=(n,word)=>n+' '+word+(n===1?'':'s');
const dateParts=new Intl.DateTimeFormat('en-US',{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'});

// Count current choices, not historical clicks. No separate copy of patron data survives a redraw.
export function personalOverview(ui,state,{picks,routes,href,formatDuration}) {
  const {el,link,choices,indexed}=ui;
  const decisions=Object.entries(state.decisions());
  const passed=decisions.filter(([,value])=>value==='passed').map(([id])=>indexed.get(id)).filter(Boolean);
  const missing=decisions.filter(([id,value])=>value==='saved'&&!indexed.has(id)).length;
  if(!picks.length&&!passed.length&&!routes.length&&!missing)return null;

  const today=state.now();
  const days=new Set(), planned=new Set(), agenda=[];
  for(const {name,dates} of routes){
    for(const {day,stops} of dates){
      if(!validDay(day)||day<today||!stops.length)continue;
      days.add(day);
      let minutes=0, review=0;
      for(const {item,index,duration,address} of stops){
        const changed=item?.type==='event' && (!item.start || item.start>day || (item.end||item.start)<day);
        const lost=index!=null && (!item || (['artist','work'].includes(item.type)&&!address));
        if(changed || lost){ review++;continue; }
        if(item?.id)planned.add(item.id);
        minutes+=duration||0;
      }
      const length=formatDuration(minutes);
      const note=review ? 'Review '+plural(review,'stop') : length && length+' visiting';
      agenda.push({day,title:name,url:href('routes'),detail:['Route',plural(stops.length,'stop'),note].filter(Boolean).join(' · ')});
    }
  }

  const ready=picks.filter(item=>canRoute(item)&&!planned.has(item.id)&&(item.type!=='event'||(item.end||item.start)>=today));
  for(const item of ready){
    if(item.type!=='event'||!validDay(item.start))continue;
    const ongoing=item.start<today;
    const detail=ongoing?'Ends':timeText(item.time)||'Starts';
    agenda.push({day:ongoing?item.end:item.start,time:ongoing?'':item.time,title:item.title,url:item.link,
      detail:[detail,visitMarkets[item.city]?.name,item.area].filter(Boolean).join(' · ')});
  }
  agenda.sort((a,b)=>a.day.localeCompare(b.day)||(a.time||'').localeCompare(b.time||''));

  const totals=el('dl',null,'personal-totals');
  for(const [label,count] of [['Saved',picks.length],['Passed',passed.length],['Routes',routes.length],['Visit days',days.size]]){
    const pair=el('div');
    if(label==='Visit days')pair.title='Distinct dates on your routes from today onward';
    pair.append(el('dt',label),el('dd',count));
    totals.append(pair);
  }

  function interests(){
    const panel=el('section',null,'patron-panel personal-interests');
    const head=el('div',null,'personal-head');
    const city=choices('interest-city',[['','All cities'],...Object.entries(visitMarkets).map(([id,m])=>[id,m.name])],'');
    city.setAttribute('aria-label','Filter interests by city');
    head.append(el('h2','Your interests'),city);
    const chart=el('div');
    chart.setAttribute('aria-live','polite');
    function update(){
      const counts=items=>items.filter(item=>!city.value||item.city===city.value);
      const selected=counts(picks), skips=counts(passed);
      if(!selected.length&&!skips.length){
        chart.replaceChildren(el('p','Save or pass a listing in '+(visitMarkets[city.value]?.name||'Discover')+' to see your choices here.','visit-muted'));
        return;
      }
      const rows=visitCategories.map(([key,name])=>[name,...[selected,skips].map(items=>items.filter(item=>categoryOf(item)===key).length)]);
      const max=Math.max(1,...rows.map(([,yes,no])=>yes+no));
      const table=el('table');
      table.setAttribute('aria-label','Current choices in '+(visitMarkets[city.value]?.name||'all cities'));
      const labels=table.createTHead().insertRow();
      for(const text of ['Category','Saved','Passed']){
        const th=el('th',text);th.scope='col';labels.append(th);
      }
      const body=table.createTBody();
      for(const [label,yes,no] of rows){
        const tr=body.insertRow(), th=el('th'),bar=el('span',null,'personal-bar');
        th.scope='row';
        bar.setAttribute('aria-hidden','true');
        for(const n of [yes,no]){
          const part=el('span');
          part.style.width=100*n/max+'%';
          bar.append(part);
        }
        th.append(label,bar);
        tr.append(th,el('td',yes),el('td',no));
      }
      chart.replaceChildren(table);
    }
    city.onchange=update;
    update();
    panel.append(head,chart);
    if(missing)panel.append(link('Review '+missing+' past or unavailable '+(missing===1?'save':'saves'),href('saved'),'text-link'));
    return panel;
  }

  function listing(item,description){
    const entry=item.link?link('',item.link,'personal-entry'):el('div',null,'personal-entry');
    const photo=ui.image(item),body=el('span');
    if(photo){photo.alt='';entry.append(photo);}
    body.append(el('strong',item.title),el('span',description,'visit-muted'));
    entry.append(body);
    return entry;
  }

  function calendar(){
    const panel=el('section',null,'patron-panel personal-agenda');
    panel.append(el('h2','Up next'));
    for(const {day,title,url,detail} of agenda.slice(0,3)){
      const date=el('time'),entry=link('',url,'personal-entry'),body=el('span');
      const parts=Object.fromEntries(dateParts.formatToParts(new Date(day+'T12:00Z')).map(({type,value})=>[type,value]));
      date.dateTime=day;
      date.append(el('span',parts.month),el('strong',parts.day),el('span',parts.year));
      body.append(el('strong',title),el('span',detail,'visit-muted'));
      entry.append(date,body);
      panel.append(entry);
    }
    if(!agenda.length){
      panel.append(el('p','No upcoming routes or saved events.','visit-muted'));
      for(const item of ready.slice(0,2)){
        panel.append(listing(item,[item.kind,visitMarkets[item.city]?.name].filter(Boolean).join(' · ')));
      }
    }
    if(ready.length){
      panel.append(link(plural(ready.length,'saved listing')+' ready to plan',href('saved'),'text-link'));
    }else if(!agenda.length){
      panel.append(link('Find events in '+visitMarkets[state.city()].name,'/'+state.city()+'/whats-on','text-link'));
    }
    return panel;
  }

  function art(){
    const works=picks.filter(item=>item.type==='work');
    const profiles=picks.filter(item=>item.type==='artist');
    const artists=new Map();
    // Match by catalog path. Two artists can share a name.
    for(const work of works){
      const profile=indexed.get(work.id.slice(0,work.id.lastIndexOf('/')));
      if(profile?.type==='artist')artists.set(profile,(artists.get(profile)||0)+1);
    }
    for(const profile of profiles)if(!artists.has(profile))artists.set(profile,0);
    const panel=el('section',null,'patron-panel personal-art');
    panel.append(el('h2','Your saved art'));
    panel.append(el('p',plural(works.length,'work')+' · '+plural(profiles.length,'artist profile'),'visit-muted'));
    for(const [artist,count] of [...artists].sort((a,b)=>b[1]-a[1]).slice(0,3)){
      panel.append(listing(artist,count?plural(count,'saved work'):'Saved profile'));
    }
    const viewable=works.filter(canRoute).length;
    if(works.length)panel.append(el('p',viewable?plural(viewable,'work')+' available to view in person.':'No viewing address listed for your saved work.','visit-muted'));
    return panel;
  }

  const panels=el('div',null,'personal-panels');
  panels.append(interests(),calendar());
  if(picks.some(item=>['work','artist'].includes(item.type)))panels.append(art());
  return {totals,panels};
}

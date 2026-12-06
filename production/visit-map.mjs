const clock = new Intl.DateTimeFormat('en-CA', { timeZone:'America/Denver',
  year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23' });
export function localNow(now = new Date()) {
  const {year,month,day,hour,minute} = Object.fromEntries(clock.formatToParts(now).map(({type,value})=>[type,value]));
  return { date:year+'-'+month+'-'+day, time:hour+':'+minute };
}
export function dayAfter(date) {
  return new Date(Date.parse(date+'T12:00:00Z')+86_400_000).toISOString().slice(0,10);
}
const radians = Math.PI / 180;
export function travel(from,to) {
  const km = Math.hypot((from[0]-to[0])*111, (from[1]-to[1])*111*Math.cos(from[0]*radians));
  return km < 1.2 ? Math.max(1,Math.ceil(km*17))+' min walk' : Math.ceil(km*4+4)+' min drive';
}
function sunset(date,[latitude,longitude]) {
  const noon = new Date(date+'T12:00:00Z');
  const day = (noon - Date.UTC(noon.getUTCFullYear(),0,1))/86_400_000+.5;
  const angle = 2*Math.PI/365*(day-1);
  const equation = 229.18*(.000075+.001868*Math.cos(angle)-.032077*Math.sin(angle)-
    .014615*Math.cos(2*angle)-.040849*Math.sin(2*angle));
  const declination = .006918-.399912*Math.cos(angle)+.070257*Math.sin(angle)-
    .006758*Math.cos(2*angle)+.000907*Math.sin(2*angle)-.002697*Math.cos(3*angle)+.00148*Math.sin(3*angle);
  const lat = latitude*radians;
  const arc = Math.acos(Math.cos(90.833*radians)/(Math.cos(lat)*Math.cos(declination))-Math.tan(lat)*Math.tan(declination))/radians;
  const minutes = 720-4*longitude-equation+4*arc;
  const midnight = Date.parse(date+'T00:00:00Z');
  return localNow(new Date(midnight + minutes*60_000)).time;
}
function svg(tag,properties) {
  const el = document.createElementNS('http://www.w3.org/2000/svg',tag);
  for (const [name,value] of Object.entries(properties||{})) el.setAttribute(name,value);
  return el;
}
function drawRoute(plan,open) {
  const source = [plan.originPoint,...plan.stops.map(stop=>stop.point)];
  if (!source.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))) return null;
  const northwest = [Math.max(...source.map(p=>p[0])), Math.min(...source.map(p=>p[1]))];
  const southeast = [Math.min(...source.map(p=>p[0])), Math.max(...source.map(p=>p[1]))];
  const northDelta = Math.max(northwest[0]-southeast[0],.001);
  const eastDelta = Math.max(southeast[1]-northwest[1],.001);
  const points = source.map(([lat,lon])=>[32+(lon-northwest[1])/eastDelta*296,32+(northwest[0]-lat)/northDelta*146]);
  const map=svg('svg',{viewBox:'0 0 360 210', class:'visit-map', role:'group','aria-label':'Schematic route with a starting point and numbered stops'});
  map.append(svg('polyline',{points:points.map(p=>p.join(',')).join(' ')}));
  points.forEach(([x,y],index)=>{
    const label = index ? 'Stop '+index+': '+plan.stops[index-1].name : 'Start: '+plan.origin;
    const pin=svg('g',index ? { tabindex:'0', role:'button','aria-label':label } : {'aria-label':label});
    const tip=svg('title'); tip.textContent=label;
    const number=svg('text',{x,y:y+4,'text-anchor':'middle',fill:'#fff'});number.textContent=index||'S';
    pin.append(tip,svg('circle',{cx:x,cy:y,r:14}),number);
    if (index) {
      pin.addEventListener('click',()=>open(index-1));
      pin.addEventListener('keydown',event=>{
        if (event.key==='Enter'||event.key===' ') {event.preventDefault();open(index-1);}
      });
    }
    map.append(pin);
  });
  return map;
}
export function routeView({ plan, date, label, openStop, el, link }) {
  const block=el('section');
  block.append(el('h2',label),el('p',plan.note || 'Check venue hours and access before you leave.','visit-muted'));
  if (!plan.stops.length) return block;
  const map=drawRoute(plan,openStop);
  if (map) block.append(map,el('p','Route overview. Lines connect stops in order.','visit-muted'));
  const list=el('ol',null,'visit-timeline');
  const lines=[];
  const now=localNow();
  if (date===now.date) lines.push([now.time,'Current time']);
  if (plan.originPoint?.every(Number.isFinite)) lines.push([sunset(date,plan.originPoint),'Estimated sunset']);
  const entries=[...plan.stops.map((stop,index)=>({ time:stop.time,stop,index })),
    ...lines.map(([time,title])=>({time,title}))].sort((a,b)=>a.time.localeCompare(b.time));
  for (const entry of entries) {
    const row=el('li',null,entry.stop?'visit-stop':'visit-time-line');
    if (entry.stop) {
      const { stop,index }=entry;
      const button=el('button',String(index+1)+'. '+stop.name);
      button.type='button';
      button.addEventListener('click',()=>openStop(index));
      row.append(el('p',stop.time+'–'+stop.endTime),button,
        el('p',[stop.travelMinutes && stop.travelMinutes+' min travel',stop.wait && stop.wait+' min until open'].filter(Boolean).join(' · '),'visit-muted'));
    } else row.append(el('span',entry.time+' · '+entry.title));
    list.append(row);
  }
  block.append(list);
  if (typeof plan.map==='string' && plan.map.startsWith('https://www.google.com/maps/dir/')) {
    block.append(link('Open the route in Google Maps',plan.map,'button'));
  }
  return block;
}

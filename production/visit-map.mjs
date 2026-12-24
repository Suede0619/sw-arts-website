import { timeText, timeRange } from './time-labels.mjs';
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
// A local projection keeps the pin positions in the browser. Only the visible
// public street tiles are requested. This preview doesn't claim to trace roads.
function streetMap(places,{el,link,button,openStop,timedCount=Infinity}) {
  const points=places.filter(({point})=>point?.length===2 && point.every(Number.isFinite));
  if (!points.length)return null;
  const wrap=el('div',null,'route-streets');
  const map=el('div',null,'street-map');
  map.setAttribute('role','group');map.setAttribute('aria-label','Route stops on a street map');
  const projected=points.map(({point:[lat,lng]})=>[(lng+180)/360,(1-Math.asinh(Math.tan(lat*radians))/Math.PI)/2]);
  const bounds=[0,1].map(axis=>{
    const values=projected.map(pair=>pair[axis]);
    return [Math.min(...values),Math.max(...values)];
  });
  const attribution=link('© OpenStreetMap contributors','https://www.openstreetmap.org/copyright','map-credit');
  const note=el('p',places.length===1?'Open Google Maps for directions.':points.length<places.length?'Some stops have no map coordinates. Open Google Maps for all addresses.':
    'The line shows stop order. Open Google Maps for street directions.','visit-muted');
  wrap.append(map,attribution,note);
  let lastWidth=0,lastHeight=0;
  const observer=new ResizeObserver(()=>{
    if(!map.isConnected){observer.disconnect();return;}
    const w=map.clientWidth,h=map.clientHeight;
    if(!w||lastWidth===w&&lastHeight===h)return;
    lastWidth=w;lastHeight=h;
    const zoom=Math.max(8,Math.min(16,...bounds.map(([lo,hi],i)=>Math.floor(Math.log2(((i?h:w)-72)/(256*(hi-lo)))))));
    const scale=256*2**zoom;
    const [left,top]=bounds.map(([lo,hi],i)=>Math.round(scale*(lo+hi)/2-(i?h:w)/2));
    const layers=document.createDocumentFragment();

    for(let x=Math.floor(left/256);x*256<left+w;x++)for(let y=Math.floor(top/256);y*256<top+h;y++){
      const tile=el('img');tile.alt='';tile.referrerPolicy='origin';
      tile.style.left=(x*256-left)+'px';tile.style.top=(y*256-top)+'px';
      tile.onerror=()=>{tile.hidden=true;note.textContent='Street tiles unavailable. Use Google Maps for directions.';};
      tile.src='https://tile.openstreetmap.org/'+zoom+'/'+x+'/'+y+'.png';
      layers.append(tile);
    }
    const graphic=document.createElementNS('http://www.w3.org/2000/svg','svg');
    graphic.setAttribute('viewBox','0 0 '+w+' '+h);
    graphic.setAttribute('aria-hidden','true');
    layers.append(graphic);
    const positions=projected.map(([x,y])=>[Math.round(x*scale-left),Math.round(y*scale-top)]);
    function line(coords,kind){
      const segment=document.createElementNS(graphic.namespaceURI,'polyline');
      segment.setAttribute('points',coords.map(pair=>pair.join(',')).join(' '));
      segment.setAttribute('class',kind);graphic.append(segment);
    }
    if(points.length===places.length && points.length>1)line(positions,'map-order');
    const pins=[];
    points.forEach(({name,index},i)=>{
      const [x,y]=positions[i];
      if(index===-1&&positions[1]?.[0]===x&&positions[1]?.[1]===y)return;
      // Separate adjacent labels without moving the actual stop on the map.
      let px=x,py=y;
      for(let n=0;n<120 && pins.some(([a,b])=>Math.hypot(px-a,py-b)<37);n++){
        const radius=32+Math.floor(n/12)*16;
        px=Math.max(20,Math.min(w-20,x+Math.round(radius*Math.cos(n*Math.PI/6))));
        py=Math.max(20,Math.min(h-20,y+Math.round(radius*Math.sin(n*Math.PI/6))));
      }
      pins.push([px,py]);
      if(px!==x||py!==y)line([[x,y],[px,py]],'map-leader');
      const label=index<0?'Start':String(index+1);
      const pin=openStop && index>=0 && index<timedCount ? button(label,()=>openStop(index),'street-pin') : el('span',label,'street-pin');
      pin.title=label+' · '+name;
      pin.setAttribute('aria-label',pin.title);
      pin.style.left=px+'px';pin.style.top=py+'px';
      layers.append(pin);
    });
    map.replaceChildren(layers);
  });
  observer.observe(map);
  return wrap;
}
export function routeMap(plan,ui) {
  const {el,link,key,lookup}=ui;
  const ending=plan.city==='santa-fe'?', Santa Fe, NM':', Taos, NM';
  const current=plan.origin==='Your location';
  const origin=current?plan.originPoint?.join(','):plan.origin==='Your original starting point'?null:plan.origin;
  const places=plan.stops.map((stop,index)=>({
    index,name:stop.name,point:stop.point||lookup(stop.href),
    address:stop.address || (stop.street && (/,\s*(NM|New Mexico)\b/i.test(stop.street)?stop.street:stop.street+ending)),
  })).filter(place=>place.address);
  if(origin)places.unshift({index:-1,name:plan.origin,address:origin,point:plan.originPoint});
  if(!places.length)return null;
  const node=el('div',null,'route-directions');
  const mode=plan.transport==='drive'?'driving':'walking';
  const parameters=rows=>({
    origin:rows[0].address,destination:rows.at(-1).address,
    ...(rows.length>2?{waypoints:rows.slice(1,-1).map(p=>p.address).join('|')}:{})
  });
  if(key && places.length<=22){
    const directions=places.length>1;
    const params=directions?{mode,...parameters(places)}:{q:places[0].address};
    const frame=el('iframe',null,'street-map');
    frame.referrerPolicy='strict-origin-when-cross-origin';frame.title='Google Maps · '+(directions?'Route directions':'Stop');
    frame.allowFullscreen=true;
    frame.src='https://www.google.com/maps/embed/v1/'+(directions?'directions':'place')+'?'+new URLSearchParams({key,...params});
    node.prepend(frame);
  } else {
    const preview=streetMap(places,{...ui,timedCount:plan.timedCount});
    if(preview)node.prepend(preview);
  }
  const actions=el('div',null,'visit-actions');
  // A Google Maps URL supports nine waypoints plus the two endpoints.
  // A long day with additional stops can require separate legs.
  const singleRoute=places.length<=11;
  if(places.length===1) {
    actions.append(link('Open in Google Maps','https://www.google.com/maps/search/?'+new URLSearchParams({api:'1',query:places[0].address}),'button secondary'));
  } else {
    const directions=(rows,label)=>link(label,'https://www.google.com/maps/dir/?'+new URLSearchParams({
      api:'1',travelmode:mode,...parameters(rows)
    }),'button secondary');
    if(singleRoute)actions.append(directions(places,'Open in Google Maps'));
    else for(let i=0;i<places.length-1;i+=4){
      actions.append(directions(places.slice(i,i+5),'Google Maps · part '+(i/4+1)));
    }
  }
  node.append(actions);
  return node;
}
export function routeView({plan,date,label,openStop,el,button,image,stopItem,mapForRoute,extras=[]}) {
  const block=el('section');
  const count=plan.stops.length+extras.length;
  const prefix=count ? count+(count===1?' stop. ':' stops. ') : '';
  const note=extras.length?'Confirm timing for added stops. Check venue hours and access before you leave.':plan.note;
  const summary=el('p',prefix+(note || 'Check venue hours and access before you leave.'),'visit-muted');
  summary.id='spark-summary';
  block.append(el('p','Spark','eyebrow'),el('h2',label),summary);
  if(!count)return block;
  // Unscheduled stops belong on the map, outside the editable timeline.
  const stops=[...plan.stops,...extras.map(({title,address,item,locationHref})=>({name:title,address,href:locationHref||item?.id}))];
  const map=mapForRoute({...plan,stops,timedCount:plan.stops.length},openStop);
  if(map)block.append(map);
  const list=el('ol',null,'visit-timeline');
  const entries=plan.stops.map((stop,index)=>({time:stop.time,stop,index}));
  const now=localNow();
  if(date===now.date)entries.push({time:now.time,title:'Current time'});
  if(plan.originPoint?.every(Number.isFinite))entries.push({time:sunset(date,plan.originPoint),title:'Estimated sunset'});
  for(const {time,title,stop,index} of entries.sort((a,b)=>a.time.localeCompare(b.time))) {
    const row=el('li',null,stop?'visit-stop':'visit-time-line');
    if(stop) {
      const text=el('div');
      const action=button(String(index+1)+'. '+stop.name,()=>openStop(index),'stop-title');
      text.append(el('p',timeRange(stop.time,stop.endTime),'stop-time'),action,el('p',stop.street,'visit-muted'));
      const transit=[stop.travelMinutes && stop.travelMinutes+' min travel',stop.wait && stop.wait+' min until open'].filter(Boolean);
      if(transit.length)text.append(el('p',transit.join(' · '),'visit-muted'));
      const photo=image(stopItem(stop));
      if(photo)row.append(photo);
      row.append(text);
    } else row.append(el('span',timeText(time)+' · '+title));
    list.append(row);
  }
  block.append(list);
  return block;
}

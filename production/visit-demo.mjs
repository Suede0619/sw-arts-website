const ledoux = {name:'Ledoux Street',point:[36.4054,-105.5761]};
const plaza = {name:'Taos Plaza',point:[36.4070,-105.5734]};
const places = [
  { id:'harwood', name:'Harwood Museum of Art', point:[36.4054,-105.5765], street:'238 Ledoux St' },
  { id:'wilder', name:'Wilder Nightingale Fine Art', point:[36.4066,-105.5722], street:'119-A Kit Carson Rd' },
  { id:'fechin', name:'Taos Art Museum at Fechin House', point:[36.4138,-105.5709], street:'227 Paseo Del Pueblo Norte' },
];
const santaFe = [
  {id:'sf-plaza',name:'Santa Fe Plaza',point:[35.6874,-105.9385],street:'Santa Fe Plaza'},
  {id:'sf-art-museum',name:'New Mexico Museum of Art',point:[35.6881,-105.9392],street:'107 West Palace Ave'},
  {id:'sf-okeeffe',name:'Georgia O’Keeffe Museum',point:[35.6887,-105.9413],street:'217 Johnson St'},
  {id:'sf-site',name:'SITE SANTA FE',point:[35.6814,-105.9497],street:'1606 Paseo de Peralta'},
];

export function demoRoute(input) {
  const market=input.city==='santa-fe'?santaFe:places;
  const origin=market.find(stop=>stop.id===input.start) ||
    (input.city==='santa-fe' ? santaFe[0] : input.start==='plaza' ? plaza : ledoux);
  const [hour,minute]=input.startTime.split(':').map(Number);
  const begin=hour*60+minute;
  const finish=Math.min(input.afternoonCutoff?1020:1200,begin+Number(input.hours)*60);
  const rank=id=>id===input.first?2:input.priority?.includes(id)?1:0;
  const selected=market.filter(stop=>!input.avoid?.includes(stop.id)&&(!input.only||input.priority?.includes(stop.id)))
    .sort((a,b)=>rank(b.id)-rank(a.id));
  if (input.first && selected[0]?.id!==input.first) return {mode:'suggested',note:'That stop is unavailable in the demo.',stops:[]};
  const label=time=>Math.floor(time/60).toString().padStart(2,'0')+':'+(time%60).toString().padStart(2,'0');
  const stops=selected.slice(0,3).map((stop,index)=>({
    ...stop,time:label(begin+index*55), endTime:label(begin+index*55+40),
    duration:40,travelMinutes:index?15:0,wait:0,
    reason:'Example stop for trying the planner.',availability:'Example schedule. Check the venue before visiting.',
  })).filter((_,index)=>begin+index*55+40<=finish);
  return { mode:'suggested', origin:origin.name, originPoint:origin.point, stops,
    note:'Standalone demo. Times and travel estimates are examples.' };
}

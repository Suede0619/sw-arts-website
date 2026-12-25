export function validDay(day) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;
  const date=new Date(day+'T12:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===day;
}

export function visitDates(query,today,last='9999-12-31') {
  const from=query.get('day');
  const to=query.get('until');
  const day=validDay(from)&&from>=today&&from<=last ? from : '';
  const until=day&&validDay(to)&&to>=day&&to<=last ? to : day;
  return {day,until};
}

export function visitEvents(entries, venues) {
  const byName=new Map(venues.map(venue=>[venue.city+'/'+venue.title.trim().toLowerCase(),venue]));
  return entries.map(event=>({
    id:'/'+event.city+'/whats-on/'+event.id,
    kind:event.kind==='exhibition'?'Exhibition':'Event',type:'event',
    city:event.city,title:event.title,area:event.venue,description:event.summary,
    hours:event.hours,address:event.address||byName.get(event.city+'/'+event.venue.trim().toLowerCase())?.address,
    start:event.startDate,end:event.endDate,time:event.startTime,endTime:event.endTime,
    fee:event.admission,credit:event.imageCredit,image:event.image,alt:event.imageAlt,link:'/'+event.city+'/whats-on/'+event.id,
  }));
}

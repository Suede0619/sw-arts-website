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

const labels = { gallery:'Gallery', experience:'Experience', food:'Eat', lodging:'Stay' };
const plannerStops = {
  'harwood-museum-of-art':'harwood', 'couse-sharp-historic-site':'couse-sharp',
  'taos-art-museum-at-fechin-house':'fechin', 'wilder-nightingale':'wilder',
  'manzanita-market':'manzanita', 'lamberts-of-taos':'lamberts', 'taos-plaza':'historic-plaza',
};
const studies = ['landscape','abstract','ceramic','sage'];
const demoNames = ['Lark Vale','Rowan Finch','Sage Neri','Mara Quill','Tess Alder','River Sol','Inez Reed','Remy Pike'];
const practices = ['Landscape painting','Textiles','Ceramics','Painting','Printmaking','Sculpture','Photography','Drawing'];

export function renderVisit({ places, artists, editorial, path, demo, standalone, script, urls, media, esc }) {
  const venues = places.map(place => ({
    id:urls.place(place), kind:labels[place.category], type:'place', title:place.name,
    city:place.city, area:place.locality, description:place.description, address:place.visitContact?.address,
    image:place.image && (!standalone || place.image.storage!=='neon') ? '/'+place.image.src : null, alt:place.image?.alt, link:urls.place(place),
    planId: place.city === 'taos' ? plannerStops[place.id] : undefined,
  }));
  const events = (editorial?.week || []).map(event => ({
    id:'/'+event.city+'/whats-on/'+event.id, kind:event.kind==='exhibition'?'Exhibition':'Event', type:'event',
    city:event.city, title:event.title, area:event.venue, description:event.summary,
    start:event.startDate, end:event.endDate, time:event.startTime, endTime:event.endTime,
    fee:event.admission, image:event.image, alt:event.imageAlt, link:'/'+event.city+'/whats-on/'+event.id,
  }));
  const works = artists.flatMap(artist => artist.works.map(work=>({
    id:urls.work(work), type:'work', kind:'Artwork', title:work.title, area:artist.name, city:artist.market,
    artistSlug:artist.slug, workId:work.id, directSeller:work.seller==='artist',
    medium:work.medium, size:work.dimensions && [work.dimensions.height,work.dimensions.width,work.dimensions.depth].filter(Boolean).join(' × ')+' '+work.dimensions.unit,
    price:work.price?.currency==='USD' ? work.price.amountMinor : null, description:work.story,
    image:media(work.images[0]), alt:work.images[0]?.alt, link:urls.work(work),
  })));
  const profiles = artists.map(artist=>({
    id:urls.artist(artist), kind:'Artist', type:'artist', title:artist.name, city:artist.market, area:artist.city,
    image:media(artist.portrait), alt:artist.portrait?.alt, description:artist.bio, link:urls.artist(artist),
    website:artist.website, contact:artist.contactLink, practice:artist.works[0]?.medium, galleries:[...new Set(artist.works.map(work=>work.galleryName).filter(Boolean))],
  }));
  if (standalone) {
    events.unshift({ id:'demo-opening',kind:'Demo event',type:'event',city:'taos',title:'Studio open house',
      area:'Example Studio Gallery',description:'A fictional event for trying the card deck.', fee:'Free',demo:true });
  }
  if (demo) {
    demoNames.forEach((name,index) => {
      const city = index<4 ? 'taos' : 'santa-fe';
      const area = city==='taos' ? 'Taos' : 'Santa Fe';
      profiles.push({ id:'demo-artist-'+index, type:'artist', kind:'Demo artist', title:name, area, city,
        practice:practices[index], vicinity:index%4===0?'Near the Plaza':'Across town', description:'Fictional profile for trying the artist browser.',
        open:index===0 || index===4, visitingHours:index===0 || index===4 ? 'Example hours 10 a.m.–3 p.m.' : 'By appointment',
        galleries:index%2 ? [] : ['Example Studio Gallery'], demo:true });
    });
    ['High Desert Study','Mesa Light','Clay Study','Sage Study'].forEach((title,index) => {
      works.push({ id:'demo-work-'+index,type:'work',kind:'Demo artwork',title, city:'taos',area:'Fictional study',
        medium:practices[index],size:'12 × 16 in',price:25000+index*5000,image:'/assets/'+studies[index]+'-study-card.webp',
        alt:title,description:'Demonstration artwork for trying checkout.',demo:true });
    });
  }
  const serialized = JSON.stringify({ venues, events, works, profiles, demo, standalone }).replace(/</g,'\\u003c');
  const selected = path==='/saved' ? 'collection' : 'plan';
  return `<section class="visit-shell" data-visit-app data-visit-default="${selected}">
    <div class="visit-top"><a href="/" class="visit-brand">ArtSouthwest</a><button type="button" data-visit-account>Sign in</button></div>
    <div id="visit-view" class="visit-view" tabindex="-1">
      <h1>${selected === 'plan' ? 'Your itinerary' : 'My collection'}</h1>
      <p>${selected === 'plan' ? 'Build a day around the art and places you want to see.' : 'Reopen your plans and find art you’ve saved.'}</p>
      <noscript><p><a href="/plan?classic=1">Open the basic planner</a> or <a href="/saved?classic=1">view browser saves</a>.</p></noscript>
    </div>
    <nav class="visit-tabs" aria-label="Visit planner">
      <a href="${standalone ? '#now' : '/plan#now'}" data-visit-tab="now">Now</a>
      <a href="${standalone ? '#plan' : '/plan'}" data-visit-tab="plan">Plan</a>
      <button type="button" class="visit-mic" aria-label="Open concierge" data-visit-concierge><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v4m-3 0h6"/></svg></button>
      <a href="${standalone ? '#art' : '/plan#art'}" data-visit-tab="art">Art</a>
      <a href="${standalone ? '#collection' : '/saved'}" data-visit-tab="collection">My collection<span data-visit-count hidden></span></a>
    </nav>
    <p class="visit-status" role="status" aria-live="polite"></p>
    <dialog class="visit-dialog" aria-labelledby="visit-dialog-title">
      <header><h2 id="visit-dialog-title"></h2><form method="dialog"><button aria-label="Close">×</button></form></header><div data-visit-dialog-body></div>
    </dialog>
    <script type="application/json" id="visit-data">${serialized}</script>
    <script type="module" src="${esc(script)}"></script>
  </section>`;
}

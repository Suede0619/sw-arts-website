import { visitCity, visitHref, visitTab, visitTitle } from './visit-routing.mjs';
import { visitEvents } from './visit-events.mjs';

const labels = { gallery:'Gallery', experience:'Experience', food:'Dining', lodging:'Lodging' };
const plannerStops = {
  'harwood-museum-of-art':'harwood', 'couse-sharp-historic-site':'couse-sharp',
  'taos-art-museum-at-fechin-house':'fechin', 'wilder-nightingale':'wilder',
  'manzanita-market':'manzanita', 'lamberts-of-taos':'lamberts', 'taos-plaza':'historic-plaza',
  'okeeffe-museum':'sf-okeeffe','nm-museum-art':'sf-art-museum','site-santa-fe':'sf-site',
};
const studies = ['landscape','abstract','ceramic','sage'];
const demoNames = ['Lark Vale','Rowan Finch','Sage Neri','Mara Quill','Tess Alder','River Sol','Inez Reed','Remy Pike'];
const practices = ['Landscape painting','Textiles','Ceramics','Painting','Printmaking','Sculpture','Photography','Drawing'];

export function renderVisit({ wordmark, places, artists, editorial, path, query, demo, standalone, script, urls, media, esc }) {
  const venues = places.map(place => ({
    id:urls.place(place), kind:labels[place.category], type:'place', title:place.name,
    city:place.city, area:place.locality, description:place.description, address:place.visitContact?.exhibitionsOnly ? undefined : place.visitContact?.address,
    image:place.image && (!standalone || place.image.storage!=='neon') ? '/'+place.image.src : null, alt:place.image?.alt, link:urls.place(place),
    planId: plannerStops[place.id],
  }));
  const events = visitEvents(editorial?.week || [],venues);
  const works = artists.flatMap(artist => artist.availableWorks.map(work=>({
    id:urls.work(work), type:'work', kind:'Artwork', title:work.title, area:artist.name, city:artist.market,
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
    events.unshift(
      {id:'demo-opening',kind:'Demo event',type:'event',city:'taos',title:'Studio open house',
        area:'Example Studio Gallery',description:'A fictional event for trying the card deck.',fee:'Free',demo:true},
      {id:'demo-santa-fe-opening',kind:'Demo event',type:'event',city:'santa-fe',title:'Railyard open studio',
        area:'Example Railyard Studio',description:'A fictional event for trying the card deck.',fee:'Free',demo:true},
    );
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
    ['High Desert Study','Mesa Light','Clay Study','Sage Study','Evening Study','Adobe and Light','Folded Form','Juniper Study'].forEach((title,index) => {
      const city=index<4?'taos':'santa-fe';
      works.push({ id:'demo-work-'+index,type:'work',kind:'Demo artwork',title,city,area:'Fictional study',
        medium:practices[index],size:'12 × 16 in',price:25000+index*5000,image:'/assets/'+studies[index%4]+'-study-card.webp',
        alt:title,description:'Demonstration artwork for trying checkout.',demo:true });
    });
  }
  const serialized = JSON.stringify({ venues, events, works, profiles, demo, standalone }).replace(/</g,'\\u003c');
  const city=visitCity(query.get('city'));
  const selected=visitTab(path,query);
  const title = visitTitle(selected, city);
  const cityName=city==='santa-fe' ? 'Santa Fe' : 'Taos';
  const inCity=rows=>rows.filter(row=>row.city===city);
  const first=selected==='now' ? inCity(events)[0] || inCity(venues).find(venue=>venue.image) || inCity(venues)[0] :
    selected==='art' ? inCity(works)[0] : null;
  const tabLink=(name,label)=>`<a href="${esc(visitHref(name,city,standalone))}" data-visit-tab="${name}"${name===selected?' aria-current="page"':''}>${label}</a>`;
  return `<section class="visit-shell" data-visit-app data-visit-default="${selected}" data-visit-city="${city}">
    <div class="visit-top"><a href="/" class="visit-brand sun-brand" aria-label="ArtSouthwest home">${wordmark}</a><div><a data-visit-catalog href="/${city}">Catalog</a><button type="button" data-visit-account hidden>Sign in</button></div></div>
    <div id="visit-view" class="visit-view" tabindex="-1">
      <h1>${esc(title)}</h1>
      ${first ? `<p>${cityName} · Swipe right to save or left to pass.</p><article class="visit-card" data-kind="${esc(first.type)}">
        ${first.image ? `<img src="${esc(first.image)}" alt="${esc(first.alt || first.title)}" decoding="async">` : ''}
        <div class="visit-card-body"><p class="eyebrow">${esc(first.kind)}</p><h2>${esc(first.title)}</h2><p>${esc(first.area)}</p>
        ${first.link ? `<a class="text-link" href="${esc(first.link)}">View details</a>` : ''}</div></article>` : ''}
      <noscript><p>Enable JavaScript to swipe and save. <a href="/${city}">Browse the catalog</a> or <a href="/plan?classic=1">open the basic planner</a>.</p></noscript>
    </div>
    <nav class="visit-tabs" aria-label="ArtSouthwest discovery">
      ${tabLink('now','Now')}
      ${tabLink('plan','Plan')}
      <button type="button" class="visit-mic" aria-label="Open concierge" data-visit-concierge><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v4m-3 0h6"/></svg></button>
      ${tabLink('art','Art')}
      ${tabLink('collection','My Collection<span data-visit-count hidden></span>')}
    </nav>
    <p class="visit-status" role="status" aria-live="polite"></p>
    <dialog class="visit-dialog" aria-labelledby="visit-dialog-title">
      <header><h2 id="visit-dialog-title"></h2><form method="dialog"><button aria-label="Close">×</button></form></header><div data-visit-dialog-body></div>
    </dialog>
    <script type="application/json" id="visit-data">${serialized}</script>
    <script type="module" src="${esc(script)}"></script>
  </section>`;
}

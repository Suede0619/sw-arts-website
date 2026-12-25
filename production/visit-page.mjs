import { visitTitle } from './visit-routing.mjs';
import { visitEvents } from './visit-events.mjs';

const labels = { gallery:'Gallery', experience:'Experience', food:'Dining', lodging:'Lodging' };
const plannerStops = {
  'la-cueva':'la-cueva', 'doc-martins':'doc-martins', juliette:'juliette', 'untitled-fine-art':'untitled-fine-art',
  'r-c-gorman-navajo-gallery-taos':'r-c-gorman-navajo-gallery-taos', 'momo-taos':'momo-taos', 'taos-inn':'taos-inn', 'the-shed':'sf-the-shed', santacafe:'sf-santacafe',
  owings:'sf-owings','hecho-a-mano':'sf-hecho-a-mano','la-fonda':'sf-la-fonda',
  'harwood-museum-of-art':'harwood', 'couse-sharp-historic-site':'couse-sharp',
  'taos-art-museum-at-fechin-house':'fechin', 'wilder-nightingale':'wilder',
  'manzanita-market':'manzanita', 'lamberts-of-taos':'lamberts',
  'okeeffe-museum':'sf-okeeffe','nm-museum-art':'sf-art-museum','site-santa-fe':'sf-site',
};
const studies = ['landscape','abstract','ceramic','sage'];
const demoNames = ['Lark Vale','Rowan Finch','Sage Neri','Mara Quill','Tess Alder','River Sol','Inez Reed','Remy Pike'];
const practices = ['Landscape painting','Textiles','Ceramics','Painting','Printmaking','Sculpture','Photography','Drawing'];

export function visitVenues(places, placeHref, standalone = false) {
  return places.map(place => ({
    id:placeHref(place), kind:labels[place.category], type:'place', title:place.name,
    city:place.city, area:place.locality, description:place.description, address:place.visitContact?.exhibitionsOnly ? undefined : place.visitContact?.address,
    exhibitionsOnly:place.visitContact?.exhibitionsOnly,
    image:place.image && (!standalone || place.image.storage!=='neon') ? '/'+place.image.src : null, alt:place.image?.alt, link:placeHref(place),
    planId: plannerStops[place.id] || place.id,
  }));
}

export function renderVisit({ city, selected, places, artists, editorial, demo, standalone, script, urls, media, esc }) {
  const venues = visitVenues(places, urls.place, standalone);
  const events = visitEvents(editorial?.upcoming || editorial?.week || [],venues);
  const works = artists.flatMap(artist => artist.availableWorks.map(work=>({
    id:urls.work(work), type:'work', kind:'Artwork', title:work.title, area:artist.name, city:artist.market,
    destinations:work.destinations,
    medium:work.medium, size:work.dimensions && [work.dimensions.height,work.dimensions.width,work.dimensions.depth].filter(Boolean).join(' × ')+' '+work.dimensions.unit,
    price:work.price?.currency==='USD' ? work.price.amountMinor : null, description:work.story,
    image:media(work.images[0]), alt:work.images[0]?.alt, link:urls.work(work),
  })));
  // Preserve bookmarks for sold pieces without offering them in Discover or on routes.
  const soldWorks = artists.flatMap(artist => artist.works.filter(work=>work.availability==='sold').map(work=>({
    id:urls.work(work), type:'work', kind:'Artwork · Sold', title:work.title, area:artist.name, city:artist.market,
    image:media(work.images[0]), alt:work.images[0]?.alt, link:urls.work(work),
  })));
  const profiles = artists.map(artist=>({
    id:urls.artist(artist), kind:'Artist', type:'artist', title:artist.name, city:artist.market, area:artist.city,
    destinations:artist.destinations,
    image:media(artist.portrait), alt:artist.portrait?.alt, description:artist.bio, link:urls.artist(artist),
    website:artist.website, contact:artist.contactLink, practice:artist.works[0]?.medium,
    galleries:artist.destinations.filter(place=>place.key==='gallery').map(place=>place.name),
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
  const serialized = JSON.stringify({ venues, events, works, soldWorks, profiles, demo, standalone }).replace(/</g,'\\u003c');
  const title = visitTitle(selected, city);
  return `<section class="visit-shell full-section inset" data-visit-app data-visit-default="${selected}" data-visit-city="${city}">
    <div class="visit-top">
      <a data-visit-catalog href="/${city}">Catalog</a>
      <a class="button secondary" data-visit-other hidden></a>
      <button type="button" data-visit-account hidden>Sign in</button>
    </div>
    <div id="visit-view" class="visit-view" tabindex="-1">
      <h1>${esc(title)}</h1>
      <noscript><p>Enable JavaScript to swipe and save. <a href="/${city}">Browse the catalog</a> or <a href="/routes?classic=1">open the basic planner</a>.</p></noscript>
    </div>
    <p class="visit-status" role="status" aria-live="polite"></p>
    <dialog class="visit-dialog" aria-labelledby="visit-dialog-title">
      <header><h2 id="visit-dialog-title"></h2><form method="dialog"><button aria-label="Close">×</button></form></header><div data-visit-dialog-body></div>
    </dialog>
    <script type="application/json" id="visit-data">${serialized}</script>
    <script type="module" src="${esc(script)}"></script>
  </section>`;
}

export const routeLandmarks = {
  taos: { name:'Taos Plaza', title:'Taos Plaza, part of the Taos Downtown Historic District', author:'Bjc471',
    src:'assets/route-taos-plaza-4685cdad08d1.webp',
    source:'https://commons.wikimedia.org/wiki/File:Taos_Plaza,_part_of_the_Taos_Downtown_Historic_District.JPG',
    license:'CC BY-SA 3.0', licenseUrl:'https://creativecommons.org/licenses/by-sa/3.0/' },
  'santa-fe': { name:'Santa Fe Plaza', title:'Santa Fe Plaza gazebo', author:'WikTalksmart',
    src:'assets/route-santa-fe-plaza-631925e0b127.webp',
    source:'https://commons.wikimedia.org/wiki/File:Santa_Fe_Plaza_gazebo.jpg',
    license:'CC BY-SA 4.0', licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/' },
};

export function renderPhotoCredits(places, { cities, esc, filter, link, placeHref, workHref, artists, events }) {
  function entry(place, route = false) {
    const { source, title, author, notice, license, licenseUrl } = place.image.credit;
    const publisher = new URL(source).hostname.replace(/^www\./, '');
    const search = [place.name, cities[place.city], publisher, title, author, notice, license].join(' ');
    return `<div data-filter-item data-filter-text="${esc(search)}">
      <dt>${link(route ? '/routes?city='+place.city : placeHref(place), place.name, route ? 'credit-route' : 'credit-listing')}</dt>
      <dd>
        ${title ? `<cite>${esc(title)}</cite> ` : ''}${author ? esc((title ? 'by ' : 'Photo by ') + author) : ''}${esc(notice)}
        <span class="credit-links">${link(source, publisher, 'credit-source', { newTab: true })}
        ${license ? link(licenseUrl, license, 'credit-license', { newTab: true }) : ''}</span>
      </dd>
    </div>`;
  }

  const groups = Object.entries(cities).map(([city, label]) => {
    const entries = places.filter(place => place.city === city && place.image)
      .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
    const landmark = routeLandmarks[city];
    if (!entries.length && !landmark) return '';
    const route = landmark ? entry({ city, name:landmark.name, image:{ credit:{ ...landmark,
      notice:'. Resized and converted to WebP for routes. The thumbnail uses the same license as the original.' } } }, true) : '';
    // Only public records belong here. Keep internal provenance and upload metadata private.
    const attributions = new Map();
    function add(key, href, title, credit) {
      if (!key || !credit?.trim() || attributions.has(key)) return;
      attributions.set(key, `<div data-filter-item data-filter-text="${esc([label,title,credit].join(' '))}">
        <dt>${link(href,title,'credit-listing')}</dt><dd>${esc(credit)}</dd></div>`);
    }
    for (const row of events) {
      if (row.city === city && row.id) add(row.image, '/'+city+'/whats-on/'+row.id, row.title, row.imageCredit);
    }
    for (const artist of artists.filter(item=>item.market===city)) {
      for (const work of artist.works) work.images.forEach((image,index)=>{
        const number = work.images.length>1 ? ' · Image '+(index+1) : '';
        add(image.id, workHref(work), work.title+' · '+artist.name+number, image.credit);
      });
    }
    return `<section class="credit-city"><h2>${esc(label)}</h2>
      ${route ? '<dl class="route-credits">'+route+'</dl>' : ''}
      ${attributions.size ? '<dl>'+[...attributions.values()].join('')+'</dl>' : ''}
      <dl class="photo-credits-list">${entries.map(item => entry(item)).join('')}</dl></section>`;
  });

  return `<article class="photo-credits full-section inset bottom-space">
    <header class="page-lead">
      <h1>Photo Credits</h1>
      <p>Find credits for places, events and art. We include the photographer’s name and license when we can confirm them. We crop and resize some images for display.</p>
      <p>ArtSouthwest used generative AI for the Taos homepage scenes and the four category illustrations. These studies depict imagined scenes and works.</p>
    </header>
    ${filter('Search by city, place, title or photographer')}
    <div class="credit-cities">${groups.join('')}</div>
  </article>`;
}

export function renderPhotoCredits(places, { cities, esc, filter, link, placeHref }) {
  function entry(place) {
    const { source, title, author, notice, license, licenseUrl } = place.image.credit;
    const publisher = new URL(source).hostname.replace(/^www\./, '');
    const search = [place.name, cities[place.city], publisher, title, author, notice, license].join(' ');
    return `<div data-filter-item data-filter-text="${esc(search)}">
      <dt>${link(placeHref(place), place.name, 'credit-listing')}</dt>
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
    if (!entries.length) return '';
    return `<section class="credit-city"><h2>${esc(label)}</h2>
      <dl class="photo-credits-list">${entries.map(entry).join('')}</dl></section>`;
  });

  return `<article class="photo-credits full-section inset bottom-space">
    <header class="page-lead">
      <h1>Photo Credits</h1>
      <p>Each place links to its listing and the source of its image. We include the photographer’s name and license when we can confirm them. We crop and resize some images for display.</p>
      <p>Look for portrait, artwork and event credits on their individual pages. ArtSouthwest used generative AI to illustrate the gallery interior and four art studies.</p>
    </header>
    ${filter('Search by city, place or photographer')}
    <div class="credit-cities">${groups.join('')}</div>
  </article>`;
}

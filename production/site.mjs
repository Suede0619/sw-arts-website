import { createDirectories, dailySelection, shuffle } from './directory-rotation.mjs';
import { renderPhotoCredits } from './photo-credits.mjs';
import { artCategories, artworkTerms, categoryLinks, categoryResults } from './art-categories.mjs';
import { categoryCards } from './art-studies.mjs';
import { renderAbout } from './about.mjs';
import { planningPhotos, purposeMessages, purposeSlot } from './home-rotation.mjs';
import { renderVisit, visitVenues } from './visit-page.mjs';
import { visitHref, visitTitle, visitTab, visitCity } from './visit-routing.mjs';
import { calendarRange, calendarSuffix, createEditorialPages } from './editorial.mjs';
import { artistVisits, destinations, galleryDirectory, visitDetails, workVisits } from './art-visits.mjs';
import { bookmark, routeIcon } from './listing-icons.mjs';

const cities = { taos: 'Taos', 'santa-fe': 'Santa Fe' };
const sections = {
  art: 'Art & Artists', galleries: 'Galleries', experiences: 'Experiences',
  'whats-on': 'What’s On', food: 'Dining', lodging: 'Lodging',
};
const routes = new Map([['galleries', 'gallery'], ['experiences', 'experience'], ['food', 'food'], ['lodging', 'lodging']]);
const placeSections = Object.fromEntries([...routes].map(([view, category]) => [category, view]));
const cityTitle = (view, city) => (view === 'artists' ? 'Artists' : sections[view]) + ' in ' + cities[city];
const routeLabel = 'Create a route';
const planRouteHref = city => '/' + city + '/plan-route';
const cityPattern = /^(taos|santa-fe)$/;
export const mark = `<svg xmlns="http://www.w3.org/2000/svg" fill="none" color="#8a4432" stroke="currentColor" class="sun-mark" viewBox="0 0 48 40" aria-hidden="true" stroke-linecap="round" stroke-width="2.8">
  <path d="M3 29h42M12 35h24M10 29a14 14 0 0 1 28 0"/>
  <path d="M17 29a7 7 0 0 1 14 0" fill="currentColor" stroke="none"/>
  <path d="M24 3v6M12 6.5l2.8 5M4 16l4.3 2.5M36 6.5l-2.8 5M44 16l-4.3 2.5"/>
</svg>`;
const wordmark = `${mark}<span>ArtSouthwest</span>`;
const idPattern = /^[a-z0-9][a-z0-9-]*$/i;
const priceFormatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function external(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

function media(item) {
  return typeof item?.id === 'string' && idPattern.test(item.id) ? '/api/catalog/media/' + item.id : '';
}

function image(src, alt, { width = 700, height = 460, eager = false } = {}) {
  return `<img src="${esc(src)}" alt="${esc(alt)}" width="${width}" height="${height}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;
}

function link(href, title, style = 'text-link', { newTab = false } = {}) {
  return `<a class="${style}" href="${esc(href)}"${newTab ? ' target="_blank" rel="noopener"' : ''}>${esc(title)}</a>`;
}

function sectionHeading(label, title, href, cta, style) {
  return `<div class="section-heading"><div>${label ? `<span class="eyebrow">${esc(label)}</span>` : ''}<h2>${esc(title)}</h2></div>${href ? link(href, cta, style) : ''}</div>`;
}

function breadcrumb(city, parent, parentLabel, cityHref = '/' + city) {
  const category = parent ? `<span aria-hidden="true">/</span><a href="${esc(parent)}">${esc(parentLabel)}</a>` : '';
  return `<nav class="breadcrumb" aria-label="Breadcrumb"><a href="${esc(cityHref)}">${cities[city]}</a>${category}</nav>`;
}

function lead(city, title, copy, parent, parentLabel) {
  return `<div class="page-lead">${breadcrumb(city, parent, parentLabel)}
    <div class="page-lead-row"><div><h1>${esc(title)}</h1>${copy ? `<p>${esc(copy)}</p>` : ''}</div></div></div>`;
}

function save(href, title, label, canRoute = true, routeHref) {
  const button = `<button type="button" class="inline-save" title="Save" data-save="${esc(href)}" data-title="${esc(title)}" data-label="${esc(label)}" aria-label="Save ${esc(title)} to your plan" aria-pressed="false">${bookmark}</button>`;
  if (!canRoute) return button;
  const route = routeHref || '/routes?' + new URLSearchParams({ city: href.split('/')[1], stop: href });
  return `<span class="object-icons"><a class="inline-route" title="Add to route" aria-label="Add to route" href="${esc(route)}">${routeIcon}</a>${button}</span>`;
}

function placeHref(place) {
  return `/${place.city}/${placeSections[place.category]}/${place.id}`;
}

function artistHref(artist) {
  return `/${artist.market}/artists/${artist.slug}`;
}

function workHref(work) {
  return artistHref(work.artist) + '/' + work.id;
}

function price(work) {
  return work.price?.currency === 'USD' && Number.isSafeInteger(work.price.amountMinor) ? priceFormatter.format(work.price.amountMinor / 100) : '';
}

function buildArtists(items, galleries) {
  return items.flatMap(artist => {
    const city = String(artist.city).split(',')[0].replace(/\s+NM\.?$/i, '').trim();
    const market = cityPattern.test(artist.market) ? artist.market :
      /^santa fe$/i.test(city) ? 'santa-fe' : /^(taos|el prado|arroyo seco|arroyo hondo|ranchos de taos|taos ski valley|rinconada)$/i.test(city) ? 'taos' : '';
    if (!market || !idPattern.test(artist.slug)) return [];
    const visits = artistVisits(artist, galleries);
    const profile = { ...artist, market, visits, destinations: destinations(visits) };
    profile.works = (artist.works || []).filter(work => idPattern.test(work.id) && media(work.images?.[0]))
      .map(work => {
        const locations = workVisits(work, visits);
        return { ...work, ...artworkTerms(work), artist: profile, visits: locations, destinations: destinations(locations) };
      });
    profile.availableWorks = profile.works.filter(work => work.availability !== 'sold');
    return [profile];
  });
}

function artCard(work) {
  const href = workHref(work);
  const photo = work.images[0];
  const search = [work.title, work.artist.name, work.medium, price(work), ...work.categories.map(key => artCategories.get(key)), ...work.tags];
  return `<article class="art-card" data-filter-item data-filter-text="${esc(search.join(' '))}">
    <a class="art-image" href="${href}">${image(media(photo), photo.alt || work.title, { width: 420, height: 470 })}</a>
    <div class="art-meta"><span class="art-type">${esc(work.medium)}</span>
    <h3><a href="${href}">${esc(work.title)}</a></h3><p>${esc(work.artist.name)}</p></div>
    <div class="card-bottom">${price(work) ? `<span class="art-price">${esc(price(work))}</span>` : ''}
      ${save(href, work.title, work.artist.name, work.destinations.length)}</div></article>`;
}

function artistCard(artist, style) {
  const href = artistHref(artist);
  const portrait = media(artist.portrait);
  const summary = artist.bio.length > 170 ? artist.bio.slice(0, 170).replace(/\s+\S*$/, '') + '…' : artist.bio;
  return `<article class="artist-card" data-filter-item data-filter-text="${esc(artist.name + ' ' + artist.city)}">
    ${portrait ? `<a class="artist-portrait" href="${href}">${image(portrait, artist.portrait.alt || artist.name, { width: 590, height: 380 })}</a>` : ''}
    <span class="eyebrow">${esc(artist.city)}</span><h3><a href="${href}">${esc(artist.name)}</a></h3>
    <p>${esc(summary)}</p>
    <div class="card-bottom">${link(href, 'Meet the artist', style)}${save(href, artist.name, artist.city, artist.destinations.length)}</div></article>`;
}

function placeVisual(place, className = 'place-image', { eager = false, showCaption = false } = {}) {
  const position = place.image.position ? ` data-photo-position="${esc(place.image.position)}"` : '';
  const photo = image('/' + place.image.src, place.image.alt, { eager });
  // Some legacy captions combine a work description and a photographer's byline.
  const description = showCaption && place.image.caption?.replace(/(?:^|\s+)photo(?:graph)?(?: by | credit:).*$/i, '');
  const caption = description ? `<figcaption>${esc(description)}</figcaption>` : '';
  return caption ? `<figure class="${className}"${position}>${photo}${caption}</figure>` :
    `<div class="${className}"${position}>${photo}</div>`;
}

function experienceCard(place, home = false) {
  const href = placeHref(place);
  return `<article class="place-card" data-filter-item data-filter-text="${esc(place.name + ' ' + place.locality + ' ' + place.description)}">${placeVisual(place)}
    <span class="locality">${esc(place.locality)}</span><h3><a href="${href}">${esc(home ? shortTitles[place.id] || place.name : place.name)}</a></h3>
    <p>${esc(place.description)}</p><div class="card-bottom">${link(href, 'Take a closer look', home ? outline : undefined)}${save(href, place.name, place.locality)}</div></article>`;
}

function hospitalityCard(place) {
  const href = placeHref(place);
  return `<article class="hospitality-card" data-filter-item data-filter-text="${esc(place.name + ' ' + place.locality)}">
    ${placeVisual(place, 'hospitality-image')}
    <span class="locality">${esc(place.locality)}</span><h3><a href="${href}">${esc(place.name)}</a></h3><p>${esc(place.description)}</p>
    <div class="card-bottom">${link(href, place.category === 'food' ? 'Explore the table' : 'Explore the stay')}${save(href, place.name, place.locality)}</div></article>`;
}

function galleryRow(place) {
  const href = placeHref(place);
  return `<article class="gallery-row production-gallery-row" data-filter-item data-filter-text="${esc(place.name + ' ' + place.locality)}"><div class="gallery-row-title">${placeVisual(place, 'gallery-row-image')}<div><span class="locality">${esc(place.locality)}</span><h3><a href="${href}">${esc(place.name)}</a></h3></div></div>
    <p>${esc(place.description)}</p><div class="row-actions">${link(href, 'Explore')}${save(href, place.name, place.locality)}</div></article>`;
}

function askBand(city, mobileVisit) {
  const description=city==='taos'?'Build a Taos route around galleries, museums and a meal.' :
    mobileVisit?'Build a Santa Fe route around museums and local landmarks.':'Browse Santa Fe or plan a day trip to Taos.';
  return `<div class="ask-band"><div><h3>Make a day of it</h3><p>${description}</p></div>${link(mobileVisit?visitHref('plan',city):'/routes', routeLabel, 'button')}</div>`;
}

function empty(title, description, href, label) {
  return `<div class="empty"><h2>${esc(title)}</h2><p>${esc(description)}</p>${link(href, label, 'button secondary')}</div>`;
}

const taosScenes = [
  ['courtyard-19f7c96f9ea1', 'A turquoise door and geraniums in a sunlit adobe courtyard'],
  ['mesa-87fccefa78c8', 'A path through sagebrush beneath billowing clouds'],
  ['studio-f001cc81365d', 'A landscape on an easel in a sunlit studio'],
  ['clay-aa4f46263af1', 'Hands shaping a red clay bowl on a wheel'],
  ['acequia-475ae5b5842c', 'Gold cottonwoods reflected in an acequia'],
].map(([id, alt]) => ({ id, alt, src: '/assets/home-' + id + '.webp' }));

const categoryOrders = new Map(Object.keys(cities).map(city =>
  [city, shuffle([...artCategories.keys()], city + '/art-categories')]));

function categoryStudies(city, now) {
  const order = categoryOrders.get(city);
  const cards = categoryCards(city, order, now);
  return `<div class="art-grid home-art-grid studies" data-city="${city}" data-order="${order.join(' ')}">${cards.map(({ href, file, alt, title }) =>
    `<a class="art-card" href="${href}"><div class="art-image">${image('/assets/' + file, alt, { width: 420, height: 470 })}</div>
      <div class="art-meta"><h3>${esc(title)}</h3></div></a>`).join('')}</div>`;
}

const editorialPages = createEditorialPages({ esc,image,link,lead,save,breadcrumb });
const outline = 'button secondary';
const shortTitles = {
  'rio-grande-gorge-overlook-and-west-rim-walk': 'Gorge Bridge & Rim Trail',
  'san-francisco-de-asis-mission-church': 'San Francisco de Asís',
  'john-dunn-bridge-black-rock-hot-springs': 'John Dunn Bridge',
  'nm-river-adventures-racecourse-half-day': 'Racecourse Rafting',
  'taos-ski-valley-mountain-day': 'Taos Ski Valley',
  'taos-art-museum-at-fechin-house': 'Taos Art Museum',
  'taos-center-for-the-arts': 'Taos Center for the Arts',
  'iaia-mocna': 'IAIA MoCNA',
  cca: 'Center for Contemporary Arts',
  wheelwright: 'Wheelwright Museum',
  'museum-indian-arts': 'Indian Arts & Culture',
};

function visitChoices(city, places, artists, mobileVisit, now, standalone = false) {
  // Keep public image URLs and descriptions in the same order on both pages.
  function pool(group, photos) {
    const bySrc = new Map(photos.map(photo => [photo.src, photo]));
    return shuffle([...bySrc.keys()], city + '/planning/' + group).map(src => bySrc.get(src));
  }
  const placePhotos = category => pool(category, places
    .filter(place => place.category === category && place.image?.src)
    .map(place => ({ src: '/' + place.image.src, alt: place.image.alt || place.name })));
  const pools = {
    art: pool('art', artists.flatMap(artist => artist.availableWorks.map(work => ({
      src: media(work.images[0]), alt: work.images[0].alt || work.title,
    })))),
    galleries: placePhotos('gallery'),
    experiences: placePhotos('experience'),
  };
  const photos = planningPhotos(pools, now);
  const heading = standalone ? 'h1' : 'h2';
  const subheading = standalone ? 'h2' : 'h3';
  const choices = [
    ['Start with your favorites', 'Save the galleries, cafés and events that catch your eye. Choose a day and put your stops in order.', 'Open Saved', visitHref('collection', city) + '#saved'],
    ['Plan with Spark', 'Tell Spark where you’ll start, how much time you have and what interests you. Review the route and make it yours.', 'Try Spark', visitHref('plan', city)],
    ['Discover by swiping', 'Explore one place at a time. Swipe right to save a find or left to pass, then build a route from your picks.', 'Start swiping', visitHref('now', city)],
  ];
  return `<section class="section full-section inset home-planning" data-photo-pools="${esc(JSON.stringify(pools))}">
    <div class="section-heading"><div><span class="eyebrow">PLAN YOUR ROUTE</span><${heading}>A Day in ${cities[city]}</${heading}></div></div>
    <div class="home-trio">${choices.map(([title, copy, cta, href], i) => {
      const photo = photos[i];
      const visual = photo ? `<div class="trip-photo">${image(photo.src, photo.alt, { eager: standalone })}</div>` : '';
      return `<article>${visual}<${subheading}>${title}</${subheading}><p>${copy}</p>
        ${link(mobileVisit ? href : ['/saved', '/routes', '/' + city + '/experiences'][i], !mobileVisit && i === 2 ? 'Browse experiences' : cta, outline)}</article>`;
    }).join('')}</div></section>`;
}

function editorialHome(city, places, artists, editorial, mobileVisit, now, artistOrigin) {
  const label = cities[city];
  const taos = city === 'taos';
  const intro = taos
    ? 'Start in the galleries along Bent Street. Linger over lunch, then follow Ledoux Street to the museums and studios of Taos.'
    : 'Follow the galleries along Canyon Road or spend an afternoon with contemporary art in the Railyard. Find a table nearby for dinner.';
  const purpose = purposeMessages[purposeSlot(now)];
  const pick = (section, items, count) => dailySelection(city, section, items, count, now);
  const experiences = places.filter(p => p.category === 'experience' && p.image);
  const [scene] = pick('hero', taos ? taosScenes : experiences, 1);
  const choices = pick('guide', experiences, 3);
  const featured = pick('artists', artists, 3);
  const heading = (label, title, href, cta) => sectionHeading(label, title, href, cta, outline);
  return `<section class="hero full-section inset">
    ${scene ? `<div class="hero-image">${image(taos ? scene.src : '/' + scene.image.src, taos ? scene.alt : scene.image.alt, { width: 1280, height: 854, eager: true })}</div>` : ''}
    <div class="hero-copy"><span class="eyebrow">Northern New Mexico</span><h1>Explore <em>${label}</em></h1>
    <p>${intro}</p>
    <div class="hero-actions">${link(planRouteHref(city), routeLabel, 'button')}
      ${mobileVisit ? link(visitHref('now', city), 'Discover', outline) : link('/' + city + '/galleries', 'Browse Galleries', outline)}</div>
    </div></section>
    <section class="section full-section inset home-collection">
    ${heading('Art Categories', 'The Southwest in color, clay, and light', '/' + city + '/galleries', 'Galleries in ' + label)}
    <p class="study-note">Follow a ridgeline, the curve of a pot or the gaze of a portrait into the collection.</p>
    ${categoryStudies(city, now)}</section>
    <section class="section full-section inset home-artists">
    ${heading('Artist Profiles', 'Featured Artists', featured.length ? '/' + city + '/artists' : artistOrigin + '/?campaign=taos-artists', featured.length ? 'All Artists' : 'Artist Submissions')}
    ${featured.length ? `<div class="artist-grid">${featured.map(artist => artistCard(artist, outline)).join('')}</div>` :
      `<p class="muted">Our first ${label} profiles are in preparation. Artists working in the region can submit a portfolio for review.</p>`}</section>
    <section class="mission-block full-section full-bleed"><div><span class="eyebrow">Our Purpose</span><h2>${esc(purpose.heading)}</h2></div>
      <div class="mission-copy"><p>${esc(purpose.text)}</p>${link('/about', 'Why we built ArtSouthwest', outline)}</div></section>
    <section class="section full-section inset home-guide">${heading('Local Guide', 'Experiences in ' + label, '/' + city + '/experiences', 'All Experiences')}
    <div class="experience-grid home-trio">${choices.map(place => experienceCard(place, true)).join('')}</div></section>
    ${editorialPages.cityFeature(city,editorial)}
    ${visitChoices(city, places, artists, mobileVisit, now)}`;
}

function filter(label) {
  return `<div class="filter-bar"><div class="filter-field"><label for="catalog-filter">${esc(label)}</label><input id="catalog-filter" type="search" data-catalog-filter></div><span class="muted" data-filter-count aria-live="polite"></span></div><p class="notice" id="filter-empty" hidden>No listings match this search. <button class="text-link" type="button" data-clear-search>Clear search</button></p>`;
}

function artPage(city, view, artists, mobileVisit, category, query) {
  const isArtists = view === 'artists';
  const works = artists.flatMap(artist => artist.availableWorks);
  if (category) {
    return `<section class="full-section inset bottom-space">
      ${lead(city, artCategories.get(category), '', '/' + city + '/art', sections.art)}
      ${categoryLinks(city, category)}
      ${categoryResults(city, category, works, query, { artCard, empty, esc })}
      ${askBand(city, mobileVisit)}</section>`;
  }
  const cards = isArtists ? artists.map(artist => artistCard(artist)) : works.map(artCard);
  return `<section class="full-section inset bottom-space">${lead(city, cityTitle(view, city), 'Explore the collection and meet the artists behind the work.')}
    <nav class="tabs" aria-label="Art catalog"><a href="/${city}/art" ${isArtists ? '' : 'class="active" aria-current="page"'}>Works</a><a href="/${city}/artists" ${isArtists ? 'class="active" aria-current="page"' : ''}>Artists</a></nav>
    ${isArtists ? '' : categoryLinks(city)}
    ${cards.length ? filter(isArtists ? 'Find an artist' : 'Find a work, medium or tag') + `<div class="${isArtists ? 'artist-grid' : 'art-grid'}">${cards.join('')}</div>` : empty(isArtists ? 'Artist profiles are coming' : 'The collection is taking shape', 'Look for new work as artists join the catalog.', '/' + city + '/galleries', 'Browse galleries')}${askBand(city,mobileVisit)}</section>`;
}

function listingPage(city, category, { rows: places, featured }, mobileVisit) {
  const label = cities[city];
  if (!places.length) {
    const title = cityTitle(placeSections[category], city);
    return `<section class="full-section inset bottom-space">${lead(city, title, 'No listings are available right now.')}${askBand(city, mobileVisit)}</section>`;
  }
  if (category === 'gallery') {
    return `<section class="full-section inset bottom-space">${lead(city, cityTitle('galleries', city), 'Find galleries by neighborhood and explore their programs.')}
    ${featured ? `<div class="gallery-spotlight">${placeVisual(featured, 'image-block', { eager: true })}<div class="spotlight-copy"><span class="eyebrow">${esc(featured.locality)}</span><h2>${esc(featured.name)}</h2><p>${esc(featured.description)}</p><div class="listing-actions">${link(placeHref(featured), 'Explore the gallery')}${save(placeHref(featured), featured.name, featured.locality)}</div></div></div>` : ''}
    ${filter('Find a gallery')}${places.map(galleryRow).join('')}${askBand(city,mobileVisit)}</section>`;
  }
  if (category === 'experience') return `<section class="full-section inset bottom-space">${lead(city, cityTitle('experiences', city), 'Museums, studio visits and places to spend time outdoors.')}${filter('Find an experience or neighborhood')}<div class="experience-grid">${places.map(place => experienceCard(place)).join('')}</div>${askBand(city,mobileVisit)}</section>`;
  const staying = category === 'lodging';
  return `<section class="full-section inset bottom-space">${lead(city, cityTitle(placeSections[category], city), (staying ? 'Distinctive stays' : 'Restaurants and cafés') + ' in and around ' + label + '.')}
    <nav class="tabs" aria-label="Dining and lodging"><a href="/${city}/food" ${staying ? '' : 'class="active" aria-current="page"'}>Dining</a><a href="/${city}/lodging" ${staying ? 'class="active" aria-current="page"' : ''}>Lodging</a></nav>
    ${filter(staying ? 'Find a stay or neighborhood' : 'Find a restaurant or neighborhood')}<div class="hospitality-grid">${places.map(hospitalityCard).join('')}</div>${askBand(city,mobileVisit)}</section>`;
}

// The heading supplies the subject only when the paragraph continues the sentence.
function afterHeading(text, name) {
  const rest = text.slice(name.length);
  return text.startsWith(name) && /^\s+\p{Ll}/u.test(rest) ? rest.trimStart() : text;
}

function detailPlace(place) {
  const href = placeHref(place);
  const visual = placeVisual(place, 'place-detail-art', { eager: true, showCaption: true });
  const [opening, ...body] = place.detail || [place.description];
  const subject = opening.startsWith('The ' + place.name + ' ') ? 'The ' + place.name : place.name;
  const copy = [afterHeading(opening, subject), ...body].map(paragraph => `<p>${esc(paragraph)}</p>`).join('');
  const section = placeSections[place.category];
  const contact = place.visitContact;
  const direct = contact?.phone ? link('tel:' + contact.phone, contact.phone.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3'), 'visit-contact-link') :
    contact?.email ? link('mailto:' + contact.email, contact.email, 'visit-contact-link') : '';
  const visitDetails = contact ? `<p class="visit-contact">${esc(contact.address)}${contact.locationLabel ? ' (' + esc(contact.locationLabel) + ')' : ''}${direct ? '<br>' + direct : ''}${contact.phoneLabel ? ' (' + esc(contact.phoneLabel) + ')' : ''}</p>` : '';
  return `<section class="full-section inset bottom-space">
    <div class="page-lead detail-lead">${breadcrumb(place.city, '/' + place.city + '/' + section, sections[section])}</div>
    <div class="place-detail-hero">${visual}<div class="place-detail-copy">
    <span class="eyebrow locality">${esc(place.locality)}</span>
    <h1>${esc(place.name)}</h1>
    ${copy}${visitDetails}
    <div class="listing-actions">${place.publicPhone && !contact ? link('tel:' + place.publicPhone, 'Call ' + place.name, 'button') :
      link(place.source, place.sourceLabel || 'Visit the official site', 'button', { newTab: place.category !== 'gallery' })}${save(href, place.name, place.locality)}</div></div></div></section>`;
}

function artDetailLead(city, href, label) {
  return `<div class="page-lead detail-lead">${breadcrumb(city, href, label, '/' + city + '/art')}</div>`;
}

function detailArtist(artist) {
  const city = artist.market;
  const contact = external(artist.contactLink) || external(artist.website);
  const portrait = media(artist.portrait);
  const bio = (artist.bio || '').trim();
  const body = afterHeading(bio, artist.name);
  return `<section class="full-section inset bottom-space">
    ${artDetailLead(city, '/' + city + '/artists', 'Artists')}
    <div class="catalog-detail artist-story">
      ${portrait ? image(portrait, artist.portrait.alt || artist.name, { width: 720, height: 900, eager: true }) : ''}
      <div class="artist-bio">
        <h1>${esc(artist.name)}</h1>
        ${body ? `<p>${esc(body)}</p>` : ''}
        ${visitDetails(artist.visits, { esc, link })}
        <div class="listing-actions">${contact ? link(contact, 'Contact the artist') : ''}
          ${save(artistHref(artist), artist.name, artist.city, artist.destinations.length)}</div>
      </div>
    </div>
    <div class="section">${sectionHeading('', 'Available work')}${artist.availableWorks.length ? `<div class="art-grid">${artist.availableWorks.map(artCard).join('')}</div>` : '<p class="muted">Check back for available work.</p>'}</div></section>`;
}

function artworkFigure(photo, title, large=false) {
  return `<figure class="${large?'large-work':'artwork-view'}">${image(media(photo), photo.alt || title, large?{ width:700,height:850,eager:true }:{})}</figure>`;
}

function purchaseInquiry(contact, gallery) {
  return `<form class="purchase-inquiry" id="purchase-inquiry" data-purchase-inquiry method="post" hidden>
    <p>We’ll call you about availability and how to buy this work. A request doesn’t reserve the piece.</p>
    <div class="inquiry-fields">
      <label>Name<input name="name" autocomplete="name" maxlength="120" required></label>
      <label>Phone number<input name="phone" type="tel" autocomplete="tel" maxlength="32" required></label>
    </div>
    <label class="inquiry-consent"><input type="checkbox" name="consent" required> You may call me about this artwork.</label>
    <div class="inquiry-actions"><button class="button" type="submit">Request a call</button>
      ${gallery ? link(placeHref(gallery), 'View the gallery') : contact ? link(contact, 'Contact the artist') : ''}</div>
    <p role="alert" data-inquiry-error></p>
  </form>`;
}

function purchaseOptions(work, places, artCheckout, purchasePreview) {
  const artist = work.artist;
  const sold = work.availability === 'sold';
  const amount = price(work);
  const direct = work.seller === 'artist';
  const checkout = artCheckout && direct && amount && !purchasePreview;
  const acquireLabel = 'Acquire this work';
  const inquiryLabel = 'Inquire about this work';
  const gallery = !direct && places.find(place => place.category === 'gallery' &&
    place.name.toLowerCase().trim() === String(work.galleryName || '').toLowerCase().trim());
  const contact = direct ? external(artist.contactLink) || external(artist.website) : '';
  const label = sold ? (work.sandboxSale ? 'Sold in sandbox' : 'Sold') : amount;
  let action;
  if (sold) {
    action = link(artistHref(artist), 'See more from this artist');
  } else if (purchasePreview) {
    const title = direct && amount ? acquireLabel : inquiryLabel;
    action = purchasePreview.published ?
      `<a class="purchase-button" href="${workHref(work)}#purchase" rel="noreferrer" target="_blank">${title}</a>` :
      `<button type="button" class="purchase-button" disabled>${title}</button>`;
  } else {
    action = `${checkout ? `<button class="purchase-button" type="button" data-checkout-action data-checkout-button hidden>${acquireLabel}</button>` : ''}
      <button type="button" class="purchase-button" data-inquiry-toggle aria-controls="purchase-inquiry" aria-expanded="false"${checkout ? ' hidden' : ''}>${inquiryLabel}</button>`;
  }
  return `<div id="purchase" class="art-checkout" data-artist="${esc(artist.slug)}" data-work="${esc(work.id)}"${checkout ? ' data-art-checkout' : ''}${sold ? ' data-sold' : ''}>
    <div class="work-buy-row">
      <div class="work-offer">
        ${label ? `<p class="object-price">${esc(label)}</p>` : ''}
        ${action}
      </div>
      ${save(workHref(work), work.title, artist.name, work.destinations.length)}
    </div>
    ${purchasePreview && !sold ? `<p class="purchase-note">${purchasePreview.published ? 'Opens the published listing in the test catalog.' : direct && amount ? 'Checkout opens after publication.' : 'Inquiries open after publication.'}</p>` : ''}
    ${checkout ? `<p class="purchase-note sandbox-note">Stripe sandbox. Test payments only. Checkout adds any applicable tax to the artwork price. No delivery.</p>
      <p role="status" data-checkout-status tabindex="-1"></p>
      <button class="text-link" type="button" data-release-order hidden>Release this reservation</button>
      <section data-order-receipt hidden aria-label="Order receipt">
        <h2>Your receipt</h2>
        <dl>
          <div><dt>Artwork</dt><dd data-receipt-title></dd></div>
          <div><dt>Artist</dt><dd>${esc(artist.name)}</dd></div>
          <div><dt>Order</dt><dd data-receipt-id></dd></div>
          <div><dt>Artwork price</dt><dd data-receipt-price></dd></div>
          <div><dt>Tax</dt><dd data-receipt-tax></dd></div>
          <div><dt>Test payment</dt><dd data-receipt-total></dd></div>
        </dl>
        <p>No real charge or delivery. This receipt records a test purchase.</p>
        ${link('/'+artist.market+'/art', 'Explore more art')}
      </section>
    ` : ''}
    ${!sold && !purchasePreview ? purchaseInquiry(contact, gallery) : ''}
    ${!sold && !purchasePreview ? '<p role="status" data-inquiry-status tabindex="-1"></p>' : ''}
  </div>`;
}

function detailWork(work, places, artCheckout, purchasePreview) {
  const artist = work.artist;
  const dims = work.dimensions;
  const size = dims ? [dims.height, dims.width, dims.depth].filter(Boolean).join(' × ') + ' ' + dims.unit : '';
  const [first, ...alternates] = work.images;
  return `<section class="full-section inset bottom-space work-detail">
    ${artDetailLead(artist.market, artistHref(artist), artist.name)}
    <div class="catalog-detail">
      ${artworkFigure(first,work.title,true)}
      <div class="object-copy">
        <h1>${esc(work.title)}</h1>
        ${link(artistHref(artist), artist.name, 'work-artist')}
        <dl class="facts-table">
          <div><dt>Medium</dt><dd>${esc(work.medium)}</dd></div>
          ${size ? `<div><dt>Dimensions</dt><dd>${esc(size)}</dd></div>` : ''}
          ${work.year ? `<div><dt>Year</dt><dd>${esc(work.year)}</dd></div>` : ''}
          ${work.edition ? `<div><dt>Edition</dt><dd>${esc(work.edition)}</dd></div>` : ''}
          ${work.galleryName ? `<div><dt>Selling gallery</dt><dd>${esc(work.galleryName)}</dd></div>` : ''}
        </dl>
        ${visitDetails(work.visits, { esc, link, work: true })}
        ${purchaseOptions(work, places, artCheckout, purchasePreview)}
        ${categoryLinks(artist.market, null, work.categories)}
      </div>
    </div>
    <div class="detail-story"><h2>About this work</h2><p>${esc(work.story)}</p></div>
    ${alternates.some(photo=>media(photo)) ? `<section class="artwork-views"><h2>More views</h2><div class="art-grid">
      ${alternates.filter(photo => media(photo)).map(photo => artworkFigure(photo,work.title)).join('')}</div></section>` : ''}</section>`;
}

function planner() {
  return `<section class="full-section inset bottom-space">${lead('taos', 'Plan a day in Taos', 'Choose what you want to see and how much time you have.')}
    <div class="plan-layout"><div><form id="itinerary" class="planner-form"><div class="planner-fields">
    <label>Visit date<input type="date" name="date" required></label><label>Start time<input type="time" name="startTime" min="08:00" max="16:59" value="10:00" required></label>
    <label>Starting point<select name="start"><option value="ledoux">Ledoux Street</option><option value="plaza">Taos Plaza</option><option value="fechin">Fechin House</option></select></label>
    <label>Time available<select name="hours"><option value="3">Half day</option><option value="6">Full day</option></select></label>
    <label>Main interest<select name="interest"><option value="mixed">Art and food</option><option value="art">Galleries and museums</option><option value="history">Art and local history</option></select></label>
    <label>Getting around<select name="transport"><option value="walk">Walking</option><option value="drive">Driving</option></select></label><label>Other preferences<input name="preference" maxlength="180" autocomplete="off"></label></div>
    <button class="button" type="submit">Make my route</button></form><div id="plan-result" tabindex="-1" aria-live="polite" hidden></div></div>
    <aside class="plan-summary"><section aria-labelledby="saved-itineraries-heading">
    <h2 id="saved-itineraries-heading" tabindex="-1">Saved routes</h2><p>Routes stay in this browser.</p>
    <div id="saved-itineraries"><p class="muted">Make a route to save it here.</p></div></section>
    <h2>Saved art and places</h2><p>Find work and places you’ve saved on this device.</p>${link('/saved', 'Open saved selections', 'button secondary')}
    ${link('/santa-fe', 'Browse Santa Fe', 'text-link')}</aside></div></section>`;
}

function headLinks(city, editorial, current) {
  return Object.entries(sections)
    .filter(([view]) => view !== 'whats-on' || editorial)
    .map(([view, label]) => `<a href="/${city}/${view}"${view === current ? ' aria-current="location" class="active"' : ''}>${esc(label)}</a>`)
    .join('');
}

function photoCredits(places, artists, editorial) {
  return renderPhotoCredits(places, { cities, esc, filter, link, placeHref, workHref,
    artists, events:editorial?.all || [] });
}

function shell({ city, view, artCategory, calendarDates, title, content, css, script, purposeScript, icon, hero, artistOrigin, editorial, mobileVisit, measure }) {
  const current = view === 'artists' ? 'art' : view;
  const nav = headLinks(city, editorial, current);
  const planningPage = view === 'plan-route';
  const suffix = artCategory ? '/art/' + artCategory : planningPage || view === 'artists' || Object.hasOwn(sections, view) ? '/' + view : '';
  const plan = mobileVisit ? visitHref('plan', city) : '/routes';
  const planRoute = `<a class="plan-link" href="${planRouteHref(city)}"${planningPage ? ' aria-current="page"' : ''}>Plan Route</a>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="description" content="A curated guide to the art, galleries and places worth a visit in Taos and Santa Fe."><meta name="theme-color" content="#f6f2eb">
    <title>${esc(title)} | ArtSouthwest</title><link rel="icon" href="${icon}" type="image/svg+xml"><link rel="stylesheet" href="${css}">
    </head><body><div class="site-frame">
    <a class="skip-link" href="#main">Skip to content</a><header class="site-header full-section"${mobileVisit ? ' data-visit-enabled' : ''}>
    <a class="wordmark" href="/" aria-label="ArtSouthwest home">${wordmark}</a>
    <nav class="desktop-nav" aria-label="Main navigation">${nav}</nav><div class="header-actions">
    <details class="region-menu" name="navigation"><summary class="region-button"><span>Explore</span> ${cities[city]}</summary>
      <nav aria-label="Choose a city">${Object.entries(cities).map(([key, label]) => `<a href="/${key}${suffix}${calendarDates}"${city === key ? ' aria-current="true"' : ''}>${label}</a>`).join('')}</nav></details>
    ${planRoute}
    ${mobileVisit ? link(visitHref('collection',city),'My ArtSouthwest','account-link') : ''}
    <details class="mobile-menu" name="navigation"><summary class="menu-button" aria-label="Open navigation"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg></summary>
      <nav aria-label="Mobile navigation">${nav}${planRoute}${mobileVisit ? link(visitHref('now',city),'Discover', 'discover-link') + link(visitHref('collection',city),'My ArtSouthwest','account-link') : ''}${link(plan, routeLabel, 'planner-link')}</nav></details></div></header>
    <main id="main" tabindex="-1"${hero || planningPage ? ' class="city-home"' : ''}>${content}</main>
    <footer class="site-footer full-section"><div class="footer-top"><a href="/" class="footer-brand sun-brand">${wordmark}</a>
      <p>A local guide to art, artists and the places they call home.</p>
      <nav aria-label="Footer"><a href="/about">Our Purpose</a>${link(artistOrigin + '/?campaign=taos-artists', 'Artist Submissions', 'artist-submissions', { newTab: true })}<a href="/photo-credits">Photo Credits</a>${editorial ? link('/submit-event?city='+city,'Submit an event','event-submission') : ''}${measure ? '<button type="button" data-privacy hidden>Privacy choices</button>' : ''}</nav></div></footer>
    ${planningPage ? '' : `<a class="concierge-launch" href="${plan}"${hero ? ' hidden' : ''}>${routeIcon}${routeLabel}</a>`}<div class="toast" id="toast" role="status" aria-live="polite"></div></div>
    <script type="module" src="${script}"></script>
    ${(hero || planningPage) && purposeScript ? `<script type="module" src="${purposeScript}"></script>` : ''}</body></html>`;
}

export function createCatalog(places, assets) {
  const visitGalleries = galleryDirectory(places, placeHref);
  const directories = createDirectories(places, Object.keys(cities), [...routes.values()]);
  const placeLookup = new Map(places.map(place => [placeHref(place), place]));
  const usesPublications = path => path === '/photo-credits' || /^\/(?:$|discover$|routes$|plan$|saved$|(?:taos|santa-fe)(?:\/?$|\/(?:art|artists|plan-route)(?:\/|$)))/.test(path);
  return {
    visitGalleries,
    analyticsVenues: visitVenues(places, placeHref).map(({ id, title, kind, city, planId }) => ({ id, title, kind, city, planId })),
    usesPublications,
    directoryRosters: directories.rosters,
    restoreDirectoryHistory: directories.restore,
    render(path, published = [], { artistOrigin = 'https://artist.artsouthwest.com', editorial, mobileVisit = false, mobileDemo = false, standaloneVisit = false, artCheckout = false, purchasePreview = null, query = new URLSearchParams(), now = new Date() } = {}) {
      const parts = path.split('/').filter(Boolean);
      const [rawCity, view, slug, workId] = parts;
      const artCategory = view === 'art' && parts.length === 3 && artCategories.has(slug) ? slug : null;
      const city = cityPattern.test(rawCity) ? rawCity : 'taos';
      const cityPlaces = places.filter(place => place.city === city);
      const allArtists = buildArtists(published, visitGalleries);
      const artists = allArtists.filter(artist => artist.market === city);
      let content, title = cities[city], hero = false, headerCity = city, calendarDates = '';
      if (!rawCity || (cityPattern.test(rawCity) && !view)) {
        hero = true;
        title = cityTitle('art', city);
        content = editorialHome(city, cityPlaces, artists, editorial, mobileVisit, now, artistOrigin);
      } else if (cityPattern.test(rawCity) && view === 'plan-route' && parts.length === 2) {
        title = 'Plan Route in ' + cities[city];
        content = visitChoices(city, cityPlaces, artists, mobileVisit, now, true);
      } else if (editorial && cityPattern.test(rawCity) && view === 'whats-on' && parts.length <= 3) {
        const row=editorial.all?.find(item=>item.city===city && item.id===slug);
        if (!slug) {
          const range=calendarRange(editorial,query);
          calendarDates=calendarSuffix(range.day,range.until);
          title=cityTitle(view,city);
          content=editorialPages.calendar(city,editorial,range);
        }
        else if (row) { title=row.title; content=editorialPages.detail(city,row,editorial,query); }
      } else if (editorial && (path==='/weekly' || rawCity==='weekly' && editorial.issue)) {
        title='ArtSouthwest Weekly'; content=editorialPages.weekly(editorial,Boolean(view));
      } else if (editorial && (path==='/submit-event' || path==='/advertise')) {
        title=path==='/submit-event'?'Submit an Event':editorial.sponsorEnabled?'Advertise in ArtSouthwest Weekly':'Advertising';
        headerCity=visitCity(query.get('city'));
        content=editorialPages.submission(path==='/submit-event'?'calendar':'sponsor',editorial,query);
      } else if (editorial && path==='/advertise/status') {
        title='Sponsorship Status'; content=editorialPages.sponsorshipStatus();
      } else if (cityPattern.test(rawCity)) {
        if ((view === 'art' || view === 'artists') && !slug) {
          title = cityTitle(view, city);
          content = artPage(city, view, artists,mobileVisit);
        } else if (artCategory) {
          title = artCategories.get(artCategory) + ' in ' + cities[city];
          content = artPage(city, view, artists, mobileVisit, artCategory, query);
        } else if (view === 'artists' && slug && parts.length <= 4) {
          const artist = artists.find(item => item.slug === slug);
          const work = artist && workId && artist.works.find(item => item.id === workId);
          if (work) { title = work.title; content = detailWork(work, places, artCheckout, purchasePreview); }
          else if (artist && !workId) { title = artist.name; content = detailArtist(artist); }
        } else if (routes.has(view) && !slug) {
          const category = routes.get(view);
          title = cityTitle(view, city);
          content = listingPage(city, category, directories.forTime(city, category, now), mobileVisit);
        } else {
          const place = placeLookup.get(path);
          if (place) { title = place.name; content = detailPlace(place); }
        }
      } else if (mobileVisit && (path === '/discover' || (path === '/routes' || path === '/plan') || path === '/saved') && !query.has('classic')) {
        headerCity = visitCity(query.get('city'));
        const selected = visitTab(path, query);
        title = visitTitle(selected, headerCity);
        content = renderVisit({ city:headerCity, selected, places, artists:allArtists, editorial, demo:mobileDemo, standalone:standaloneVisit,
          script:assets.visitScript, urls:{ place:placeHref, work:workHref, artist:artistHref }, media, esc });
      } else if ((path === '/routes' || path === '/plan')) {
        title = 'Plan a day in Taos'; content = planner();
      } else if (path === '/saved') {
        title = 'Your Plan'; content = `<section class="full-section inset bottom-space">${lead('taos', title, 'Your selections stay in this browser.')}<div id="saved-selections" class="plan-list"><p class="muted">Save a work or place to find it here.</p></div></section>`;
      } else if (path === '/about') {
        title = 'Our Purpose';
        content = renderAbout({ wordmark, title, artistOrigin, link });
      } else if (rawCity === 'photo-credits' && !view) {
        title = 'Photo Credits'; content = photoCredits(places, allArtists, editorial);
      }
      const status = content ? 200 : 404;
      if (!content) {
        title = 'Page unavailable'; content = `<section class="full-section inset bottom-space">${lead(city, title, 'This listing may have been removed or moved.')}${link('/' + city, 'Browse ' + cities[city], 'button')}</section>`;
      }
      return { status, html: shell({ city:headerCity, view: cityPattern.test(rawCity) ? view : undefined, artCategory, calendarDates, title, content, ...assets, hero, artistOrigin, editorial,mobileVisit,
        measure: status === 200 && !standaloneVisit && !purchasePreview && !mobileDemo }) };
    },
  };
}

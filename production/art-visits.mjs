const text = value => typeof value === 'string' ? value.trim() : '';

// Keep the intake choices and the visitor-facing addresses on the same public roster.
export function galleryDirectory(places, placeHref) {
  return places.flatMap(place => {
    const contact = place.visitContact;
    const address = text(contact?.address);
    if (place.category !== 'gallery' || !address || contact.exhibitionsOnly) return [];
    const hours = text(contact.hours) || text(place.hours);
    return [{ href: placeHref(place), name: place.name, address, ...(hours && { hours }) }];
  });
}

// Only the published visit fields grant permission. A seller, collection location
// or studio address from another part of the artist record cannot grant it.
export function artistVisits(artist, galleries) {
  const { studio, gallery } = artist.visit || {};
  const visits = [];
  if (studio) {
    const address = text(studio.address);
    const email = text(studio.email);
    const phone = text(studio.phone);
    const hours = address && text(studio.hours);
    if (address || email || phone) visits.push({
      key: 'studio', name: 'Studio of ' + artist.name, ...(address && { address }), ...(hours && { hours }),
      ...(email && { email }), ...(phone && { phone }),
    });
  }
  if (gallery) {
    const name = text(gallery.name);
    const address = text(gallery.address);
    const hours = text(gallery.hours);
    const location = gallery.href ? galleries.find(entry => entry.href === gallery.href) :
      name && address && { name, address, ...(hours && { hours }) };
    if (location) visits.push({ key: 'gallery', ...location, exclusive: gallery.exclusive === true });
  }
  return visits;
}

export function workVisits(work, visits) {
  if (work.availability === 'sold' || !Array.isArray(work.viewAt)) return [];
  return visits.filter(visit => work.viewAt.includes(visit.key));
}

export function destinations(visits) {
  return visits.filter(visit => visit.address).map(({ exclusive, ...location }) => location);
}

export function visitDetails(visits, { esc, link, work = false }) {
  if (!visits.length) return '';
  const sections = visits.map(visit => {
    if (visit.key === 'studio') {
      const contacts = [
        visit.email && link('mailto:' + visit.email, visit.email),
        visit.phone && link('tel:' + visit.phone.replace(/[^+\d]/g, ''), visit.phone),
      ].filter(Boolean);
      const hours = visit.hours || (contacts.length ? '' : 'Confirm hours before visiting.');
      return `<div><h3>Artist’s studio</h3>
        ${visit.address ? `<p>${esc(visit.address)}</p>` : ''}
        ${hours ? `<p>${esc(hours)}</p>` : ''}
        ${contacts.length ? `<p>${hours ? 'For appointments' : 'By appointment'}<br>${contacts.join(' · ')}</p>` : ''}</div>`;
    }
    const name = visit.href ? link(visit.href, visit.name) : esc(visit.name);
    const heading = visit.exclusive ? 'Exclusive gallery representation' : work ? 'Gallery' : 'Gallery representation';
    return `<div><h3>${heading}</h3><p>${name}<br>${esc(visit.address)}</p>
      <p>${esc(visit.hours || 'Check with the gallery for visiting hours.')}</p>
      ${work ? '' : '<p>Ask the gallery what’s on view and whether you can meet the artist.</p>'}</div>`;
  });
  return `<section class="art-visits"><h2>${work ? 'Where to see this work' : 'Plan a visit'}</h2>${sections.join('')}</section>`;
}

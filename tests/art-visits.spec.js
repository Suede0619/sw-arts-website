import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { createCatalog } from '../production/site.mjs';

const gallery = { id: 'arc', city: 'taos', category: 'gallery', name: 'Arc & Light', description: 'Prints', image: { src: 'test.jpg', alt: 'Gallery' },
  visitContact: { address: '10 Test Lane', hours: 'Fridays, noon to 5 p.m.', phone: 'not for this feed' } };
const galleryHref = '/taos/galleries/arc';
const catalog = createCatalog([gallery, { ...gallery, id: 'host', category: 'experience',
  visitContact: { exhibitionsOnly: true, address: 'Check the host museum' } }], {});
const studio = { address: '22 Studio Street', hours: 'Saturdays, 10 a.m. to noon', email: 'visit@example.test' };
const work = (id, ...viewAt) => ({ id, title: id, images: [{ id }], viewAt });
const profile = { city: 'Taos', slug: 'printmaker', name: 'Sample Artist', bio: 'Prints on paper.',
  visit: { studio, gallery: { href: galleryHref, name: 'Stale name', address: 'Stale address', exclusive: true } },
  works: [work('both', 'studio', 'gallery'), work('print', 'gallery'), work('study', 'studio'),
    { ...work('sold', 'gallery'), availability: 'sold' }, { ...work('unconfirmed'), galleryName: gallery.name, seller: 'gallery' }] };
const artistPath = '/taos/artists/printmaker';
const pageFor = (path, artist = profile) => {
  const { html, status } = catalog.render(path, [artist], { mobileVisit: true });
  expect(status).toBe(200);
  return html;
};
const visitData = artist => JSON.parse(pageFor('/routes', artist).match(/id="visit-data">(.+?)<\/script>/)[1]);
const routeTo = path => 'href="/routes?city=taos&amp;stop=' + encodeURIComponent(path) + '"';

test('artist and selected works use the current public gallery and only the approved viewing locations', () => {
  expect(catalog.visitGalleries).toEqual([{ href: galleryHref, name: gallery.name, address: '10 Test Lane', hours: gallery.visitContact.hours }]);
  for (const path of [artistPath, artistPath + '/both']) {
    const html = pageFor(path);
    expect(html).toContain('Exclusive gallery representation');
    expect(html).toContain('href="' + galleryHref + '">Arc &amp; Light</a>');
    for (const field of [studio.address, studio.hours, studio.email, gallery.visitContact.address, gallery.visitContact.hours]) expect(html).toContain(field);
    expect(html).not.toContain('Stale');
    expect(html).toContain(routeTo(path));
  }
  expect(pageFor(artistPath)).toContain('whether you can meet the artist');
  expect(pageFor(artistPath)).toContain('For appointments');
  expect(pageFor(artistPath + '/print')).not.toContain(studio.address);
  expect(pageFor(artistPath + '/study')).not.toContain(gallery.visitContact.address);
  expect(pageFor('/taos/art')).toContain(routeTo(artistPath + '/print'));
  for (const path of ['/taos', '/taos/artists']) expect(pageFor(path)).toContain(routeTo(artistPath));
  const { profiles, works, venues, soldWorks } = visitData(profile);
  expect(profiles[0].destinations.map(item => item.key)).toEqual(['studio', 'gallery']);
  expect(works.find(item => item.title === 'print').destinations).toEqual([{ key: 'gallery', ...catalog.visitGalleries[0] }]);
  expect(works.find(item => item.title === 'study').destinations).toEqual([{ key: 'studio', name: 'Studio of Sample Artist', ...studio }]);
  expect(works.some(item => item.title === 'sold')).toBe(false);
  expect(soldWorks[0].link).toBe(artistPath + '/sold');
  expect(soldWorks[0].destinations ?? []).toEqual([]);
  const hosted = venues.find(item => item.exhibitionsOnly);
  expect(hosted).not.toHaveProperty('address');
  expect(pageFor(hosted.link)).toContain(routeTo(hosted.link));
});

test('appointments without a public address display contact links and cannot become a route stop', () => {
  const artist = { ...profile, studioAddress: 'Private address', visit: { studio: { email: studio.email, phone: '(505) 555-0123' } } };
  for (const path of [artistPath, artistPath + '/study']) {
    const html = pageFor(path, artist);
    expect(html).toContain('By appointment');
    expect(html).toContain('href="mailto:visit@example.test"');
    expect(html).toContain('href="tel:5055550123"');
    expect(html).not.toContain('Private address');
    expect(html).not.toContain('inline-route');
    expect(html).toContain('data-save="' + path + '"');
  }
  const data = visitData(artist);
  expect([...data.profiles, ...data.works].every(item => item.destinations.length === 0)).toBe(true);
  expect(JSON.stringify(data)).not.toContain('Private address');
  expect(JSON.stringify(data)).not.toContain(studio.email);
});

test('unlisted gallery visits require an explicit name and address, stale references fail closed', () => {
  const manual = { name: 'Guest Gallery', address: '9 Test Road' };
  const artist = { ...profile, visit: { gallery: manual } };
  expect(visitData(artist).profiles[0].destinations).toEqual([{ ...manual, key: 'gallery' }]);
  expect(pageFor(artistPath, artist)).not.toContain('Exclusive');
  for (const visit of [undefined, { gallery: { name: manual.name } }, { gallery: { ...manual, href: '/taos/galleries/gone' } }]) {
    const hidden = { ...artist, visit, studioAddress: 'Private', location: 'Private' };
    expect(visitData(hidden).profiles[0]).toMatchObject({ galleries: [], destinations: [] });
    expect(pageFor(artistPath, hidden)).not.toMatch(/Private|Guest Gallery|inline-route|art-visits/);
  }
  expect(pageFor(artistPath + '/unconfirmed')).toContain('<dt>Selling gallery</dt><dd>Arc &amp; Light</dd>');
  for (const id of ['unconfirmed', 'sold']) {
    expect(pageFor(artistPath + '/' + id)).toContain('data-save="' + artistPath + '/' + id + '"');
    expect(pageFor(artistPath + '/' + id)).not.toMatch(/inline-route|art-visits|10 Test Lane|22 Studio Street/);
  }
});

test('spotlight and directory rows lead to the same gallery stop', () => {
  const html = pageFor('/taos/galleries');
  expect(html.split(routeTo(galleryHref))).toHaveLength(3);
  expect(html.split('data-save="' + galleryHref + '"')).toHaveLength(3);
});

test('route and save icons fit side by side on narrow and wide detail pages', async ({ page }) => {
  const css = ['dist/styles.css', 'production/art-categories.css', 'production/layout.css', 'production/home.css', 'production/visit.css']
    .map(file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')).join('\n');
  for (const path of [artistPath, artistPath + '/both', galleryHref]) {
    await page.setContent(pageFor(path));
    await page.addStyleTag({ content: css });
    await expect(page.locator('.plan-link')).toHaveAttribute('title', 'Save');
    const icons = page.locator(`.object-icons:has([data-save="${path}"])`);
    await expect(icons.getByRole('link', { name: 'Add to route' })).toHaveAttribute('title', 'Add to route');
    await expect(icons.locator('.inline-route + .inline-save')).toHaveAttribute('title', 'Save');
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      const [route, save] = await icons.locator('a,button').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect()));
      expect(route.right).toBeLessThan(save.left);
      expect(route.top).toBe(save.top);
      expect(save.right).toBeLessThanOrEqual(width);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
});

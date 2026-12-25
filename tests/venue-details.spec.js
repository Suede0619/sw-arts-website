import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { createCatalog } from '../production/site.mjs';

const places = JSON.parse(readFileSync(new URL('../production/content/places.json', import.meta.url)));
const catalog = createCatalog(places, {});
const routes = { gallery: 'galleries', experience: 'experiences', food: 'food', lodging: 'lodging' };
const directory = place => '/' + place.city + '/' + routes[place.category];
const detail = place => directory(place) + '/' + place.id;

test('venue and directory breadcrumbs keep the city and category links without the brand', async ({ page }) => {
  const directories = [...new Set(places.map(directory))];
  const paths = [...directories, ...places.map(detail)];
  const pages = await page.evaluate(html => html.map(source => {
    const doc = new DOMParser().parseFromString(source, 'text/html');
    const crumbs = doc.querySelector('nav.breadcrumb');
    const copy = doc.querySelector('.place-detail-copy');
    return {
      links: [...crumbs.querySelectorAll('a')].map(a => a.getAttribute('href')),
      branded: Boolean(crumbs.querySelector('svg, .sun-brand')) || crumbs.textContent.includes('ArtSouthwest'),
      titles: [...doc.querySelectorAll('h1')].map(el => el.textContent),
      area: copy?.querySelector('.eyebrow')?.textContent,
      title: copy?.querySelector('.eyebrow + h1')?.textContent,
      intro: copy?.querySelector('h1 + p')?.textContent,
      contact: copy?.querySelector('.visit-contact')?.textContent,
      direct: copy?.querySelector('.visit-contact a')?.getAttribute('href'),
    };
  }), paths.map(path => catalog.render(path).html));
  for (const [i, path] of paths.entries()) {
    const result = pages[i];
    const place = places[i - directories.length];
    expect(result.branded, path).toBe(false);
    expect(result.links, path).toEqual(place ? ['/' + place.city, directory(place)] : [path.slice(0, path.lastIndexOf('/'))]);
    if (!place) continue;
    expect(result.titles, path).toEqual([place.name]);
    expect(result.area, path).toBe(place.locality);
    expect(result.title, path).toBe(place.name);
    const { address, phone, email, locationLabel, phoneLabel } = place.visitContact;
    for (const text of [address, locationLabel, phoneLabel].filter(Boolean)) expect(result.contact, path).toContain(text);
    if (phone || email) expect(result.direct, path).toBe(phone ? 'tel:' + phone : 'mailto:' + email);
    if (place.id === 'house-of-fire') expect(result.intro).toMatch(/^is an independent gallery/);
  }
});

test('venue names sit under red area labels beside the image and above a short red address rule', async ({ page }) => {
  await page.route('**/*', route => route.abort());
  for (const category of Object.keys(routes)) {
    const venues = places.filter(place => place.category === category);
    const longest = venues.sort((a, b) => b.name.length - a.name.length)[0];
    if (!longest) continue;
    await page.setContent(catalog.render(detail(longest)).html);
    for (const path of ['dist/styles.css', 'production/layout.css']) await page.addStyleTag({ path });
    await expect(page.locator('header .wordmark, footer .footer-brand')).toHaveText(['ArtSouthwest', 'ArtSouthwest']);
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: 920 });
      const title = page.locator('.place-detail-copy h1');
      await expect(title).toHaveCSS('font-size', '40px');
      const heading = await title.boundingBox();
      const photo = await page.locator('.place-detail-art').boundingBox();
      if (width === 1440) expect(heading.x).toBeGreaterThanOrEqual(photo.x + photo.width);
      else expect(heading.y).toBeGreaterThanOrEqual(photo.y + photo.height);
      const styles = await page.locator('.visit-contact').evaluate(contact => {
        const rule = getComputedStyle(contact, '::before');
        const label = getComputedStyle(document.querySelector('.place-detail-copy .eyebrow'));
        return { label: label.color, width: rule.width, color: rule.backgroundColor, overflow: document.documentElement.scrollWidth > innerWidth };
      });
      expect(styles).toEqual({ label: 'rgb(138, 68, 50)', width: '48px', color: 'rgb(138, 68, 50)', overflow: false });
    }
  }
});

test('page titles respect the 2.5rem ceiling and directory headings still scale', async ({ page }) => {
  await page.route('**/*', route => route.abort());
  for (const path of ['/santa-fe', '/taos/galleries', '/about']) {
    await page.setContent(catalog.render(path).html);
    for (const sheet of ['dist/styles.css', 'production/layout.css', 'production/about.css']) {
      await page.addStyleTag({ path: sheet });
    }
    const title = page.locator('main h1');
    await page.setViewportSize({ width: 1680, height: 900 });
    await expect(title).toHaveCSS('font-size', '40px');
    if (path === '/taos/galleries') {
      for (const [width, size] of [[1100, '35.75px'], [390, '32px']]) {
        await page.setViewportSize({ width, height: 900 });
        await expect(title).toHaveCSS('font-size', size);
      }
    }
  }
});

import { illustrations } from '../production/art-studies.mjs';
import { mark } from '../production/site.mjs';
import { routeLandmarks } from '../production/photo-credits.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const source = new URL('../production/', import.meta.url);
const output = new URL('../production-release/', import.meta.url);
const publicRoot = new URL('public/', output);
const places = JSON.parse(await readFile(new URL('content/places.json', source), 'utf8'));
const keys = new Set();
const storedPhotos = [];
const photoCredits = [];
for (const listing of places) {
  assert.match(listing.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert.ok(['taos', 'santa-fe'].includes(listing.city));
  assert.ok(['gallery', 'experience', 'food', 'lodging'].includes(listing.category));
  assert.ok(!keys.has(listing.city + '/' + listing.id));
  assert.ok(listing.name && listing.locality && listing.description);
  assert.equal(new URL(listing.source).protocol, 'https:');
  if (listing.publicPhone) assert.match(listing.publicPhone, /^\+1[0-9]{10}$/);
  const contact = listing.visitContact;
  assert.ok(contact, 'Missing visitor contact for ' + listing.id);
  assert.ok(typeof contact.address === 'string' && contact.address.trim(), 'Missing address for ' + listing.id);
  if (contact.exhibitionsOnly === true) {
    assert.equal(listing.category, 'experience');
    assert.ok(listing.sourceLabel, 'Provide an exhibition link label for ' + listing.id);
  } else if (contact.phone) assert.match(contact.phone, /^\+1[0-9]{10}$/);
  else assert.match(contact.email, /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i);
  assert.equal(new URL(contact.source).protocol, 'https:');
  if (contact.phoneSource) assert.equal(new URL(contact.phoneSource).protocol, 'https:');
  assert.ok(Array.isArray(listing.detail) && listing.detail.length === 2, 'Expected two detail paragraphs for ' + listing.id);
  assert.ok(listing.detail.every(paragraph => typeof paragraph === 'string' && paragraph.trim()), 'Empty detail paragraph for ' + listing.id);
  assert.ok(listing.image, 'Missing venue image for ' + listing.id);
  assert.match(listing.image.src, /^assets\/[a-z0-9][a-z0-9.-]*\.(?:avif|jpg|png|webp)$/);
  assert.ok(listing.image.alt);
  assert.ok(listing.image.position === undefined || ['lower','bottom'].includes(listing.image.position));
  const credit = listing.image.credit;
  assert.ok(credit?.source, 'Missing image source for ' + listing.id);
  assert.ok(['source','photographer','artwork','rights_holder','courtesy'].includes(credit.status));
  if (credit.status === 'photographer') assert.ok(credit.photographer?.trim());
  for (const href of [credit.source, credit.licenseUrl, credit.originalUrl].filter(Boolean)) {
    const url = new URL(href);
    assert.ok(url.protocol === 'https:' && !url.username && !url.password, 'Invalid credit URL for ' + listing.id);
  }
  if (credit.license || credit.licenseUrl) {
    assert.ok(credit.author && credit.license && credit.licenseUrl, 'Incomplete image license for ' + listing.id);
  }
  const byline = credit.author ? (credit.title ? credit.title + ' by ' : 'Photo by ') + credit.author : '';
  const text = byline + (credit.notice || '') || 'Image from ' + new URL(credit.source).hostname.replace(/^www\./, '');
  photoCredits.push({ image:'/'+listing.image.src, kind:'venue', ...credit, credit:text });
  if (listing.image.storage === 'neon') {
    assert.match(listing.image.src, /^assets\/[a-z0-9-]+-[a-f0-9]{12}\.webp$/);
    storedPhotos.push(listing.image.src);
  } else {
    assert.ok((await stat(new URL(listing.image.src, source))).isFile());
  }
  keys.add(listing.city + '/' + listing.id);
}

await rm(output, { force: true, recursive: true });
await mkdir(new URL('assets/', publicRoot), { recursive: true });
const designStyles = await readFile(new URL('../dist/styles.css', import.meta.url), 'utf8');
// Raise the approved prototype's small text in the public catalog build.
const readableStyles = designStyles.replace(/(\bfont(?:-size)?:\s*)(\d+(?:\.\d+)?)px\b/g,
  (rule, declaration, size) => Number(size) < 14 ? declaration + '14px' : rule);
const css = readableStyles + '\n' +
  await readFile(new URL('art-categories.css', source), 'utf8') + '\n' +
  await readFile(new URL('layout.css', source), 'utf8') + '\n' + await readFile(new URL('events.css', source), 'utf8') + '\n' + await readFile(new URL('about.css', source), 'utf8') + '\n' +
  await readFile(new URL('home.css', source), 'utf8') + '\n' + await readFile(new URL('photo-credits.css', source), 'utf8') + '\n' + (await Promise.all(['visit.css','discovery.css','patron-routes.css','spark.css']
    .map(file => readFile(new URL(file, source), 'utf8')))).join('\n');

async function versionedAsset(body, extension) {
  const hash = createHash('sha256').update(body).digest('hex').slice(0, 12);
  const path = 'assets/catalog-' + hash + '.' + extension;
  await writeFile(new URL(path, publicRoot), body);
  return '/' + path;
}

// Fingerprint dependencies before their importers so no release mixes module versions.
const modules = new Map();
async function browserAsset(file) {
  if (modules.has(file)) return modules.get(file);
  let code = await readFile(new URL(file, source), 'utf8');
  for (const [,child] of code.matchAll(/(?:from |import\()['"]\.\/([\w-]+\.mjs)['"]/g)) {
    const path = await browserAsset(child);
    code = code.replaceAll('./'+child, './'+path.split('/').at(-1));
  }
  const path = await versionedAsset(code, 'mjs');
  modules.set(file,path);
  return path;
}
const visitScript = await browserAsset('visit.mjs');
const script = await browserAsset('interactions.mjs');
const purposeScript = await browserAsset('purpose.mjs');
const assets = { visitScript, purposeScript, icon: await versionedAsset(mark, 'svg'), css: await versionedAsset(css, 'css'), script };
const prototypeImages = ['gallery-hero.webp','landscape-study-card.webp',
  'abstract-study-card.webp','ceramic-study-card.webp','sage-study-card.webp'];
const generated = [...prototypeImages, 'home-acequia-475ae5b5842c.webp','home-clay-aa4f46263af1.webp',
  'home-courtyard-19f7c96f9ea1.webp','home-mesa-87fccefa78c8.webp','home-studio-f001cc81365d.webp',
  ...Array.from(illustrations.values(), item => item.file).filter(file => !prototypeImages.includes(file))];
for (const file of generated) {
  photoCredits.push({ image:'/assets/'+file,kind:'illustration',status:'generated',credit:'ArtSouthwest · AI-generated illustration' });
}
for (const {src,author,title,source,license,licenseUrl} of Object.values(routeLandmarks)) {
  photoCredits.push({ image:'/'+src, kind:'landmark', status:'photographer', photographer:author, source, license, licenseUrl,
    credit:title+' by '+author+'. Resized and converted to WebP under the original license.' });
}
for (const file of prototypeImages) {
  await cp(new URL('../dist/assets/' + file, import.meta.url), new URL('assets/' + file, publicRoot));
}
for (const file of await readdir(new URL('assets/',source))) {
  if (!file.startsWith('event-') && !file.startsWith('route-') && !file.startsWith('home-')) continue;
  const asset = new URL('assets/'+file,source);
  const hash = createHash('sha256').update(await readFile(asset)).digest('hex').slice(0,12);
  assert.ok(file.endsWith('-'+hash+'.webp'), 'Incorrect photo fingerprint');
  await cp(asset,new URL('assets/'+file,publicRoot));
}
for (const {image} of places) if (image && image.storage !== 'neon') {
  await cp(new URL(image.src, source), new URL(image.src, publicRoot));
}
await writeFile(new URL('venue-photos.json', output), JSON.stringify(storedPhotos));
// Event images are credited by the service's organizer manifest. Keep this inventory outside public/.
const assetsOnDisk = (await readdir(new URL('assets/',publicRoot))).filter(file => /\.(webp|jpe?g|png|avif)$/i.test(file));
const inventory = [...storedPhotos,...assetsOnDisk.map(file=>'assets/'+file)].map(path=>'/'+path);
const events = inventory.filter(path=>path.startsWith('/assets/event-'));
assert.deepEqual([...photoCredits.map(row=>row.image),...events].sort(),inventory.sort(), 'Every catalog image needs one credit');
await writeFile(new URL('photo-credits.json',output),JSON.stringify({photoCredits,events}));
await cp(new URL('art-categories.mjs', source), new URL('art-categories.mjs', output));
for (const file of ['site.mjs','art-visits.mjs','listing-icons.mjs','art-studies.mjs','directory-rotation.mjs','home-rotation.mjs','time-labels.mjs','about.mjs','photo-credits.mjs','editorial.mjs','visit-page.mjs','visit-routing.mjs','visit-events.mjs']) await cp(new URL(file, source), new URL(file, output));
await writeFile(new URL('catalog-renderer.mjs', output),
  'import { createCatalog } from "./site.mjs";\n' +
  'export const catalog = createCatalog(' + JSON.stringify(places) + ', ' + JSON.stringify(assets) + ');\n');
const { catalog } = await import(new URL('catalog-renderer.mjs', output));
const { html } = catalog.render('/');
await writeFile(new URL('index.html', publicRoot), html);
if (process.argv.includes('--mobile-demo')) {
  const demo = new URL('mobile-demo/', output);
  await mkdir(demo, { recursive: true });
  await cp(new URL('assets/', publicRoot), new URL('assets/',demo), { recursive: true });
  const {html: demoPage}=catalog.render('/discover',[],{mobileVisit:true,mobileDemo:true,standaloneVisit:true});
  await writeFile(new URL('index.html', demo),demoPage
    .replaceAll('src="/assets/', 'src="./assets/')
    .replaceAll('href="/assets/', 'href="./assets/')
    .replaceAll('href="/', 'href="https://artsouthwest.com/'));
  console.log('Built the standalone mobile demo at ' + fileURLToPath(demo));
}
console.log('Built the server-rendered ArtSouthwest catalog with ' + keys.size + ' listings at ' + fileURLToPath(output));

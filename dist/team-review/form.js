const guides = [
  'TEAM-SITE-REVIEW', '01-route-planner', '02-art-scout', '03-swipe-explorer',
  '04-spark-explorer', '05-organizer', '06-buyer', '07-artist', '08-review-lead',
  '09-spark-design',
];
const stem = new URLSearchParams(location.search).get('guide');
const paper = document.querySelector('#paper');
const status = document.querySelector('#status');
const selector = document.querySelector('#page');
const prev = document.querySelector('#prev');
const next = document.querySelector('#next');
const save = document.querySelector('#save');
let pdf, lib, currentPage, dirty = false;

const linkService = {
  addLinkAttributes(anchor, url) {
    const target = new URL(url);
    if (target.protocol !== 'https:') return;
    anchor.href = target.hostname === 'raw.githubusercontent.com' &&
      target.pathname.endsWith('/TEAM-SITE-REVIEW.pdf')
      ? './form.html?guide=TEAM-SITE-REVIEW' : url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
  },
  getDestinationHash() { return '#paper'; },
  async goToDestination(destination) {
    const [ref] = destination;
    await showPage(1 + (Number.isInteger(ref) ? ref : await pdf.getPageIndex(ref)));
  },
};

async function showPage(number) {
  if (number === currentPage || number < 1 || number > pdf.numPages) return;
  selector.disabled = prev.disabled = next.disabled = true;
  try {
    const page = await pdf.getPage(number);
    const viewport = page.getViewport({ scale: 1 });
    const [annotations, text] = await Promise.all([page.getAnnotations(), page.getTextContent()]);
    const canvas = document.createElement('canvas');
    const resolution = page.getViewport({ scale: 2.5 });
    canvas.width = Math.ceil(resolution.width);
    canvas.height = Math.ceil(resolution.height);
    canvas.setAttribute('aria-label', text.items.map(item => item.str).join(' '));
    await page.render({
      canvas, viewport: resolution, annotationMode: lib.AnnotationMode.ENABLE_FORMS,
    }).promise;

    const div = document.createElement('div');
    div.className = 'annotationLayer';
    const layer = new lib.AnnotationLayer({
      div, page, viewport: viewport.clone({ dontFlip: true }), linkService,
      annotationStorage: pdf.annotationStorage,
    });
    await layer.render({ annotations, renderForms: true, enableScripting: false });
    for (const item of annotations) {
      const control = div.querySelector('[data-element-id="' + CSS.escape(item.id) + '"]');
      if (!control) continue;
      if (item.fieldName) {
        control.setAttribute('aria-label', [item.alternativeText || item.fieldName, item.buttonValue].filter(Boolean).join(' '));
      } else if (item.rect) {
        const [left, bottom, right, top] = item.rect;
        const label = text.items.filter(({ transform }) => {
          if (!transform) return false;
          const [, , , , x, y] = transform;
          return x >= left - 1 && x < right && y >= bottom && y <= top;
        }).map(t => t.str).join(' ').trim();
        control.setAttribute('aria-label', label || control.href);
      }
    }
    paper.style.maxWidth = viewport.width * 1.4 + 'px';
    paper.replaceChildren(canvas, div);
    currentPage = number;
    window.scrollTo(0, 0);
  } catch (error) {
    console.error(error);
    status.textContent = 'This page could not open. Download your answers before trying again.';
  } finally {
    selector.disabled = !currentPage;
    selector.value = currentPage;
    prev.disabled = !currentPage || currentPage === 1;
    next.disabled = !currentPage || currentPage === pdf.numPages;
  }
}

async function download() {
  save.disabled = true;
  try {
    const data = await pdf.saveDocument();
    const url = URL.createObjectURL(new Blob([data], { type:'application/pdf' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = stem + '-review.pdf';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    dirty = false;
    status.textContent = 'Check the downloaded PDF for your answers before closing this tab.';
  } catch (error) {
    console.error(error);
    status.textContent = 'Could not download your answers. Keep this tab open and try again.';
  } finally {
    save.disabled = false;
  }
}

async function start() {
  const guide = document.querySelector('#guide');
  guide.href = './' + stem + '.html';
  guide.textContent = stem === guides[0] ? 'Full guide' : 'Guide ' + stem.slice(0, 2);
  const blank = document.querySelector('#blank');
  blank.href = './forms/' + stem + '.pdf';
  blank.hidden = false;
  lib = await import('./vendor/pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href;
  pdf = await lib.getDocument({
    url: blank.href,
    standardFontDataUrl: new URL('./vendor/standard_fonts/', import.meta.url).href,
    disableWorkerRendering: true,
  }).promise;
  document.title = guide.textContent + ' · ArtSouthwest review form';
  selector.replaceChildren();
  for (let n = 1; n <= pdf.numPages; n++) selector.add(new Option(n + ' of ' + pdf.numPages, n));
  prev.onclick = () => showPage(currentPage - 1);
  next.onclick = () => showPage(currentPage + 1);
  selector.onchange = () => showPage(Number(selector.value));
  save.onclick = download;
  paper.addEventListener('input', () => {
    dirty = true;
    status.textContent = 'Download your answers before leaving this tab.';
  });
  window.addEventListener('beforeunload', event => {
    if (!dirty) return;
    event.preventDefault();
    event.returnValue = true;
  });
  const { width } = (await pdf.getPage(1)).getViewport({ scale: 1 });
  new ResizeObserver(() => paper.style.setProperty('--total-scale-factor', paper.clientWidth / width)).observe(paper);
  status.textContent = 'Links open in a new tab or window. Download your PDF before closing this form.';
  await showPage(1);
  save.disabled = !currentPage;
}

if (guides.includes(stem)) {
  start().catch(error => {
    console.error(error);
    status.textContent = 'The browser form could not open. Download the blank PDF or open your guide.';
  });
} else {
  status.textContent = 'Choose a form from the review guides.';
}

import { planningPhotos, purposeMessages, purposeSlot } from './home-rotation.mjs';
import { categoryCards } from './art-studies.mjs';

const grid = document.querySelector('.home-collection .studies');
const order = grid?.dataset.order.split(' ');

function syncCategories(now) {
  if (!grid) return;
  const cards = categoryCards(grid.dataset.city, order, now);
  grid.querySelectorAll('.art-card').forEach((link, index) => {
    const { href, title, file, alt } = cards[index];
    if (link.getAttribute('href') === href) return;
    link.href = href;
    link.querySelector('h3').textContent = title;
    const img = link.querySelector('img');
    img.alt = alt;
    img.src = '/assets/' + file;
  });
}

const planning = document.querySelector('.home-planning[data-photo-pools]');
const pools = planning && JSON.parse(planning.dataset.photoPools);

function syncPlanning(now) {
  if (!planning) return;
  const photos = planningPhotos(pools, now);
  planning.querySelectorAll('.trip-photo img').forEach((img, index) => {
    const photo = photos[index];
    if (!photo || img.getAttribute('src') === photo.src) return;
    img.alt = photo.alt;
    img.src = photo.src;
  });
}

const block = document.querySelector('.mission-block');
if (block || planning || grid) {
  const heading = block?.querySelector('h2');
  const paragraph = block?.querySelector('.mission-copy p');
  const hour = 3_600_000;
  let timer;

  function sync() {
    clearTimeout(timer);
    if (document.hidden) return;
    const now = Date.now();
    syncCategories(now);
    syncPlanning(now);
    if (block) {
      const message = purposeMessages[purposeSlot(now)];
      if (heading.textContent !== message.heading || paragraph.textContent !== message.text) {
        heading.textContent = message.heading;
        paragraph.textContent = message.text;
      }
    }
    // Recheck at the top of the hour so a skipped or repeated hour never shifts the schedule.
    timer = setTimeout(sync, hour - now % hour);
  }

  document.addEventListener('visibilitychange', sync);
  window.addEventListener('pageshow', sync);
  sync();
}

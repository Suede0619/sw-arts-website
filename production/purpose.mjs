import { purposeMessages, purposeSlot } from './home-rotation.mjs';

const block = document.querySelector('.mission-block');
if (block) {
  const heading = block.querySelector('h2');
  const paragraph = block.querySelector('.mission-copy p');
  const hour = 3_600_000;
  let timer;

  function sync() {
    clearTimeout(timer);
    if (document.hidden) return;
    const now = Date.now();
    const message = purposeMessages[purposeSlot(now)];
    if (heading.textContent !== message.heading || paragraph.textContent !== message.text) {
      heading.textContent = message.heading;
      paragraph.textContent = message.text;
    }
    // Recheck at the top of the hour so a skipped or repeated hour never shifts the schedule.
    timer = setTimeout(sync, hour - now % hour);
  }

  document.addEventListener('visibilitychange', sync);
  window.addEventListener('pageshow', sync);
  sync();
}

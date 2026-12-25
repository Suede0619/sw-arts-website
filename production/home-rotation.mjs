const local = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Denver', year: 'numeric', month: 'numeric', day: 'numeric',
  hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
});

export function mountainTime(now) {
  return Object.fromEntries(local.formatToParts(now).map(({ type, value }) => [type, Number(value)]));
}

// December 25, 2026 at 4 a.m. Mountain Time starts the first two-day turn.
// Count local dates so the change stays at 4 a.m. across daylight saving time.
export function planningPhotos({ art, galleries, experiences }, now) {
  const { year, month, day, hour } = mountainTime(now);
  const date = Date.UTC(year, month - 1, day - Number(hour < 4));
  const turn = Math.floor((date - Date.UTC(2026, 11, 25)) / (2 * 86_400_000));
  const groups = [];
  const photos = [];
  const at = (items, index) => items[(index % items.length + items.length) % items.length];
  function add(photo) {
    if (!photos.some(item => item.src === photo.src)) photos.push(photo);
  }
  // Reserve one-off photos first so the other pools fill the remaining slots evenly.
  for (const pool of [art, galleries, experiences]) {
    if (pool?.length === 1) add(pool[0]);
    else if (pool?.length) groups.push(pool);
  }

  // Walk the city's shuffled pools in turn. With two pools, alternate which
  // supplies the third image. Skip shared photos and try at most three per pool.
  const slots = Math.min(3 - photos.length, groups.length === 1 ? groups[0].length : 3);
  for (let i = 0; i < groups.length * 3 && photos.length < 3; i++) {
    const draw = turn * slots + i;
    const pool = at(groups, draw);
    add(at(pool, Math.floor(draw / groups.length)));
  }
  // A single larger pool already advances all three positions with every draw.
  if (groups.length === 1 && slots === 3 && groups[0].length > 3) return photos;
  // Move photos between cards too, including when the catalog has only three.
  return photos.map((_, i) => at(photos, turn + i));
}

// Six four-hour turns starting at 1 a.m. Mountain Time. Midnight belongs to the 9 p.m. turn.
export function purposeSlot(now) {
  const { hour } = mountainTime(now);
  return Math.floor(((hour + 23) % 24) / 4);
}

export const purposeMessages = [
  {
    heading: 'What one sale can do',
    text: 'The bowl you bring home might pay for the clay a potter needs for the next batch. We help artists find buyers so they can keep making a living in the places they call home.',
  },
  {
    heading: 'Time at the easel',
    text: 'A painter might return to the same hillside for weeks to catch a few minutes of morning light. When you buy the painting, you help pay for all those mornings.',
  },
  {
    heading: 'Who chose that red?',
    text: 'A single red thread runs through a field of indigo. You want to know more about the weaver. We put the artist’s name beside each work so you can follow that thread to the rest of the collection.',
  },
  {
    heading: 'See it in person',
    text: 'Walk around a bronze sculpture and a sliver of daylight between two figures can open into a wide arch. We help you find galleries and exhibitions where you can see what a photograph leaves out.',
  },
  {
    heading: 'Beyond opening night',
    text: 'A show may last a month. The studio rent comes due all year. We keep artists’ work in view between exhibitions so collectors can find them long after the gallery walls change.',
  },
  {
    heading: 'The one you remember',
    text: 'A print catches your eye on the last afternoon of a trip. Save it here and you can find the artist again, even if all you remember months later is a flock of cranes above a river.',
  },
];

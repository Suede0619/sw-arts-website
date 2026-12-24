const local = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Denver', year: 'numeric', month: 'numeric', day: 'numeric',
  hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
});

export function mountainTime(now) {
  return Object.fromEntries(local.formatToParts(now).map(({ type, value }) => [type, Number(value)]));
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

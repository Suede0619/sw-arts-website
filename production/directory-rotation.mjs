import { createHash } from 'node:crypto';

const local = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Denver', year: 'numeric', month: 'numeric', day: 'numeric',
  hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
});

// One slot per daily surface. The four gallery spotlight turns run independently.
const dailyKeys = ['taos', 'santa-fe'].flatMap(city =>
  ['gallery', 'hero', 'experience', 'artists', 'food', 'guide', 'lodging'].map(section => city + '/' + section));
export const dailyMinutes = new Map(dailyKeys.map((key, i) => [key, Math.round(1440 * i / dailyKeys.length)]));

function mountainTime(now) {
  return Object.fromEntries(local.formatToParts(now).map(({ type, value }) => [type, Number(value)]));
}

// Six four-hour turns starting at 1 a.m. Mountain Time. Midnight belongs to the 9 p.m. turn.
export function purposeSlot(now) {
  return Math.floor(mod(mountainTime(now).hour - 1, 24) / 4);
}

function clock(now, key) {
  const date = mountainTime(now);
  const day = (Date.UTC(date.year, date.month - 1, date.day) - Date.UTC(2026, 11, 18)) / 86_400_000;
  // The second 1 a.m. after fall-back has already passed the first 1:59.
  const repeated = date.hour === 1 && local.formatToParts(+now - 3600000).some(p => p.type === 'hour' && +p.value === 1);
  const minute = repeated ? 119 : date.hour * 60 + date.minute;
  return { day: day - Number(minute < dailyMinutes.get(key)), slot: day * 4 + Math.floor(date.hour / 6) };
}

export function dailySelection(city, section, items, count, now) {
  if (!items.length) return [];
  const key = city + '/' + section;
  const { day } = clock(now, key);
  const byId = new Map(items.map(item => [item.id ?? item.slug, item]));
  const ids = shuffle([...byId.keys()], key);
  return Array.from({ length: Math.min(count, ids.length) }, (_, i) => byId.get(ids[mod(day + i, ids.length)]));
}

// The same schedule must be reproducible across processes, reloads and releases.
function shuffle(values, seed) {
  return values.map(value => ({
    value, key: createHash('sha256').update(seed + ':' + value).digest('hex'),
  })).sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0).map(item => item.value);
}

const mod = (x, n) => ((x % n) + n) % n;

// Each pass contains every gallery. Odd counts naturally shift through all four
// dayparts. Multiples of four need a one-place shift per pass. For 4k+2,
// swap adjacent pairs halfway through to cover the two missing dayparts.
function galleryPasses(ids, seed) {
  const n = ids.length;
  return Array.from({ length: 4 }, (_, pass) => {
    const order = ids.map((_, i) => {
      if (n % 4 === 0) return ids[(i + pass) % n];
      if (n % 2 === 0 && pass >= 2) return ids[i ^ 1];
      return ids[i];
    });
    // Vary the order within each daypart, keeping the pass boundaries distinct.
    for (let offset = 1; offset <= 4; offset++) {
      const positions = [];
      for (let i = offset; i < n - 1; i += 4) positions.push(i);
      const members = shuffle(positions.map(i => order[i]), seed + '/' + pass + '/' + offset);
      positions.forEach((i, j) => { order[i] = members[j]; });
    }
    return order;
  });
}

function queue(ids, seed, hero, start = 0, pending = [], served = []) {
  const full = shuffle(ids, seed);
  const last = pending.at(-1) ?? served.findLast(id => ids.includes(id));
  if (full.length > 1 && full[0] === last) {
    [full[0], full[1]] = [full[1], full[0]];
  }
  const passes = hero ? galleryPasses(full, seed) : [full];
  return { start, pending, served, passes };
}

function turn(schedule, tick) {
  const { start, pending, served, passes } = schedule;
  const elapsed = tick - start;
  if (elapsed >= 0 && elapsed < pending.length) return { order: pending, index: elapsed, served };
  const n = passes[0].length;
  const offset = elapsed - pending.length;
  const round = Math.floor(offset / n);
  return { order: passes[mod(round, passes.length)], index: mod(offset, n), served: [], round };
}

function changeQueue(previous, tick, ids, seed, hero) {
  const { order, index, served } = turn(previous, tick);
  const active = new Set(ids);
  const remaining = order.slice(index).filter(id => active.has(id));
  const taken = [...served, ...order.slice(0, index)];
  if (!active.has(order[index])) taken.push(order[index]);
  const known = new Set([...order, ...taken]);
  const added = shuffle(ids.filter(id => !known.has(id)), seed + '/new');
  return queue(ids, seed, hero, tick, [...remaining, ...added], taken);
}

// Randomized columns of a cyclic Latin square. Each ID visits every rank once
// per full pass. Only the column order changes at the next pass boundary.
function directoryRows(plan, day) {
  const { order, index, round } = turn(plan.daily, day);
  if (round === undefined) {
    // During a roster change retain today's relative order and the outstanding leads.
    const shift = plan.transition.indexOf(order[index]);
    return plan.transition.slice(shift).concat(plan.transition.slice(0, shift));
  }
  if (plan.cachedRound !== round) {
    const ranks = order.slice(1).map((_, i) => i + 1);
    plan.offsets = [0, ...shuffle(ranks, plan.seed + '/ranks/' + round)];
    plan.cachedRound = round;
  }
  return plan.offsets.map(rank => order[(index + rank) % order.length]);
}

function makePlan(key, ids, history) {
  const gallery = key.endsWith('/gallery');
  let plan;
  for (const [i, event] of history.entries()) {
    const roster = event.ids;
    if (!roster.length) { plan = undefined; continue; }
    const { day, slot } = clock(event.at, key);
    const seed = key + '/' + i;
    if (!plan) {
      plan = {
        seed, daily: queue(roster, seed + '/daily', false, i ? day : 0),
        hero: gallery && queue(roster, seed + '/hero', true, i ? slot : 0),
      };
      continue;
    }
    const daily = changeQueue(plan.daily, day, roster, seed + '/daily', false);
    const hero = gallery && changeQueue(plan.hero, slot, roster, seed + '/hero', true);
    const active = new Set(roster);
    const transition = directoryRows(plan, day).filter(id => active.has(id));
    const retained = new Set(transition);
    // Insert newcomers without displacing today's lead or reordering survivors.
    const added = shuffle(roster.filter(id => !retained.has(id)), seed + '/added');
    const slots = shuffle(roster.slice(1).map((_, j) => j + 1), seed + '/inserts');
    // If the whole roster changed there is no incumbent to preserve.
    if (!transition.length) slots.push(0);
    slots.slice(0, added.length).sort((a, b) => a - b).forEach((position, j) => {
      transition.splice(position, 0, added[j]);
    });
    plan = { seed, daily, hero, transition };
  }
  if (history.at(-1)?.ids.join() !== ids.join()) throw new Error('Directory history does not match ' + key);
  return plan;
}

export function createDirectories(places, cities, categories) {
  const rosters = {};
  const byKey = new Map();
  for (const city of cities) for (const category of categories) {
    const key = city + '/' + category;
    const entries = new Map(places.filter(p => p.city === city && p.category === category).map(p => [p.id, p]));
    rosters[key] = [...entries.keys()].sort();
    byKey.set(key, entries);
  }
  const plans = new Map();
  function restore(history) {
    for (const [key, ids] of Object.entries(rosters)) {
      plans.set(key, makePlan(key, ids, history[key] ?? [{ ids, at: 0 }]));
    }
  }
  restore({});
  return {
    rosters, restore,
    forTime(city, category, now) {
      const key = city + '/' + category;
      const plan = plans.get(key);
      if (!plan) return { rows: [] };
      const { day, slot } = clock(now, key);
      const lookup = byKey.get(key);
      const rows = directoryRows(plan, day).map(id => lookup.get(id));
      if (!plan.hero) return { rows };
      const { order, index } = turn(plan.hero, slot);
      return { rows, featured: lookup.get(order[index]) };
    },
  };
}

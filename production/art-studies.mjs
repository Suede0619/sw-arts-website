import { mountainTime } from './home-rotation.mjs';

const studies = [
  ['landscape', 'Landscape', 'landscape-study-card', 'Golden grasses and red hills below a blue mountain ridge'],
  ['abstraction', 'Abstraction', 'abstract-study-card', 'Fields of terracotta, cream and ultramarine'],
  ['ceramics', 'Ceramics', 'ceramic-study-card', 'A rounded dark vessel with a narrow opening'],
  ['portraits', 'Portraits', 'home-portrait-5daae1bb5288', 'A chestnut horse in profile against blocks of teal and ochre'],
  ['sculpture', 'Sculpture', 'home-sculpture-63ad58ab2cad', 'Three rough terracotta columns rise into an open knot'],
  ['still-life', 'Still Life', 'home-still-life-4559b3407aa3', 'Three green pears in a blue bowl on a red cloth'],
  ['photography', 'Photography', 'home-photography-9a8c997c2772', 'A windswept cottonwood in snow in a black and white photograph'],
  ['textiles', 'Textiles', 'home-textiles-47a5c9e45558', 'Orange, ochre and charcoal bands woven into cream wool'],
  ['jewelry', 'Jewelry', 'home-jewelry-7a6d6d1ce5a7', 'A blue porcelain pendant set in a silver crescent'],
];

export const artCategories = new Map(studies.map(([slug, title]) => [slug, title]));
export const illustrations = new Map(studies.map(([slug, title, file, alt]) =>
  [slug, { title, file: file + '.webp', alt }]));

export function categoryCards(city, order, now) {
  const { year, month, day, hour } = mountainTime(now);
  // Count local calendar days from 3 p.m. so changes to the UTC offset cannot shift a turn.
  const turn = Date.UTC(year, month - 1, day - Number(hour < 15)) / 86_400_000;
  // Four steps around a shuffled set of nine put each category in every spot once per cycle.
  const count = 4;
  return Array.from({ length: count }, (_, i) => {
    const slug = order[(turn * count + i) % order.length];
    return { ...illustrations.get(slug), href: '/' + city + '/art/' + slug };
  });
}

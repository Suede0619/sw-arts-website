export const artCategories = new Map([
  ['landscape', 'Landscape'],
  ['abstraction', 'Abstraction'],
  ['ceramics', 'Ceramics'],
  ['portraits', 'Portraits'],
  ['sculpture', 'Sculpture'],
  ['still-life', 'Still Life'],
  ['photography', 'Photography'],
  ['textiles', 'Textiles'],
  ['jewelry', 'Jewelry'],
]);

const normalize = value => typeof value === 'string' ? value.normalize('NFC').trim().toLowerCase().replace(/\s+/gu, ' ') : '';
const alphabetic = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

// Older published works have no assignments. Keep them in the full catalog.
export function artworkTerms(work) {
  const categories = Array.isArray(work.categories) ? work.categories.filter(slug => artCategories.has(slug)) : [];
  const tags = Array.isArray(work.tags) ? work.tags.map(normalize).filter(Boolean) : [];
  return { categories: [...new Set(categories)], tags: [...new Set(tags)] };
}

export function categoryLinks(city, selected, categories = artCategories.keys()) {
  const links = Array.from(categories, slug => {
    const style = slug === selected ? 'class="button" aria-current="page"' : 'class="button secondary"';
    return `<a ${style} href="/${city}/art/${slug}">${artCategories.get(slug)}</a>`;
  });
  return links.length ? `<nav class="art-categories" aria-label="Art categories">${links.join('')}</nav>` : '';
}

export function categoryResults(city, slug, works, query, { artCard, empty, esc }) {
  const path = `/${city}/art/${slug}`;
  const assigned = works.filter(work => work.categories.includes(slug));
  const tags = [...new Set(assigned.flatMap(work => work.tags))].sort(alphabetic.compare);
  const tag = normalize(query.get('tag'));
  const results = assigned.filter(work => !tag || work.tags.includes(tag))
    .sort((a, b) => alphabetic.compare(a.title, b.title) || alphabetic.compare(a.artist.name, b.artist.name));
  const choices = tags.map(name =>
    `<option value="${esc(name)}"${tag === name ? ' selected' : ''}>${esc(name)}</option>`).join('');
  const dropdown = `<form class="filter-bar art-tags" action="${path}" method="get" autocomplete="off">
    <label for="art-tag">Filter by tag</label>
    <select id="art-tag" name="tag"${tags.length ? '' : ' disabled'}>
      ${tag && !tags.includes(tag) ? '<option selected disabled>Tag unavailable</option>' : ''}
      <option value="">All tags</option>${choices}
    </select>
    ${tags.length ? '<noscript><button class="button" type="submit">Apply</button></noscript>' : ''}
    <span class="muted">${results.length} ${results.length === 1 ? 'work' : 'works'}</span>
  </form>`;
  if (!assigned.length) return dropdown + empty('No works in this category yet',
    'Explore the full collection or choose another category.', '/' + city + '/art', 'Browse all works');
  if (!results.length) return dropdown + empty('No works match this tag',
    'Choose another tag or clear the filter.', path, 'Clear filter');
  return dropdown + `<div class="art-grid">${results.map(artCard).join('')}</div>`;
}

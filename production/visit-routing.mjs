export function visitCity(value) {
  return value === 'santa-fe' ? value : 'taos';
}

export function visitHref(tab, city, standalone = false) {
  if (standalone) return '#'+tab;
  const path = tab === 'plan' ? '/plan' : tab === 'collection' ? '/saved' : '/discover';
  const query = new URLSearchParams();
  if (city === 'santa-fe') query.set('city',city);
  if (['art','lineup'].includes(tab)) query.set('tab',tab);
  const suffix=query.toString();
  return suffix ? path+'?'+suffix : path;
}

export function visitTab(path, query, hash = '') {
  if (['#now','#art','#collection','#plan','#lineup'].includes(hash)) return hash.slice(1);
  if (['#overview','#saved','#itineraries','#account'].includes(hash) || path === '/saved') return 'collection';
  if (path === '/discover') return ['lineup','art'].includes(query.get('tab')) ? query.get('tab') : 'now';
  return 'plan';
}
export const visitMarkets={
  taos:{name:'Taos',bounds:[36.30,36.53,-105.79,-105.44],
    landmarks:[['plaza','Taos Plaza'],['ledoux','Ledoux Street'],['fechin','Fechin House']],
    origin:[36.4070,-105.5734]},
  'santa-fe':{name:'Santa Fe',bounds:[35.58,35.75,-106.05,-105.85],
    landmarks:[['sf-plaza','Santa Fe Plaza'],['sf-okeeffe','Georgia O’Keeffe Museum'],['sf-site','SITE SANTA FE']],
    origin:[35.6874,-105.9385]},
};

export function visitTitle(tab, city) {
  const label = visitMarkets[city].name;
  return {
    now: 'Discover ' + label, art: 'Art & Artists in ' + label,
    plan: 'Your ' + label + ' Itinerary', lineup:'The '+label+' Lineup', collection: 'My ArtSouthwest',
  }[tab];
}

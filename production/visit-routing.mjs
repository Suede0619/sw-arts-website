export const visitCategories = [
  ['art','Art & Artists'],['galleries','Galleries'],['experiences','Experiences'],
  ['events','What’s On'],['food','Dining'],['lodging','Lodging'],
];

export const profileInterests={art:['Artwork'],galleries:['Gallery'],experiences:['Experience'],
  events:['Event','Exhibition'],food:['Dining'],lodging:['Lodging']};

export function categoryOf(item) {
  if (item.type==='event') return 'events';
  if (item.type==='artist' || item.type==='work') return 'art';
  return ({Gallery:'galleries',Experience:'experiences',Dining:'food',Lodging:'lodging'})[item.kind]
    || item.id?.split('/')[2];
}

export function visitCity(value) {
  return value === 'santa-fe' ? value : 'taos';
}

export function visitHref(tab, city, standalone = false) {
  if (standalone) return '#'+tab;
  const path = tab === 'plan' ? '/routes' : tab === 'collection' ? '/saved' : '/discover';
  const query = new URLSearchParams();
  if (city === 'santa-fe') query.set('city',city);
  if (['art','lineup'].includes(tab)) query.set('tab',tab);
  const suffix=query.toString();
  return suffix ? path+'?'+suffix : path;
}

export function visitTab(path, query, hash = '') {
  if (['#now','#art','#collection','#plan','#lineup'].includes(hash)) return hash.slice(1);
  if (['#overview','#saved','#routes','#itineraries','#account'].includes(hash) || path === '/saved') return 'collection';
  if (path === '/discover') return ['lineup','art'].includes(query.get('tab')) ? query.get('tab') : 'now';
  return 'plan';
}
export const visitMarkets={
  taos:{name:'Taos',bounds:[36.30,36.53,-105.79,-105.44],
    landmarks:[['plaza','Taos Plaza'],['ledoux','Ledoux Street'],['fechin','Fechin House','Taos Art Museum at Fechin House']],
    origin:[36.4070,-105.5734]},
  'santa-fe':{name:'Santa Fe',bounds:[35.58,35.75,-106.05,-105.85],
    landmarks:[['sf-plaza','Santa Fe Plaza'],['sf-okeeffe','Georgia O’Keeffe Museum'],['sf-site','SITE SANTA FE']],
    origin:[35.6874,-105.9385]},
};

export function visitTitle(tab, city) {
  const label = visitMarkets[city].name;
  return {
    now: 'Discover ' + label, art: 'Art & Artists in ' + label,
    plan: 'Build a route with Spark', lineup:'What’s On in '+label, collection: 'My ArtSouthwest',
  }[tab];
}

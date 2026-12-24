// The server-rendered catalog and the interactive planner use the same controls.
export const bookmark = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h12v16l-6-4-6 4z"/></svg>';
export const routeIcon = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="6" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="M7.5 6H18a3 3 0 0 1 0 6H6a3 3 0 0 0 0 6h10.5"/></svg>';

export function canRoute(item) {
  if (!item?.link || item.demo) return false;
  if (item.type==='work' || item.type==='artist') return Boolean(item.destinations?.length);
  return item.type==='place' || item.type==='event';
}

export function listingIcons(ui,item,{onRoute,onSave,saved=false,added=false,removeLabel='Remove from Saved'}) {
  const group=ui.el('span',null,'object-icons');
  if (canRoute(item)) {
    const route=ui.button('',onRoute,'inline-route');
    route.innerHTML=routeIcon;
    route.title='Add to route';
    route.setAttribute('aria-label',route.title);
    route.setAttribute('aria-haspopup','dialog');
    route.classList.toggle('added',added);
    group.append(route);
  }
  const save=ui.button('',onSave,'inline-save');
  save.innerHTML=bookmark;
  save.title='Save';
  save.setAttribute('aria-label',saved?removeLabel:'Save');
  save.setAttribute('aria-pressed',String(saved));
  save.classList.toggle('saved',saved);
  group.append(save);
  return group;
}

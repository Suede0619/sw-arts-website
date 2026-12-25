const savedKey = 'asw-saved-v2';
const stats = document.querySelector('[data-privacy]') && import('./analytics.mjs').catch(() => null);
function measure(...args) { stats?.then(module => module?.measure(...args)); }
const deviceKey = 'asw-visit-device-v1';
const legacy = location.hash.match(/^#\/(taos|santa-fe)(?:\/(artists|galleries|experiences|food|lodging|whats-on)(?:\/([a-z\d-]+)(?:\/([a-z\d-]+))?)?)?\/?$/i);
if (legacy) location.replace('/' + legacy.slice(1).filter(Boolean).join('/'));
if (location.hash === '#/plan') location.replace('/routes');
if (location.hash === '#/') history.replaceState(null, '', location.pathname + location.search);

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function isPublicPath(value) {
  return typeof value === 'string' && /^\/(taos|santa-fe)\/(artists|galleries|experiences|food|lodging|whats-on)\/[a-z0-9-]+(?:\/[a-z0-9-]+)?$/i.test(value);
}

function readSaved() {
  try {
    const value = JSON.parse(localStorage.getItem(savedKey) || '[]');
    if (Array.isArray(value)) return value.filter(item => item && isPublicPath(item.href) && typeof item.title === 'string').slice(0, 50);
  } catch {}
  return [];
}
let saved = readSaved();

const toast = document.querySelector('#toast');
let toastTimer;
function announce(text) {
  toast.textContent = text;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 2400);
}

function savedView() {
  const list = document.querySelector('#saved-selections');
  if (!list) return;
  if (!saved.length) {
    list.replaceChildren(node('p', 'Save a work or place to find it here.', 'muted'));
    return;
  }
  list.replaceChildren(...saved.map(item => {
    const row = node('article', '', 'plan-item saved-item');
    const details = node('div');
    const heading = node('h3');
    const link = node('a', item.title);
    link.href = item.href;
    heading.append(link);
    details.append(heading, node('p', item.label || ''));
    const remove = node('button', 'Remove', 'text-link');
    remove.type = 'button';
    remove.addEventListener('click', () => toggle(item));
    row.append(details, remove);
    return row;
  }));
}

// Guest visitors can save from either the catalog or the discovery cards.
const buttons = [...document.querySelectorAll('[data-save]')];
const usesCollection = Boolean(document.querySelector('[data-visit-enabled]'));
let account, queue;
// A cached page can resume with a different visitor while earlier requests finish.
let saveSession = 0;
async function visitRequest(path, payload) {
  const response = await fetch('/api/visit-app/'+path, {
    headers:{'X-Intake-Request':'1',...(payload?{'Content-Type':'application/json'}:{})},
    method:payload?'PUT':'GET',body:payload?JSON.stringify(payload):undefined,signal:AbortSignal.timeout(9000),
  });
  if (!response.ok) throw Object.assign(new Error('Could not sync your saves. Please try again.'),{status:response.status});
  return response.json();
}
async function connectSaves() {
  if (!usesCollection || document.querySelector('[data-visit-app]')) return;
  const session = ++saveSession;
  account=null;
  try {
    const {user}=await visitRequest('session');
    if (user && session === saveSession) {
      const result=await visitRequest('state');
      if (session === saveSession) account={...result, user:user.id};
    }
  } catch { /* Device saves remain available offline. */ }
  if (session === saveSession) updateButtons();
}
function savedPaths() {
  if (account) return new Set(Object.keys(account.state.decisions).filter(key=>account.state.decisions[key]==='saved'));
  const paths = new Set(saved.map(item => item.href));
  if (usesCollection) {
    try {
      const device = JSON.parse(localStorage.getItem(deviceKey));
      for (const [path, choice] of Object.entries(device?.decisions || {})) {
        if (isPublicPath(path) || /^demo-(?:artist|work)-\d+$/.test(path)) {
          if (choice === 'saved') paths.add(path);
          else paths.delete(path);
        }
      }
    } catch {}
  }
  return paths;
}
function updateButtons() {
  if (document.querySelector('[data-visit-app]')) return;
  const paths = savedPaths();
  for (const button of buttons) {
    const active = paths.has(button.dataset.save);
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-label', (active ? 'Remove ' : 'Save ') + button.dataset.title + (active ? ' from your plan' : ' to your plan'));
    button.classList.toggle('saved', active);
  }
}

async function saveChange(item, session) {
  if (session !== saveSession) return;
  if(account){
    const remove=savedPaths().has(item.href);
    for(let attempt=0;attempt<2;attempt++){
      try {
        const decisions={...account.state.decisions};
        if(remove) delete decisions[item.href]; else decisions[item.href]='saved';
        const state={...account.state,decisions};
        const {version}=await visitRequest('state',{version:account.version,state,viewer:account.user});
        if (session !== saveSession) return;
        if (savedPaths().has(item.href) === remove) measure(remove ? 'unsave' : 'save', item.href);
        account={...account,state,version};
        updateButtons();
        announce(remove?'Removed from Saved.':'Saved to your account.');
        return;
      }catch(error){
        if (session !== saveSession) return;
        if(error.status!==409 || attempt) throw error;
        const result=await visitRequest('state');
        if (session !== saveSession) return;
        account={...account,...result};
      }
    }
  }
  const exists = savedPaths().has(item.href);
  if (!exists && saved.length >= 50) return announce('Remove an item to save another.');
  saved = exists ? saved.filter(savedItem => savedItem.href !== item.href) : [...saved, item];
  try {
    localStorage.setItem(savedKey, JSON.stringify(saved));
    const device = usesCollection && JSON.parse(localStorage.getItem(deviceKey));
    if (device?.decisions) {
      if (exists) delete device.decisions[item.href];
      else device.decisions[item.href] = 'saved';
      localStorage.setItem(deviceKey, JSON.stringify(device));
    }
  } catch { announce('This browser could not store the change.');return; }
  updateButtons();
  savedView();
  measure(exists ? 'unsave' : 'save', item.href);
  announce(exists ? 'Removed from your plan.' : 'Saved to your plan.');
}

function toggle(item) {
  const session = saveSession;
  queue=queue.then(()=>saveChange(item, session)).catch(error=>{
    if (session === saveSession) announce(error.message);
  });
}
queue=connectSaves();
for (const button of buttons) {
  const { save, title, label } = button.dataset;
  if (isPublicPath(save)) button.addEventListener('click', () => toggle({ href: save, title, label }));
}
updateButtons();
savedView();
window.addEventListener('pageshow', event => {
  if (!event.persisted) return;
  document.querySelector('.art-tags')?.reset();
  saved = readSaved();
  queue=connectSaves();
  updateButtons();
  savedView();
});

document.querySelector('#art-tag')?.addEventListener('change', event => {
  const select = event.currentTarget;
  if (select.value) select.form.requestSubmit();
  else location.assign(select.form.action);
});

const filter = document.querySelector('[data-catalog-filter]');
const filterItems = [...document.querySelectorAll('[data-filter-item]')];
if (filter && filterItems.length) {
  const count = document.querySelector('[data-filter-count]');
  const empty = document.querySelector('#filter-empty');
  // A phone keyboard may omit accents or use a different apostrophe.
  const simplify = text => text.normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/['’]/gu, '').replace(/\s+/gu, ' ').trim().toLowerCase();
  const labels = filterItems.map(item => simplify(item.dataset.filterText));
  function applyFilter() {
    const query = simplify(filter.value);
    let visible = 0;
    for (const [index, item] of filterItems.entries()) {
      item.hidden = !labels[index].includes(query);
      if (!item.hidden) visible++;
    }
    count.textContent = visible + ' ' + (visible === 1 ? 'listing' : 'listings');
    empty.hidden = visible > 0;
  }
  filter.addEventListener('input', applyFilter);
  empty.querySelector('[data-clear-search]').addEventListener('click', () => {
    filter.value = '';
    applyFilter();
    filter.focus();
  });
  window.addEventListener('pageshow', applyFilter);
  applyFilter();
}

const itinerary = document.querySelector('#itinerary');
if (itinerary) {
  const { timeRange } = await import('./time-labels.mjs');
  const result = document.querySelector('#plan-result');
  const submit = itinerary.querySelector('[type="submit"]');
  const tz = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Denver', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const now = Object.fromEntries(tz.formatToParts().map(({type,value})=>[type,value]));
  const today = now.year+'-'+now.month+'-'+now.day;
  const nextHour = Number(now.hour)+1;
  itinerary.elements.date.min = today;
  itinerary.elements.date.value = nextHour>16 ?
    new Date(Date.parse(today+'T12:00:00Z')+86400000).toISOString().slice(0,10) : today;
  if (nextHour>10 && nextHour<=16) itinerary.elements.startTime.value = String(nextHour).padStart(2,'0')+':00';
  let currentPlan;
  let brief;
  const planKey = 'asw-itineraries-v1';
  const planLimit = 12;
  const planFields = ['date', 'startTime', 'start', 'hours', 'interest', 'transport'];
  const listRoot = document.querySelector('#saved-itineraries');

  function readPlans() {
    try {
      const records = JSON.parse(localStorage.getItem(planKey) || '[]');
      return Array.isArray(records) ? records.filter(item =>
        typeof item?.id === 'string' && typeof item.name === 'string' &&
        item.input && planFields.every(field => typeof item.input[field] === 'string') &&
        Array.isArray(item.plan?.stops) && item.plan.stops.length > 0 && item.plan.stops.length <= 8 &&
        item.plan.stops.every(stop => typeof stop?.id === 'string' && typeof stop.name === 'string')
      ).slice(0, planLimit) : [];
    } catch { return []; }
  }

  function savePlans(records) {
    try {
      localStorage.setItem(planKey, JSON.stringify(records));
    } catch {
      announce('This browser could not save the change.');
      return false;
    }
    showSavedPlans();
    return true;
  }

  function showSavedPlans() {
    const records = readPlans();
    if (!records.length) {
      listRoot.replaceChildren(node('p', 'Make a route to save it here.', 'muted'));
      return;
    }
    const list = node('ul', '', 'saved-itinerary-list');
    for (const record of records) {
      const row = node('li');
      row.append(node('strong', record.name), node('p', record.input.date + ' · ' + record.plan.stops.length +
        (record.plan.stops.length === 1 ? ' stop' : ' stops'), 'muted'));
      const actions = node('div', '', 'itinerary-actions');
      const open = node('button', 'Open route', 'text-link');
      open.type = 'button';
      open.setAttribute('aria-label', 'Open route: ' + record.name);
      open.addEventListener('click', () => {
        currentPlan = undefined;
        brief = undefined;
        for (const field of planFields) itinerary.elements[field].value = record.input[field];
        itinerary.elements.preference.value = '';
        renderPlan(record.plan, '', record);
        result.hidden = false;
        result.focus();
      });
      const remove = node('button', 'Remove', 'text-link');
      remove.type = 'button';
      remove.setAttribute('aria-label', 'Remove route: ' + record.name);
      remove.addEventListener('click', () => {
        if (!savePlans(readPlans().filter(item => item.id !== record.id))) return;
        announce('Saved route removed.');
        (listRoot.querySelector('button') || document.querySelector('#saved-itineraries-heading')).focus();
      });
      actions.append(open, remove);
      row.append(actions);
      list.append(row);
    }
    listRoot.replaceChildren(list);
  }

  function renderPlan(plan, message, record) {
    const title = node('h2', record?.name || (plan.stops.length ? (plan.mode === 'ai' ? 'Your route' : 'Suggested route') : 'Try another time'));
    const notice = node('p', message || plan.note);
    result.replaceChildren(title, notice);
    if (!plan.stops.length) return;
    if (record) result.append(node('p', 'Saved for ' + record.input.date +
      '. Hours and access may have changed. Set a current visit date and make a new route to refresh this route.', 'muted'));
    if (plan.origin) result.append(node('p', 'Start at ' + plan.origin + '.'));
    const list = node('ol', '', 'itinerary-stops');
    for (const stop of plan.stops) {
      const item = node('li');
      const aside = [stop.travelMinutes ? stop.travelMinutes + ' min travel' : '', stop.wait ? stop.wait + ' min before opening' : ''].filter(Boolean);
      if (aside.length) item.append(node('p', aside.join(' · '), 'muted'));
      item.append(node('strong', timeRange(stop.time, stop.endTime) + ' · ' + stop.name), node('p', stop.reason));
      if (stop.availability) item.append(node('p', stop.availability, 'muted'));
      const actions = node('div', '', 'itinerary-actions');
      if (typeof stop.source === 'string' && stop.source.startsWith('https://')) {
        const confirm = node('a', 'Official site', 'text-link');
        confirm.href = stop.source;
        confirm.target = '_blank';
        confirm.rel = 'noopener';
        actions.append(confirm);
      }
      if (!record) {
        const swap = node('button', 'Swap this stop', 'text-link');
        swap.type = 'button';
        swap.setAttribute('aria-label', 'Swap ' + stop.name);
        swap.addEventListener('click', () => createPlan(stop.id));
        actions.append(swap);
      }
      item.append(actions);
      list.append(item);
    }
    result.append(list);
    if (typeof plan.map === 'string' && plan.map.startsWith('https://www.google.com/maps/dir/')) {
      const map = node('a', 'Open in Google Maps', 'button secondary');
      map.href = plan.map;
      result.append(map);
    }
    if (!record) {
      const form = node('form', '', 'save-itinerary');
      const label = node('label', 'Name this route');
      const name = node('input');
      name.maxLength = 80;
      name.placeholder = 'Taos art day';
      label.append(name);
      const button = node('button', 'Save route', 'button secondary');
      button.type = 'submit';
      form.append(label, button);
      form.addEventListener('submit', event => {
        event.preventDefault();
        const records = readPlans();
        if (records.length >= planLimit) return announce('Remove a saved route to make room for another.');
        const request = JSON.parse(brief);
        const input = Object.fromEntries(planFields.map(field => [field, request[field]]));
        const title = name.value.trim() || 'Taos visit · ' + input.date;
        const savedPlan = { id: crypto.randomUUID(), name: title, input, plan };
        if (!savePlans([savedPlan, ...records])) return;
        measure('route_save', undefined, 'spark');
        button.textContent = 'Route saved';
        button.disabled = true;
        name.readOnly = true;
        announce('Route saved in this browser.');
      });
      result.append(form);
    }
  }
  async function createPlan(swapId) {
    if (submit.disabled) return;
    const input = Object.fromEntries(new FormData(itinerary));
    const unchanged = JSON.stringify(input) === brief;
    const swap = swapId && unchanged && currentPlan;
    submit.disabled = true;
    for (const button of result.querySelectorAll('button')) button.disabled = true;
    result.setAttribute('aria-busy', 'true');
    try {
      const response = await fetch('/api/routes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Intake-Request': '1' },
        body: JSON.stringify({ ...input, avoid: swap ? [swapId] : [],
          retain: swap ? currentPlan.stops.map(stop => stop.id).filter(id => id !== swapId) : [] }),
        signal: AbortSignal.timeout(14000),
      });
      const plan = await response.json();
      if (!response.ok) throw new Error(plan.message || 'We couldn’t make a route. Try again.');
      if (swap && !plan.stops.length) {
        renderPlan(currentPlan, plan.note);
      } else {
        if (plan.stops.length) measure('route_build', undefined, 'spark');
        currentPlan = plan;
        brief = JSON.stringify(input);
        renderPlan(plan);
      }
    } catch (error) {
      if (swap) renderPlan(currentPlan, error.message);
      else result.replaceChildren(node('p', error.message || 'We couldn’t make a route. Try again.'));
    } finally {
      submit.disabled = false;
      result.hidden = false;
      result.removeAttribute('aria-busy');
      result.focus();
    }
  }
  itinerary.addEventListener('submit', event => {
    event.preventDefault();
    createPlan();
  });
  showSavedPlans();
}

// Yield to the inline planner when its section enters the viewport.
const heroActions = document.querySelector('.hero-actions');
const planning = document.querySelector('.ask-band, .home-planning');
const launcher = document.querySelector('.concierge-launch');
if (launcher && (heroActions || planning) && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver(() => {
    const hero = heroActions?.getBoundingClientRect();
    const band = planning?.getBoundingClientRect();
    launcher.hidden = Boolean((hero && hero.bottom > 0) || (band && band.top <= innerHeight));
  });
  if (heroActions) observer.observe(heroActions);
  if (planning) observer.observe(planning);
}

document.addEventListener('click', event => {
  for (const menu of document.querySelectorAll('.header-actions details[open]')) {
    if (!menu.contains(event.target)) menu.open = false;
  }
});

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  const open = document.querySelector('.header-actions details[open]');
  if (open) {
    open.open = false;
    open.querySelector('summary').focus();
  }
});

for (const button of document.querySelectorAll('[data-share]')) {
  button.addEventListener('click', async () => {
    const status = document.querySelector('[data-share-status]');
    try {
      await navigator.clipboard.writeText(location.origin + location.pathname);
      status.textContent = 'Link copied.';
    } catch {
      status.textContent = 'Copy the address from your browser.';
    }
  });
}

for (const form of document.querySelectorAll('.event-dates')) {
  const toggle=document.querySelector('.event-range');
  toggle.hidden=false;
  toggle.addEventListener('click',()=>{
    const expanded=toggle.getAttribute('aria-expanded')==='true';
    toggle.setAttribute('aria-expanded',String(!expanded));
    if(!expanded) from.focus();
  });
  const from=form.elements.namedItem('day');
  const through=form.elements.namedItem('until');
  from.addEventListener('change',()=>{
    through.min=from.value||from.min;
    if(through.value<through.min) through.value='';
  });
}

function eventSubmission(form) {
  const control=name=>form.elements.namedItem(name);
  const value=name=>control(name).value.trim();
  const kind=control('kind');
  const start=control('startDate');
  const end=control('endDate');
  const today=end.min;
  const picture=control('image');
  const photo=form.querySelector('[data-image-preview]');
  const placeholder=form.querySelector('[data-image-placeholder]');
  const remove=form.querySelector('[data-image-remove]');
  const notice=form.querySelector('[data-image-status]');
  const dateFormat=new Intl.DateTimeFormat('en-US',{ dateStyle:'medium' });
  const displayDate=day=>day?dateFormat.format(new Date(day+'T12:00:00')):'';
  const displayTime=time=>time?new Date('2000-01-01T'+time).toLocaleTimeString('en-US',{timeStyle:'short'}):'';
  const preview=(name,text)=>{form.querySelector('[data-preview-'+name+']').textContent=text;};
  let previousStart=start.value;
  function update() {
    const exhibition=kind.value==='exhibition';
    for (const [selector,active] of [['timed',!exhibition],['exhibition',exhibition],['opening',kind.value==='opening']]) {
      const section=form.querySelector('[data-'+selector+']');
      section.hidden=!active;
      for(const input of section.querySelectorAll('input')) {
        input.disabled=!active;
        input.required=active&&selector!=='opening';
      }
    }
    if(start.value!==previousStart) {
      if(!end.value||end.value===previousStart||end.value<start.value) end.value=start.value;
      previousStart=start.value;
    }
    end.min=start.value>today?start.value:today;
    const invalid=!exhibition&&start.value===end.value&&value('endTime')&&value('endTime')<=value('startTime');
    control('endTime').setCustomValidity(invalid?'Choose a later time or change the end date.':'');
    control('source').setCustomValidity(value('source')&&!/^https:\/\//i.test(value('source'))?'Enter an address starting with https://.':'');
    const dates=[displayDate(start.value),start.value!==end.value&&displayDate(end.value)].filter(Boolean).join(' – ');
    const hours=exhibition?value('hours'):[displayTime(value('startTime')),displayTime(value('endTime'))].filter(Boolean).join(' – ');
    preview('date',dates);
    preview('title',value('title')||'Event title');
    preview('when',hours);
    preview('where',[value('venue'),value('address'),control('city').selectedOptions[0].textContent].filter(Boolean).join(', '));
    preview('summary',value('summary'));
    preview('cost',value('admission'));
    photo.alt=value('imageAlt');
  }
  function clearPhoto() {
    if(photo.hasAttribute('src')) URL.revokeObjectURL(photo.src);
    photo.removeAttribute('src');
    photo.hidden=true;
    placeholder.hidden=false;
    remove.hidden=true;
    notice.textContent='';
    picture.setCustomValidity('');
  }
  async function selectPhoto() {
    clearPhoto();
    const file=picture.files[0];
    if(!file) return;
    remove.hidden=false;
    picture.setCustomValidity('Wait for the image check to finish.');
    notice.textContent='Checking image…';
    try {
      if(file.size>12*1024*1024) throw new Error('Choose an image no larger than 12 MB.');
      if(!['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('Choose a JPEG, PNG or WebP image.');
      photo.src=URL.createObjectURL(file);
      await photo.decode();
      if(file!==picture.files[0]) return;
      const {naturalWidth:width,naturalHeight:height}=photo;
      if(Math.max(width,height)<1080) throw new Error('This image is '+width+' by '+height+' pixels. Choose an image at least 1,080 pixels on its longest side.');
      if(width*height>52000000) throw new Error('Choose an image no larger than 52 megapixels.');
      picture.setCustomValidity('');
      notice.textContent='';
      photo.hidden=false;
      placeholder.hidden=true;
    } catch(error) {
      if(file!==picture.files[0]) return;
      notice.textContent=error.name==='EncodingError'?'Choose a readable JPEG, PNG or WebP.':error.message;
      picture.setCustomValidity(notice.textContent);
    }
  }
  picture.addEventListener('change',selectPhoto);
  remove.addEventListener('click',()=>{
    picture.value='';
    control('imageRights').checked=false;
    clearPhoto();
    picture.focus();
  });
  form.addEventListener('input',update);
  update();
  return function receipt(id) {
    clearPhoto();
    const confirmation=node('div','','event-confirm');
    const heading=node('h2','Sent for review');
    heading.tabIndex=-1;
    const actions=node('div','','event-actions');
    const back=node('a','What’s On','button');
    back.href='/'+value('city')+'/whats-on';
    const more=node('a','Submit another event','button secondary');
    more.href='/submit-event?city='+value('city');
    actions.append(back,more);
    confirmation.append(heading,node('p','A curator will check “'+value('title')+'” before publication. Your reference is '+id+'.'),actions);
    form.replaceWith(confirmation);
    heading.focus();
  };
}

for (const form of document.querySelectorAll('[data-editorial-form]')) {
  const status = form.querySelector('[data-editorial-result]');
  const errors = form.querySelector('[data-editorial-errors]');
  const receipt = form.querySelector('[data-editorial-receipt]');
  const button = form.querySelector('button[type="submit"]');
  const confirmEvent = form.dataset.editorialForm==='calendar'?eventSubmission(form):null;
  const key = crypto.randomUUID();
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if(button.disabled) return;
    errors.replaceChildren();
    button.disabled = true;
    status.textContent = 'Submitting…';
    try {
      const response = await fetch('/api/editorial/submissions/'+form.dataset.editorialForm,{
        method:'POST', headers:{ 'X-Intake-Request':'1','Idempotency-Key':key },
        body:new FormData(form),signal:AbortSignal.timeout(90000),
      });
      const result = await response.json();
      if (!response.ok) {
        for (const [name,message] of Object.entries(result.fields||{})) {
          const label=form.elements.namedItem(name)?.labels?.[0]?.firstChild?.textContent?.trim();
          errors.append(node('li',(label ? label+'. ' : '')+message));
        }
        throw new Error(result.message || 'Check the form and try again.');
      }
      const reference=result.id.slice(0,8).toUpperCase();
      if(confirmEvent) return confirmEvent(reference);
      status.textContent='We received your submission. Reference '+reference+'.';
      if (result.token) {
        const next=node('a','Save your private sponsorship link','text-link');
        next.href='/advertise/status#'+result.id+':'+result.token;
        receipt.append(next);
      }
      form.reset();
      for (const control of form.elements) control.disabled=true;
    } catch (error) {
      status.textContent=error.name==='TimeoutError' ? 'The upload timed out. Try the same submission again.' :
        ['TypeError','SyntaxError'].includes(error.name)?'We could not confirm receipt. Try the same submission again.':error.message;
      button.disabled = false;
      status.focus();
    }
  });
}

const inquiryForm = document.querySelector('[data-purchase-inquiry]');
if (inquiryForm) {
  const panel = inquiryForm.closest('.art-checkout');
  const { artist, work } = panel.dataset;
  const toggle = panel.querySelector('[data-inquiry-toggle]');
  const submit = inquiryForm.querySelector('[type=submit]');
  const error = inquiryForm.querySelector('[data-inquiry-error]');
  const confirmation = panel.querySelector('[data-inquiry-status]');
  let key;
  toggle.addEventListener('click', () => {
    inquiryForm.hidden = !inquiryForm.hidden;
    toggle.setAttribute('aria-expanded', String(!inquiryForm.hidden));
    if (!inquiryForm.hidden) inquiryForm.elements.namedItem('name').focus();
  });
  inquiryForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = toggle.disabled = true;
    error.textContent = '';
    try {
      key ||= crypto.randomUUID();
      const fields = new FormData(inquiryForm);
      const response = await fetch('/api/catalog/purchase-inquiry', {
        method:'POST', headers:{'Content-Type':'application/json','X-Intake-Request':'1'},
        body:JSON.stringify({ key, artist, work, name:fields.get('name'), phone:fields.get('phone'), consent:fields.has('consent') }),
        signal:AbortSignal.timeout(18000),
      });
      const result = await response.json();
      if (!response.ok || !result.accepted) {
        error.textContent = result.message || 'Please check your name and phone number.';
        if (result.fields?.phone) inquiryForm.elements.namedItem('phone').focus();
        return;
      }
      measure('inquiry', location.pathname);
      inquiryForm.reset();
      inquiryForm.hidden = toggle.hidden = true;
      confirmation.textContent = 'Thank you. We received your request and will call you about this work.';
      confirmation.focus();
    } catch {
      error.textContent = 'We couldn’t confirm your request. Please try again.';
    } finally {
      submit.disabled = toggle.disabled = false;
    }
  });
}

const artCheckout = document.querySelector('[data-art-checkout]');
if (artCheckout) {
  const base='/api/visit-app/art-stripe';
  const { artist, work }=artCheckout.dataset;
  const status=artCheckout.querySelector('[data-checkout-status]');
  const inquiry=artCheckout.querySelector('[data-inquiry-toggle]');
  const button=artCheckout.querySelector('[data-checkout-button]');
  const acquireLabel=button?.textContent;
  const release=artCheckout.querySelector('[data-release-order]');
  const receipt=artCheckout.querySelector('[data-order-receipt]');
  const params=new URLSearchParams(location.search);
  const order=params.get('order');
  const returned=params.get('checkout');
  const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
  let amount;
  async function call(path,payload) {
    const res=await fetch(base+path,payload?{
      method:'POST',headers:{'Content-Type':'application/json','X-Intake-Request':'1'},
      body:JSON.stringify(payload),signal:AbortSignal.timeout(20000),
    }:{signal:AbortSignal.timeout(18000)});
    const data=await res.json();
    if(!res.ok) throw new Error(data.message || 'Checkout is unavailable. Try again.');
    return data;
  }
  async function prepare(attempt=0) {
    if(order && ['returned','canceled'].includes(returned)) {
      const result=await call('/return/'+encodeURIComponent(order));
      if (result.workId!==work) throw new Error('This purchase reference belongs to a different artwork.');
      if(result.state==='paid') {
        if (button) button.hidden=true;
        status.textContent='Test payment confirmed.';
        receipt.querySelector('[data-receipt-title]').textContent=result.title || document.querySelector('h1').textContent;
        receipt.querySelector('[data-receipt-id]').textContent=result.reference;
        const money=cents=>Number.isSafeInteger(cents) ? usd.format(cents/100) : 'Unavailable';
        receipt.querySelector('[data-receipt-price]').textContent=money(result.amount);
        receipt.querySelector('[data-receipt-tax]').textContent=money(result.tax);
        receipt.querySelector('[data-receipt-total]').textContent=money(result.total);
        receipt.hidden=false;
        status.focus();
        return;
      }
      if(result.state==='reserved' && returned==='returned') {
        status.textContent='Checking your test payment with Stripe…';
        if(attempt<4) {
          await new Promise(resolve=>setTimeout(resolve,1500));
          return prepare(attempt+1);
        }
        status.textContent='Stripe is still processing your test payment. Refresh this page to check again.';
        return;
      }
      status.textContent=result.state==='expired' ? 'The sandbox checkout expired.' :
        'You returned without paying. Resume checkout or release this work for another buyer.';
    }
    if (artCheckout.hasAttribute('data-sold')) return;
    const offer=await call('/availability/'+encodeURIComponent(artist)+'/'+encodeURIComponent(work));
    if (offer.state==='reserved') status.textContent='Another collector has this work reserved. Please check back later.';
    if (offer.state==='sold') status.textContent='This work has sold in the sandbox.';
    if (offer.state==='unavailable') inquiry.hidden=false;
    if(!['ready','resume'].includes(offer.state)) return;
    amount=offer.amount;
    release.hidden=!(offer.state==='resume' && order && returned==='canceled');
    artCheckout.querySelector('.object-price').textContent=usd.format(amount/100);
    button.textContent=offer.state==='resume' ? 'Resume checkout' : acquireLabel;
    button.hidden=false;
  }
  prepare().catch(error=>{status.textContent=error.message;});
  release.addEventListener('click',async ()=>{
    button.disabled=release.disabled=true;
    try {
      const result=await call('/release/'+encodeURIComponent(order),{});
      if (result.state==='expired') {
        button.hidden=release.hidden=true;
        status.textContent='Reservation released. No charge was made.';
        return;
      }
      await prepare();
    } catch (error) {
      status.textContent=error.message;
      button.disabled=release.disabled=false;
    }
  });
  button?.addEventListener('click',async ()=>{
    button.disabled=release.disabled=true;
    status.textContent='Opening Stripe sandbox…';
    try {
      const result=await call('/checkout',{artist,work,amount});
      const url=new URL(result.url);
      if(url.protocol!=='https:' || url.host!=='checkout.stripe.com' || url.username || url.password) {
        throw new Error('Stripe did not return a valid sandbox link.');
      }
      measure('checkout', location.pathname);
      location.assign(url.href);
    } catch (error) {
      status.textContent=error.message;
      button.disabled=release.disabled=false;
    }
  });
}

const sponsor = document.querySelector('[data-sponsor-status]');
if (sponsor) {
  const [id,token]=location.hash.slice(1).split(':');
  const call=async action=>{
    const response=await fetch('/api/editorial/sponsorship/'+encodeURIComponent(id)+'/'+action,{
      method:'POST',headers:{ 'X-Intake-Request':'1','Content-Type':'application/json' },
      body:JSON.stringify({ token }),signal:AbortSignal.timeout(20000),
    });
    const body=await response.json();
    if(!response.ok) throw new Error(body.message||'Could not check this sponsorship.');
    return body;
  };
  if (!/^[a-f0-9-]{36}$/i.test(id||'') || !/^[\w-]{43}$/.test(token||'')) {
    sponsor.textContent='Open the private link from your submission receipt.';
  } else call('status').then(result=>{
    const statuses={ pending:'Awaiting review',reserved:'Approved. Payment due.',paid:'Payment received.',
      declined:'Submission declined.',withdrawn:'Submission withdrawn.',released:'The reservation expired.',
      refund_review:'The payment is under review.',refunded:'Refunded' };
    sponsor.replaceChildren(node('h2',result.title),node('p',statuses[result.state]||'The status is being updated.'));
    if (!result.payable) return;
    const pricing=new Intl.NumberFormat('en-US',{style:'currency',currency:result.currency}).format(result.amount/100);
    const button=node('button','Pay '+pricing+' with Stripe','button');
    const feedback=node('p');
    feedback.setAttribute('role','status');
    button.type='button';
    button.addEventListener('click',async ()=>{
      button.disabled=true;
      try { location.assign((await call('checkout')).url); }
      catch(error){ feedback.textContent=error.message; button.disabled=false; }
    });
    sponsor.append(button,feedback);
  }).catch(error=>{ sponsor.textContent=error.message; });
}

for (const form of document.querySelectorAll('[data-newsletter-signup]')) {
  const button=form.querySelector('button');
  const status=form.querySelector('[data-newsletter-status]');
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    button.disabled=true;
    status.textContent='Submitting…';
    try {
      const response=await fetch('/api/editorial/newsletter/subscribe',{
        method:'POST',headers:{ 'X-Intake-Request':'1','Content-Type':'application/json' },
        body:JSON.stringify(Object.fromEntries(new FormData(form))),signal:AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error((await response.json()).message || 'Try signing up again.');
      form.reset();
      status.textContent='Check your inbox for a confirmation link if you’re new to the list.';
    } catch(error) {
      status.textContent=error.name==='TimeoutError'?'The request timed out. Try again.':error.message;
    } finally {button.disabled=false;}
  });
}

// Optional, first-party counting. Never serialize a URL, title, account or route record.
const preference = 'asw-analytics-v1';
const sessionKey = 'asw-analytics-session-v1';
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const listing = /^\/(taos|santa-fe)\/(?:artists\/[a-z0-9-]+(?:\/[a-z0-9-]+)?|(?:galleries|experiences|food|lodging|whats-on)\/[a-z0-9-]+)$/;
const optOut = () => navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1';
const entry = typeof document !== 'undefined' && document.querySelector('[data-privacy]');
let consent, timer, observer, changes, active, session, actions;
const queue = [], seen = new Set();

// Google Analytics has a separate, unchecked choice. Only the supplied
// Tag Manager container configures GA4. A second config would double count.
const live = entry && ['https://artsouthwest.com','https://www.artsouthwest.com'].includes(location.origin);
const disableKey = 'ga-disable-G-1GWV720WCC';
const adChoices = {ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'};
let googleLoaded = false;

function publicGooglePage() {
  if (!live || location.hash || window.top !== window) return false;
  const page = location.pathname;
  const directory = /^\/(taos|santa-fe)(?:\/(?:plan-route|art(?:\/[a-z0-9-]+)?|(?:artists|galleries|experiences|food|lodging|whats-on)(?:\/[a-z0-9-]+)?))?$/;
  if (!['/','/about','/photo-credits'].includes(page) && !directory.test(page)) return false;
  // Block arbitrary search terms, campaign values, checkout references and tokens.
  for (const [key,value] of new URLSearchParams(location.search)) {
    if (!page.includes('/whats-on') || !['day','until'].includes(key) || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  }
  return !document.querySelector('form:not(.event-dates,.art-tags),[data-visit-app],.art-checkout,input[type=email],input[type=tel],input[type=password],textarea');
}

function disableGoogle() {
  if (!live) return;
  window[disableKey] = true;
  if (googleLoaded) window.gtag('consent','update',{...adChoices,analytics_storage:'denied'});
  try {
    for (const key of ['_ga','_ga_1GWV720WCC']) {
      for (const domain of new Set(['','; Domain='+location.hostname,'; Domain=artsouthwest.com'])) {
        document.cookie = key+'=; Max-Age=0; Path=/; Secure'+domain;
      }
    }
  } catch {}
}

function syncGoogle() {
  if (!live) return;
  if (consent?.google !== true || optOut()) {
    if (googleLoaded || optOut()) disableGoogle();
    return;
  }
  if (!publicGooglePage()) return;
  window[disableKey] = false;
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function(){ window.dataLayer.push(arguments); };
  const gtag = window.gtag;
  if (googleLoaded) {
    gtag('consent','update',{...adChoices,analytics_storage:'granted'});
    return;
  }
  gtag('consent','default',{...adChoices,analytics_storage:'denied'});
  gtag('set',{
    allow_google_signals:false,allow_ad_personalization_signals:false,ads_data_redaction:true,
    cookie_expires:2592000,cookie_update:false,cookie_flags:'SameSite=Lax;Secure',
    page_location:location.origin+location.pathname,
    page_referrer:/^https?:\/\//.test(document.referrer) ? new URL(document.referrer).origin : '',
  });
  gtag('consent','update',{...adChoices,analytics_storage:'granted'});
  gtag('js',new Date());
  window.dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'});
  const script = document.createElement('script');
  script.async = true;
  script.referrerPolicy = 'no-referrer';
  script.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-PWTZVZSC';
  googleLoaded = true;
  document.head.append(script);
}

function channel() {
  if (!document.referrer) return 'direct';
  try {
    const ref = new URL(document.referrer);
    if (ref.origin === location.origin) return 'internal';
    if (/(^|\.)(google|bing|duckduckgo|yahoo|ecosia)\.[a-z.]+$/.test(ref.hostname)) return 'search';
    if (/(^|\.)(instagram|facebook|pinterest|linkedin|twitter|x|tiktok|reddit|youtube|t)\.(com|co)$/.test(ref.hostname)) return 'social';
  } catch {}
  return 'referral';
}

function context() {
  const url = new URL(location.href);
  const [,first,second,,work] = url.pathname.split('/');
  const market = /^(taos|santa-fe)$/.test(first);
  const city = market ? first : url.searchParams.get('city') === 'santa-fe' ? 'santa-fe' : 'taos';
  const part = market ? second : first;
  let path = part || 'home';
  if (part === 'plan') path = 'routes';
  if (part === 'whats-on') path = 'events';
  if (part === 'artists' && work) path = 'art';
  if (part === 'saved') {
    path = ({'#routes':'my-routes','#itineraries':'my-routes','#collection':'collection',
      '#saved':'saved','#account':'account'})[url.hash] || 'overview';
  }
  if (!['home','art','artists','galleries','experiences','food','lodging','events','discover',
    'plan-route','routes','saved','overview','collection','my-routes','account','about'].includes(path)) path = 'other';
  const object = listing.test(url.pathname) ? url.pathname : undefined;
  const source = object ? 'detail' : ({home:'home',events:'calendar',discover:'discover',routes:'spark',
    'plan-route':'route', 'my-routes':'route', saved:'saved',overview:'saved',collection:'saved',account:'saved'})[path] || 'catalog';
  const tab = url.searchParams.get('tab');
  const deck = path === 'discover' && ['food','lodging','experiences','galleries','events','lineup'].includes(tab) ? tab : '';
  return {path,city,source,object,key:[path,city,deck,object].join(':')};
}

function flush() {
  clearTimeout(timer);
  if (!consent || !queue.length) return;
  try {
    if (optOut() || JSON.parse(localStorage.getItem(preference))?.visitor !== consent.visitor) return stop();
    while (queue.length) {
      const payload = {visitor:consent.visitor,session:session.id,events:queue.splice(0,30)};
      fetch('/api/analytics/events', {
        method:'POST',credentials:'omit',referrerPolicy:'origin',redirect:'error',keepalive:true,
        headers:{'Content-Type':'application/json','X-Intake-Request':'1','X-Analytics-Consent':'yes'},
        body:JSON.stringify(payload),
      }).catch(()=>{});
    }
  } catch { stop(); }
}

export function measure(action, object, origin) {
  if (!consent || (object !== undefined && (object.length>300 || !listing.test(object)))) return;
  try {
    const now = Date.now();
    if (optOut()) return stop();
    if (now >= consent.expires) {
      flush();
      if (!consent) return;
      consent = {...consent,visitor:crypto.randomUUID(),expires:now + 30*86400000};
      localStorage.setItem(preference,JSON.stringify(consent));
      session = null;
    }
    if (!session || session.until <= now) {
      flush();
      if (!consent) return;
      session = {id:crypto.randomUUID(),channel:channel()};
    }
    if (session.channel === 'internal') session.channel = channel();
    session.until = now + 1800000;
    sessionStorage.setItem(sessionKey,JSON.stringify(session));
    const {path,city,source:section} = context();
    const source = path==='routes' && origin==='manual' ? 'route' : section;
    queue.push({id:crypto.randomUUID(),action,path,object,source,origin,city:object?.split('/')[1] || city,
      device:innerWidth<640?'phone':innerWidth<1024?'tablet':'desktop',channel:session.channel,
      country:consent.country,region:consent.region});
    if (queue.length === 1) timer = setTimeout(flush,400);
    if (queue.length >= 30 || ['outbound','directions','contact','checkout'].includes(action)) flush();
  } catch { stop(); }
}

// Called after a confirmed write. Compare stable stop identities, excluding reorders,
// route names and duration changes. Importing guest state never counts as new activity.
function stops(record, resolve) {
  const result = new Map();
  for (const item of record?.stops || record?.extraStops || []) result.set(item.day+item.href,item.href);
  for (const [day,plan] of [record?.plan,record?.tomorrow].entries()) {
    for (const item of plan?.stops || []) {
      const href = resolve(item,record.input.city)?.id;
      if (href) result.set((plan.date || day)+href,href);
    }
  }
  return result;
}

export function measureChanges(before, after, change, resolve) {
  if (!consent || change.import) return;
  try {
    if (change.choice) {
      const [href,value] = change.choice;
      const previous = before.decisions?.[href];
      if (previous !== value) {
        if (previous === 'saved') measure('unsave',href);
        if (value) measure(value === 'saved'?'save':'pass',href,change.routeChange?'manual':undefined);
        else if (previous && context().path === 'discover') measure('restore',href);
      }
    }
    if (!change.routeChange && !change.plan && !change.trip) return;
    for (const key of ['trips','plans']) {
      const prior = before[key] || [];
      if (prior === after[key]) continue;
      const record = after[key]?.find(next=>!prior.includes(next));
      if (!record) continue;
      const old = prior.find(row=>row.id===record.id);
      const origin = record.plan?'spark':'manual';
      measure(old?'route_update':'route_save',undefined,origin);
      const from = stops(old,resolve), to = stops(record,resolve);
      for (const [id,href] of to) if (!from.has(id)) measure('stop_add',href,origin);
      for (const [id,href] of from) if (!to.has(id)) measure('stop_remove',href,origin);
    }
  } catch { /* Measurement never changes the outcome of a save. */ }
}

function screen() {
  if (!consent || document.hidden) return;
  const {key,object} = context();
  if (key !== active) {
    active = key;
    seen.clear();
    measure('page_view');
    if (object) measure('detail',object);
  }
  if (!observer) return;
  observer.disconnect();
  for (const target of document.querySelectorAll('main [data-save],main [data-listing]')) {
    const href = target.dataset.listing || target.dataset.save;
    if (!href || !listing.test(href) || href===object || seen.has(href)) continue;
    observer.observe(target.matches('[data-save]') ? target.closest('.event-occurrence,article') || target : target);
  }
}

function impressions(entries) {
  if (!consent || document.hidden) return;
  for (const {target,isIntersecting,intersectionRatio} of entries) {
    if (!target.isConnected || !isIntersecting || intersectionRatio < 0.1) continue;
    const items = target.matches('[data-save],[data-listing]') ? [target] : target.querySelectorAll('[data-save]');
    for (const item of items) {
      const href = item.dataset.listing || item.dataset.save;
      if (href === context().object || seen.has(href)) continue;
      seen.add(href);
      measure(target.matches('.visit-card')?'swipe_view':'impression',href);
    }
    observer?.unobserve(target);
  }
}

function outbound(event) {
  const link = event.target.closest('main a[href]');
  if (!link || link.closest('.route-share')) return;
  if (link.matches('nav.event-actions a,.art-tags a')) return measure('filter');
  if (link.origin === location.origin) return;
  const container = link.closest('[data-listing],article');
  const href = container?.dataset.listing || container?.querySelector('[data-save]')?.dataset.save || context().object;
  const kind = /^(tel|mailto):$/.test(link.protocol) || /^Contact (the )?artist$/i.test(link.textContent.trim()) ? 'contact' :
    /(^|\.)google\.com$/.test(link.hostname) && /maps/.test(link.href) ? 'directions' : 'outbound';
  if (href || kind === 'directions') measure(kind,href);
}

function stop() {
  if (googleLoaded) disableGoogle();
  consent = session = active = null;
  clearTimeout(timer);
  queue.length = 0;
  seen.clear();
  changes?.disconnect();
  observer?.disconnect();
  actions?.abort();
}

function initialize() {
  const previous = consent;
  if (!previous) stop();
  try {
    const saved = JSON.parse(localStorage.getItem(preference));
    if (!uuid.test(saved?.visitor) || !Number.isFinite(saved?.expires) || optOut()) {
      stop();
      if ((saved?.google || previous?.google || optOut()) && !googleLoaded) disableGoogle();
      if (saved && optOut()) localStorage.removeItem(preference);
      sessionStorage.removeItem(sessionKey);
      return;
    }
    if (!countries.includes(saved.country)) delete saved.country;
    if (saved.country!=='US' || !states.includes(saved.region)) delete saved.region;
    if (previous && previous.visitor===saved.visitor) {
      consent = saved;
      if (previous.google && !saved.google) disableGoogle();
      else syncGoogle();
      return;
    }
    if (previous) stop();
    consent = saved;
    session = JSON.parse(sessionStorage.getItem(sessionKey));
    if (!uuid.test(session?.id) || !Number.isFinite(session?.until) ||
        !['direct','search','social','referral','internal'].includes(session.channel)) session = null;
    actions = new AbortController();
    const options = {signal:actions.signal};
    if (typeof IntersectionObserver !== 'undefined') observer = new IntersectionObserver(impressions,{threshold:0.1});
    const view = document.querySelector('#visit-view');
    if (view) {
      changes = new MutationObserver(screen);
      changes.observe(view,{subtree:true,childList:true});
    }
    document.addEventListener('click',outbound,{...options,capture:true});
    document.addEventListener('change',event=>{
      if (event.target.matches('[data-catalog-filter],.discover-tools [name=lineup],.art-tags select')) measure('filter');
    },options);
    document.addEventListener('submit',event=>{ if (event.target.matches('.event-dates')) measure('filter'); },options);
    document.addEventListener('visibilitychange',()=>document.hidden?flush():screen(),options);
    window.addEventListener('pagehide',flush,options);
    screen();
    syncGoogle();
  } catch { stop(); }
}

const countries = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
const states = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');

function preferences() {
  const dialog = document.createElement('dialog');
  dialog.className = 'privacy-dialog';
  dialog.setAttribute('aria-labelledby','privacy-title');
  dialog.innerHTML = '<button type="button" class="privacy-close" aria-label="Close">×</button>'+
    '<p class="eyebrow">ArtSouthwest</p><h2 id="privacy-title">Privacy choices</h2>'+
    '<p>Help artists and our team count views, saves, passes and route stops. We also count visits by device and referral source.</p>'+
    '<p>We keep activity for 90 days without names, searches or precise locations. Random browser IDs last 30 days. Tab sessions expire after 30 minutes of inactivity.</p>'+
    '<p class="privacy-status" role="status"></p>';
  dialog.querySelector('.privacy-close').onclick = ()=>dialog.close();
  const status = dialog.querySelector('[role=status]');
  dialog.addEventListener('close',()=>dialog.remove());
  document.body.append(dialog);
  if (optOut()) {
    status.textContent = 'Statistics are off. We respect your browser’s privacy signal.';
  } else {
    status.textContent = 'Statistics are '+(consent?'on':'off')+'. Change this anytime.';
    const country = document.createElement('select');
    const region = document.createElement('select');
    const names = typeof Intl.DisplayNames === 'function' && new Intl.DisplayNames('en',{type:'region'});
    const options = countries.map(code=>new Option(names?names.of(code):code,code));
    country.append(new Option('Prefer not to say',''),...options.sort((a,b)=>a.text.localeCompare(b.text,'en')));
    region.append(new Option('Prefer not to say',''),...states.map(code=>new Option(code,code)));
    country.value = consent?.country || '';
    region.value = consent?.region || '';
    for (const [text,control] of [['Country (optional)',country],['US state (optional)',region]]) {
      const label = document.createElement('label');
      label.append(text,control);
      dialog.append(label);
    }
    country.onchange = ()=>{ region.parentElement.hidden = country.value!=='US'; };
    country.onchange();
    const google = document.createElement('input');
    if (live) {
      google.type = 'checkbox';
      google.checked = consent?.google===true;
      const label = document.createElement('label');
      label.className = 'privacy-google';
      label.append(google,'Also allow Google Analytics');
      const note = document.createElement('p');
      note.textContent = 'Google Tag Manager can use cookies to measure page views and interactions on select public pages. Advertising is off.';
      dialog.append(label,note);
    }
    const choices = document.createElement('div');
    for (const allowed of [false,true]) {
      const button = document.createElement('button');
      button.className = 'button secondary';
      button.textContent = allowed?'Allow statistics':'Turn off statistics';
      button.onclick = ()=>{
        try {
          if (allowed && !optOut()) {
            const visitor = consent?.visitor || crypto.randomUUID();
            const expires = consent?.expires || Date.now()+30*86400000;
            localStorage.setItem(preference,JSON.stringify({visitor,expires,google:live && google.checked,country:country.value || undefined,
              region:country.value==='US' && region.value || undefined}));
          } else {
            localStorage.removeItem(preference);
            sessionStorage.removeItem(sessionKey);
          }
          initialize();
          if (allowed && !consent) throw Error();
          dialog.close();
        } catch {
          stop();
          status.textContent = 'Statistics are off for this page. Your browser couldn’t save this choice.';
        }
      };
      choices.append(button);
    }
    dialog.append(choices);
  }
  dialog.showModal();
}

if (entry && /^https?:$/.test(location.protocol)) {
  entry.hidden = false;
  entry.addEventListener('click',preferences);
  window.addEventListener('storage',event=>{if (!event.key || event.key===preference) initialize();});
  window.addEventListener('pageshow',event=>{if(event.persisted) initialize();});
  initialize();
}

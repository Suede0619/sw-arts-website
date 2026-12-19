const cityNames={ taos:'Taos','santa-fe':'Santa Fe' };
const kinds={ exhibition:'Exhibition',opening:'Opening',event:'Event' };
const states={ canceled:'Canceled',postponed:'Postponed',rescheduled:'Rescheduled' };
const dateText=date=>new Date(date+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
const formatDate=new Intl.DateTimeFormat('en-US',{ weekday:'short',month:'short',day:'numeric',year:'numeric',timeZone:'UTC' });
const dayDate=day=>new Date(day+'T12:00:00Z');
const shift=(day,n)=>new Date(dayDate(day).getTime()+n*86400000).toISOString().slice(0,10);
const valid=day=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(dayDate(day).getTime())&&shift(day,0)===day;
const dateLabel=({startDate,endDate})=>formatDate.format(dayDate(startDate))+
  (endDate&&endDate!==startDate?' – '+formatDate.format(dayDate(endDate)):'');
const timeText=time=>{
  const [hour,minute]=time.split(':').map(Number);
  return (hour%12||12)+':'+String(minute).padStart(2,'0')+(hour<12?' a.m.':' p.m.');
};
const hoursLabel=row=>row.hours || (row.startTime ? timeText(row.startTime)+(row.endTime?' – '+timeText(row.endTime):'') : 'Check hours with the venue');
const statusLabel=row=>row.ended?'Ended':states[row.scheduleStatus];
const available=row=>!row.ended&&!['canceled','postponed'].includes(row.scheduleStatus);
const href=row=>'/'+row.city+'/whats-on/'+row.id;
const nicePrice=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
const todayInNM=()=>new Intl.DateTimeFormat('en-CA',{ timeZone:'America/Denver',year:'numeric',month:'2-digit',day:'2-digit' }).format(new Date());

function calendarRange(editorial,query) {
  const today=editorial.day||todayInNM();
  const last=editorial.through||shift(today,366);
  const from=query.get('day');
  const to=query.get('until');
  const day=valid(from)&&from>=today&&from<=last ? from : '';
  const until=day&&valid(to)&&to>=day&&to<=last ? to : day;
  const dow=dayDate(today).getUTCDay();
  const weekend=shift(today,dow<5?5-dow:0);
  const presets=[['Upcoming','',''],['Today',today,today],[dow===0?'Next weekend':'This weekend',weekend,shift(today,7-dow)],['Next 7 days',today,shift(today,6)]];
  return {today,last,day,until,presets};
}

export function createEditorialPages({esc,image,link,lead,save,breadcrumb}) {
  function editorialImage(row, { detail = false, portrait = false, calendar = false } = {}) {
    if (!row.image) return '';
    const photo = image(row.image, row.imageAlt, { eager: detail });
    const credit=(detail||calendar) && row.imageCredit && /^https:\/\//i.test(row.imageSource) ? link(row.imageSource,row.imageCredit,'event-credit',{newTab:true}) : esc(row.imageCredit);
    const caption = !portrait && row.imageCredit ? `<figcaption>${credit}</figcaption>` : '';
    return `<figure class="${detail ? 'place-detail-art' : calendar?'event-figure':'weekly-image'}">${photo}${caption}</figure>`;
  }
  const wrap=body=>'<section class="full-section inset bottom-space">'+body+'</section>';
  const eventSave=(row,inline=false)=>save(href(row),row.title,[dateLabel(row),hoursLabel(row),row.venue].join(' · '),inline);
  function plan(row,day) {
    const when=day&&day>=row.startDate&&day<=row.endDate ? day : row.startDate;
    return link('/routes?'+new URLSearchParams({city:row.city,event:row.id,day:when}),'Add to route','button secondary');
  }
  const detailHref=(row,day)=>href(row)+(day&&day>row.startDate&&day<=row.endDate?'?day='+day:'');
  function card(row,day) {
    const detail=detailHref(row,day);
    return `<article class="calendar-row">
      <div class="event-photo">${row.image?`<a class="calendar-image" href="${esc(detail)}" tabindex="-1">${image(row.image,row.imageAlt)}</a>`:''}
        ${available(row)?eventSave(row):''}
        ${row.imageCredit?`<small>${esc(row.imageCredit)}</small>`:''}</div>
      <div class="event-card-copy">
        <p class="calendar-date">${statusLabel(row)?esc(statusLabel(row))+' · ':''}${esc(dateLabel(row))}</p>
        <h3>${link(detail,row.title,'event-title')}</h3>
        <p class="event-when">${esc(hoursLabel(row))} · ${esc(row.admission||'Check admission with the venue')}</p>
        <p class="event-where">${esc(row.venue)}${row.address?'<br>'+esc(row.address):''}</p>
        <p class="event-summary">${esc(row.summary)}</p>
        <div class="event-actions">${link(detail,'View details')}${available(row)?plan(row,day):''}</div>
      </div></article>`;
  }
  function cityFeature(city,editorial) {
    if (!editorial) return '';
    const today=editorial.day||todayInNM();
    const rows=(editorial.upcoming||editorial.week||[])
      .filter(row=>row.city===city && row.image && available(row) && (row.endDate||row.startDate)>=today)
      .sort((a,b)=>Number(a.startDate<today)-Number(b.startDate<today) ||
        a.startDate.localeCompare(b.startDate) || (a.startTime||'').localeCompare(b.startTime||''));
    const picks=programs(rows).slice(0,5).map(group=>group[0]);
    return `<section class="section full-section inset home-events">
      <div class="section-heading"><div><span class="eyebrow">Calendar</span><h2>What’s On in ${cityNames[city]}</h2></div>
        ${link('/'+city+'/whats-on','Full calendar','button secondary')}</div>
      ${picks.length ? `<div class="event-lineup">${picks.map(row=>{
        const url=detailHref(row,today);
        const when=row.startDate<today ? 'Through '+dateText(row.endDate) : dateText(row.startDate);
        return `<article><div class="program-image">${image(row.image,row.imageAlt||row.title)}${eventSave(row)}</div>
          <p>${esc(when)}</p><h3>${link(url,row.title,'program-title')}</h3>
          ${link(url,'Learn More','button secondary')}</article>`;
      }).join('')}</div>` : '<p class="muted">No upcoming listings yet.</p>'}</section>`;
  }
  // Aggregate matching showtimes only after filtering. Keep the original
  // occurrence IDs on every link, save and route action.
  function programs(rows) {
    const grouped=Map.groupBy(rows,row=>JSON.stringify([row.kind,row.title,row.venue,row.address,
      row.summary,row.admission,row.image,row.imageAlt,row.imageCredit]));
    return [...grouped.values()];
  }
  function occurrence(row,day) {
    return `<li class="event-occurrence">
      <div><span class="calendar-date">${statusLabel(row)?esc(statusLabel(row))+' · ':''}${esc(dateLabel(row))}</span>
        <span>${esc(hoursLabel(row))}</span></div>
      <div class="event-actions">${link(detailHref(row,day),'View details')}${plan(row,day)}${eventSave(row,true)}</div></li>`;
  }
  function program(items,day) {
    const row=items[0];
    const label=row.kind==='exhibition'?'Exhibition':row.kind==='opening'?'Opening':'';
    return `<article class="event-program">
      ${label?`<span class="eyebrow">${label}</span>`:''}
      <h3>${link(detailHref(row,day),row.title,'event-title')}</h3>
      <p>${esc(row.summary)}</p>
      <p class="event-where">${esc([row.venue,row.address].filter(Boolean).join(' · '))}</p>
      <p class="event-cost">${esc(row.admission)}</p>
      <ul>${items.map(item=>occurrence(item,day)).join('')}</ul>
    </article>`;
  }
  function calendarListings(rows,day) {
    const venues=Map.groupBy(rows,row=>row.venueGroup||'');
    const individual=[...Map.groupBy(venues.get('')||[],row=>JSON.stringify([
      row.image,row.imageCredit,row.imageAlt,row.image.startsWith('/assets/event-')?'':row.title,
    ])).values()];
    venues.delete('');
    // A show that opened last season should not bury tonight’s performances.
    const nextProgram=items=>items.find(row=>row.kind!=='exhibition')?.startDate||'';
    const institutions=[...venues].sort(([,a],[,b])=>(nextProgram(a)||'9999').localeCompare(nextProgram(b)||'9999'))
      .map(([name,items],i)=>({id:'venue-'+(i+1),name,items}));
    const groups=institutions.map(({id,name})=>link('#'+id,name));
    if(individual.length) groups.unshift(link('#programs','Openings & events'));
    const index=groups.length>1 ? `<nav class="event-index" aria-label="Jump to listings">${groups.join('')}</nav>` : '';
    const gallery=individual.length ? `<section class="event-section" id="programs">
      <div class="event-grid">${individual.map(items=>{
        const row=items[0];
        if(items.length===1) return card(row,day);
        return `<div class="calendar-row">${editorialImage(row,{calendar:true})}
          <div class="event-programs">${programs(items).map(entries=>program(entries,day)).join('')}</div></div>`;
      }).join('')}</div></section>` : '';
    const schedules=institutions.map(({id,name,items})=>`<section class="event-section event-venue" id="${id}" aria-labelledby="${id}-title">
      <div class="event-venue-intro">
        <h2 id="${id}-title">${esc(name)}</h2>
        ${editorialImage(items[0],{calendar:true})}
      </div>
      <div class="event-programs">${programs(items).map(entries=>program(entries,day)).join('')}</div>
    </section>`).join('');
    return index+gallery+schedules;
  }
  function calendar(city,editorial,query) {
    const home='/'+city+'/whats-on';
    const {today,last,day,until,presets}=calendarRange(editorial,query);
    const suffix=(start,end)=>start?'?day='+start+(end!==start?'&amp;until='+end:''):'';
    const rows=(editorial.upcoming||editorial.week||[]).filter(row=>row.city===city&&available(row)&&row.image&&
      row.startDate<=(until||last)&&(row.endDate||row.startDate)>=(day||today))
      .sort((a,b)=>Number(a.kind==='exhibition')-Number(b.kind==='exhibition')||
        (a.startDate+(a.startTime||'')).localeCompare(b.startDate+(b.startTime||''))||a.title.localeCompare(b.title));
    return wrap(`<div class="event-calendar">
      <div class="event-heading"><h1>What’s On in ${cityNames[city]}</h1>
        <div class="event-actions">${link('/discover?city='+city+'&tab=events','Swipe events','button secondary')}
        ${link('/submit-event?city='+city,'Submit an event','button secondary')}
        ${editorial.issueList?.length?link('/weekly','Weekly roundup'):''}</div></div>
      <nav class="tabs" aria-label="Calendar city">${Object.entries(cityNames).map(([key,label])=>
        `<a href="/${key}/whats-on${suffix(day,until)}" ${city===key?'aria-current="page" class="active"':''}>${label}</a>`).join('')}</nav>
      <div class="event-controls"><nav class="event-actions" aria-label="Calendar dates">${presets.map(([title,start,end])=>
        `<a class="button secondary" href="${home}${suffix(start,end)}" ${start===day&&end===until?'aria-current="true"':''}>${title}</a>`).join('')}</nav>
        <button type="button" hidden class="button secondary event-range" aria-controls="date-range" aria-expanded="${Boolean(day&&!presets.some(([,start,end])=>start===day&&end===until))}">Choose dates</button>
        <form method="get" action="${home}" class="event-dates" id="date-range">
          <label>From<input type="date" name="day" value="${day}" min="${today}" max="${last}" required></label>
          <label>Through (optional)<input type="date" name="until" value="${until===day?'':until}" min="${day||today}" max="${last}"></label>
          <button class="button" type="submit">Show dates</button>
        </form></div>
      <p class="event-meta">${day?esc(dateLabel({startDate:day,endDate:until}))+' · ':''}${rows.length} ${rows.length===1?'listing':'listings'} · Mountain Time</p>
      ${calendarListings(rows,day||today)}
      ${rows.length?'':`<div class="editorial-empty"><p>${day?'No listings for those dates.':'No upcoming listings in '+cityNames[city]+' yet.'}</p>
        ${day?link(home,'See all upcoming dates'):link('/'+city+'/experiences','Explore '+cityNames[city])}</div>`}
      </div>`);
  }
  function detail(city,row,editorial,query) {
    const related=row.relatedId ? editorial.all?.find(item=>item.id===row.relatedId) : null;
    const openings=(editorial.upcoming||editorial.week||[]).filter(item=>item.relatedId===row.id);
    const today=editorial.day||todayInNM();
    const day=query.get('day');
    const when=valid(day)&&day>=today&&day<=row.endDate?day:today;
    return wrap(`<div class="event-detail">${breadcrumb(city,'/'+city+'/whats-on','What’s On')}
      <div class="place-detail-hero">${editorialImage(row,{detail:true})}
      <div class="event-copy"><span class="eyebrow">${kinds[row.kind]||'Event'}</span>
      <h1>${esc(row.title)}</h1>
      ${statusLabel(row)?`<p class="editorial-status">${esc(statusLabel(row))}</p>`:''}
      <p>${esc(row.summary)}</p>
      <dl class="event-facts">
        <div><dt>When</dt><dd>${esc(dateLabel(row))}<br>${esc(hoursLabel(row))} · Mountain Time</dd></div>
        <div><dt>Where</dt><dd>${esc(row.venue)}${row.address?'<br>'+esc(row.address):''}</dd></div>
        <div><dt>Admission</dt><dd>${esc(row.admission||'Check admission with the venue')}</dd></div>
      </dl>
      ${related ? `<p>Exhibition ${link(href(related),related.title)}</p>` : ''}
      ${openings.map(event=>`<p>Opening ${link(href(event),event.title)} · ${esc(dateLabel(event))} · ${esc(hoursLabel(event))}</p>`).join('')}
      ${row.artistSlug ? `<p>${link('/'+city+'/artists/'+row.artistSlug,'Artist profile')}</p>` : ''}
      <div class="event-actions">${row.source?link(row.source,'Official event page','button',{newTab:true}):''}
        ${available(row)?plan(row,when)+eventSave(row,true):''}</div>
      <div class="event-actions">${row.address?link('https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(row.venue+', '+row.address),'Directions','text-link',{newTab:true}):''}
        <button class="text-link" type="button" data-share>Copy link</button><span aria-live="polite" data-share-status></span></div>
      </div></div></div>`);
  }
  function weekly(editorial, edition=false) {
    const issue=editorial.issue;
    const body=edition && issue ? `<article class="weekly-article"><p class="calendar-date">${esc(dateText(issue.date))}</p>
      ${Object.entries(cityNames).map(([city,name])=>{
        const rows=issue.events.filter(row=>row.city===city);
        return rows.length ? '<h2>'+name+'</h2>'+rows.map(row=>card(row)).join('') : '';
      }).join('')}${issue.artist ? `<h2>Artist story</h2><div class="weekly-story">${editorialImage(issue.artist, { portrait: true })}
      <h3>${esc(issue.artist.title)}</h3><p>${esc(issue.artist.summary)}</p>${link('/'+issue.artist.city+'/artists/'+issue.artist.slug,'Meet the artist')}</div>` : ''}
      ${issue.sponsor ? `<aside class="weekly-sponsor"><p class="eyebrow">PAID SPONSORSHIP</p><h3>${esc(issue.sponsor.title)}</h3>
      ${editorialImage(issue.sponsor)}<p>${esc(issue.sponsor.summary)}</p>${link(issue.sponsor.destination,'Visit the sponsor')}</aside>` : ''}</article>` :
      editorial.issueList?.length ? `<ul class="weekly-article">${editorial.issueList.map(row=>`<li>${link('/weekly/'+row.issue_date,'Week of '+dateText(row.issue_date))}</li>`).join('')}</ul>` :
      '<p>The first roundup will appear here when it’s published.</p>';
    return wrap(`${lead('taos','ArtSouthwest Weekly','Exhibitions, openings and artists in Taos and Santa Fe.')}${body}
      <div class="listing-actions">${editorial.signup ? link(editorial.signup,'Subscribe to the roundup','button') : ''}
      ${editorial.sponsorEnabled ? link('/advertise','Advertise in the roundup') : ''}</div>`);
  }
  const field=(label,name,options='')=>`<label>${label}<input name="${name}" ${options}></label>`;
  const paragraph=(label,name,max)=>`<label>${label}<textarea name="${name}" rows="4" required maxlength="${max}"></textarea></label>`;
  const upload=(label,fieldId)=>`<label>${label}<input name="image" type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="${fieldId}" required></label>
    <p id="${fieldId}">Use JPEG, PNG or WebP. Each image needs at least 1,080 pixels on its longest side. The limits are 12 MB and 52 megapixels per image.</p>`;
  const imageInfo=`${field('What does the image show?','imageAlt','maxlength="180" required')}
    ${field('Image credit (optional)','imageCredit','maxlength="180"')}
    <label class="editorial-check"><input name="imageRights" type="checkbox" required> I have permission to share this image for publication.</label>`;
  const submit=`<div hidden>${field('Website','website','tabindex="-1" autocomplete="off"')}</div>
    <noscript><p>Enable JavaScript to upload a photo and submit this form.</p></noscript>
    <button class="button" type="submit">Submit for review</button>
    <p data-editorial-result role="status" tabindex="-1"></p><ul data-editorial-errors></ul><div data-editorial-receipt></div>`;
  function eventForm(editorial,query) {
    const city=query.get('city')==='santa-fe'?'santa-fe':'taos';
    const today=editorial.day||todayInNM();
    const last=editorial.through||shift(today,366);
    return wrap(`<div class="event-submit">
      ${breadcrumb(city,'/'+city+'/whats-on','What’s On')}
      <h1>Submit an event</h1>
      <p>Invite visitors to an opening, exhibition or gathering. A curator reviews your listing before it appears in What’s On.</p>
      <form class="editorial-form event-form" data-editorial-form="calendar" method="post" action="/api/editorial/submissions/calendar" enctype="multipart/form-data">
        <div class="event-form-column">
          <section><h2>Event details</h2>
            ${field('Title','title','required maxlength="130"')}
            <label>Listing type<select name="kind" data-event-kind required><option value="event">Event</option><option value="opening">Opening</option><option value="exhibition">Exhibition</option></select></label>
            <div data-opening hidden>${field('Related exhibition (optional)','relatedTitle','maxlength="130" disabled')}</div>
            ${paragraph('Short description','summary',900)}
            ${field('Official event page','source','type="url" required maxlength="480" placeholder="https://"')}
          </section>
          <section><h2>When &amp; where</h2>
            <p>Use local Mountain Time. For a one-day event, the dates should match.</p>
            <div class="editorial-fields">
              ${field('Start date','startDate','type="date" required max="'+last+'"')}
              ${field('End date','endDate','type="date" required min="'+today+'"')}
            </div>
            <div class="editorial-fields" data-timed>
              ${field('Start time','startTime','type="time" required')}
              ${field('End time','endTime','type="time" required')}
            </div>
            <div data-exhibition hidden>${field('Exhibition hours','hours','disabled maxlength="160" placeholder="Tuesday to Sunday, 10 a.m. to 5 p.m."')}</div>
            <div class="editorial-fields">
              <label>City<select name="city" required>${Object.entries(cityNames).map(([key,label])=>`<option value="${key}" ${city===key?'selected':''}>${label}</option>`).join('')}</select></label>
              ${field('Venue','venue','required maxlength="140"')}
            </div>
            ${field('Street address','address','required maxlength="220" autocomplete="off"')}
            ${field('Admission','admission','required maxlength="150" placeholder="Free, $15, or a range of ticket prices"')}
          </section>
          <section><h2>Organizer</h2>
            <div class="editorial-fields">
              ${field('Organizer name','organizer','required maxlength="140"')}
              ${field('Contact email','contact','type="email" required maxlength="254" autocomplete="email"')}
            </div>
            <p>Only the review team sees your email address.</p>
          </section>
        </div>
        <div class="event-form-column">
          <section><h2>Event image</h2>
            ${upload('Choose an image','event-image-guide')}
            <p data-image-status role="status"></p>
            <button type="button" class="button secondary" data-image-remove hidden>Remove image</button>
            ${imageInfo}
          </section>
          <section class="event-check"><h2>Listing preview</h2>
            <div class="event-sample">
              <img data-image-preview hidden alt="">
              <p data-image-placeholder>Your image will appear here.</p>
              <p class="calendar-date" data-preview-date></p>
              <h3 data-preview-title>Event title</h3>
              <p data-preview-when></p>
              <p data-preview-where></p>
              <p data-preview-summary></p>
              <small data-preview-credit></small>
            </div>
            ${submit}
          </section>
        </div>
      </form>
    </div>`);
  }
  function submission(category,editorial,query=new URLSearchParams()) {
    if(category==='calendar') return eventForm(editorial,query);
    if(!editorial.sponsorEnabled) return wrap(lead('taos','Advertising','Sponsorship submissions are currently closed.'));
    return wrap(`${lead('taos','Advertise in ArtSouthwest Weekly','One sponsor per issue. The price is '+nicePrice(editorial.sponsorPrice)+' after creative approval.')}
      <form class="editorial-form" data-editorial-form="sponsor" method="post" action="/api/editorial/submissions/sponsor" enctype="multipart/form-data">
        <div class="editorial-fields">${field('Headline','title','required maxlength="85"')}
          ${field('Contact email','contact','type="email" required maxlength="254" autocomplete="email"')}
          ${field('Organization','organization','required maxlength="120"')}
          ${field('Thursday issue date','issueDate','type="date" required')}
          ${field('Link for readers','destination','type="url" required maxlength="480"')}</div>
        ${paragraph('Ad copy','summary',250)}
        <p>Your contact email goes to the review team.</p>
        ${upload('Image','sponsor-image-guide')}${imageInfo}${submit}
      </form>`);
  }
  function sponsorshipStatus() {
    return wrap(`${lead('taos','Sponsorship Status','Keep this private link to return to your submission.')}
      <div class="editorial-form" data-sponsor-status><p role="status">Checking your submission.</p></div>`);
  }
  function signupSection(editorial) {
    return `<section class="newsletter-band full-section inset" aria-labelledby="newsletter-title">
      <div><h2 id="newsletter-title">Secrets of the Southwest</h2>
      <p>Openings worth slipping away for. Studios you’d walk right past. One note a week from the Taos and Santa Fe art scene.</p></div>
      ${editorial?.newsletterSignup ? `<form data-newsletter-signup><label for="newsletter-email">Email address</label>
      <div class="newsletter-fields"><input id="newsletter-email" name="email" type="email" autocomplete="email" required maxlength="254" placeholder="you@example.com">
      <button class="button" type="submit">Sign me up</button></div><div hidden><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>
      <small>Confirm by email. Unsubscribe anytime.</small><p role="status" data-newsletter-status></p>
      <noscript><p>Enable JavaScript to sign up.</p></noscript></form>` :
      editorial?.signup ? link(editorial.signup,'Sign up for the weekly note','button') : '<p class="newsletter-pending">Signups open soon.</p>'}</section>`;
  }
  return { cityFeature,calendar,detail,weekly,submission,sponsorshipStatus,signupSection };
}

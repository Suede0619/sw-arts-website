const labels={private:'Private',public:'Public',sale:'For sale in the test marketplace'};
const steps={open:'Open',countered:'Countered',agreed:'Agreed',paid:'Test payment marked sent',complete:'Complete',declined:'Declined',withdrawn:'Withdrawn'};
const priceInCents=value=>value ? Math.round(Number(value)*100) : null;

export function collections(ui, state) {
  const {el,button,field,choices,labeled,link,open,dialog,view,heading,image,announce,request,money,indexed,details,store,read,openStripe}=ui;
  let market={mine:[],others:[],offers:[]}, loaded, pending, section='Overview', filter='All';
  if (location.hash === '#saved') section = 'Saved';
  if (['#stripe-success','#stripe-canceled'].includes(location.hash)) section='Purchases';
  let demoPurchases=read('asw-visit-demo-purchases',[]);
  const badge=document.querySelector('[data-visit-count]');

  function card(item,openCard) {
    const article=el('article',null,'visit-card');
    const photo=image(item);if(photo)article.append(photo);
    const info=el('div');
    info.append(el('h3',item.title),el('p',[item.artist||item.area,labels[item.visibility],money(item.price)].filter(Boolean).join(' · ')),
      button('Open '+item.title,openCard));
    article.append(info);
    return article;
  }
  function cards(items,action,empty) {
    if (!items.length) return el('p',empty,'visit-muted');
    const list=el('div',null,'visit-card-list');
    for(const item of items)list.append(card(item,()=>action(item)));
    return list;
  }
  function preview(item) {
    return {...item,image:item.photoIds?.[0] ? '/api/visit-app/photos/'+item.photoIds[0] : item.image,
      alt:item.alt||item.title};
  }
  function apiWrite(path,payload,method='POST') {return request('/visit-app'+path,{method,payload});}
  async function load(force=false) {
    const account=state.session().user?.id;
    if(!account||(!force&&loaded===account))return;
    if(pending&&!force)return pending;
    pending=Promise.all([request('/visit-app/works'),request('/visit-app/offers')]).then(([rows,offers])=>{
      if(state.session().user?.id!==account)return;
      market={ ...rows, offers };loaded=account;
      const turns=offers.filter(offer=>offer.turn&&!['complete','declined','withdrawn'].includes(offer.state)).length;
      badge.hidden=!turns;badge.textContent=turns+' your turn';
    }).finally(()=>{pending=null;});
    return pending;
  }
  function reset() {market={mine:[],others:[],offers:[]};loaded=null;badge.hidden=true;badge.textContent='';}
  function demoCheckout(item) {
    if (!item.demo || !state.session().demo) return;
    const box=el('div');
    box.append(el('p',item.title+' · '+money(item.price)),el('p','This demo adds a fictional artwork to your collection. No payment is collected.'));
    const buy=button('Add demo purchase',()=>{
      if(!demoPurchases.some(row=>row.id===item.id)) {
        const next=[{id:item.id,amount:item.price,date:new Date().toISOString().slice(0,10)},...demoPurchases];
        if (!store('asw-visit-demo-purchases',next)) {
          box.append(el('p','This browser couldn’t save the demo purchase.'));
          return;
        }
        demoPurchases=next;
      }
      dialog.close();announce('Demo purchase added to My Collection.');state.refresh();
    },'button');
    box.append(buy);open('Demo checkout',box);
  }
  function savedPlans() {
    const block=el('section');
    block.append(el('h2','Saved itineraries'));
    const plans=state.plans();
    if (!plans.length) block.append(el('p','Name and save an itinerary from Plan.'));
    for (const plan of plans) {
      const row=el('article',null,'visit-panel');
      const actions=el('div',null,'visit-actions');
      actions.append(button('Open plan',()=>state.openPlan(plan)),button('Remove plan',async()=>{try {await state.removePlan(plan.id);draw();}catch(error){announce(error.message);}}));
      row.append(el('h3',plan.name),el('p',plan.input?.date||''),actions);block.append(row);
    }
    return block;
  }
  async function upload(files) {
    const ids=[];
    for(const file of files) {
      const result=await request('/visit-app/photos',{method:'POST',raw:file});
      ids.push(result.id);
    }
    return ids;
  }
  function editWork(existing, {after}={}) {
    const form=el('form');
    const item=existing||{};
    const visible=choices('visibility',Object.entries(labels),item.visibility||'private');
    const photos=field('input','photos',undefined,{type:'file',accept:'image/jpeg,image/png,image/webp',multiple:''});
    const clearance=field('input','clearance',undefined,{type:'checkbox'});clearance.checked=Boolean(item.clearance);
    const note=el('p',null,'visit-dialog-notice');note.setAttribute('role','status');
    const id=item.id||crypto.randomUUID();
    let photoIds=[...(item.photoIds||[])];
    const existingPhotos=el('div',null,'visit-actions');
    function showPhotos() {
      existingPhotos.replaceChildren(...photoIds.map((asset,index)=>button('Remove photo '+(index+1),()=>{
        photoIds=photoIds.filter(id=>id!==asset);showPhotos();
      })));
    }
    showPhotos();
    form.append(labeled('Title',field('input','title',item.title,{required:'',maxlength:'120'})),
      labeled('Artist',field('input','artist',item.artist,{maxlength:'120'})),
      labeled('Medium',field('input','medium',item.medium,{maxlength:'120'})),
      labeled('Dimensions',field('input','size',item.size,{maxlength:'120'})),
      labeled('Year',field('input','year',item.year,{maxlength:'12'})),
      labeled('Private notes',field('textarea','notes',item.notes,{maxlength:'1000'})),labeled('Visibility',visible),
      labeled('Listing price (USD)',field('input','price',item.price ? (item.price/100).toFixed(2) : '',{type:'number',min:'1',max:'100000',step:'.01'})),
      labeled('Artwork photos',photos),existingPhotos,labeled('Photo description',field('input','alt',item.alt,{maxlength:'120'})),
      labeled('I have permission to publish the work and its photos',clearance),
      el('p','Use JPEG, PNG or WebP images at least 1,080 pixels on the longest side. Test listings use sandbox payments.','visit-muted'));
    const save=el('button','Save artwork','button'); form.append(save,note);
    form.addEventListener('submit',async event=>{
      event.preventDefault();save.disabled=true;
      try {
        if(photoIds.length+photos.files.length>8)throw new Error('Choose up to eight photos.');
        if(photos.files.length){note.textContent='Uploading photos…';photoIds.push(...await upload(photos.files));photos.value='';showPhotos();}
        const fields=Object.fromEntries(new FormData(form));
        const { title,artist,medium,size,year,notes,visibility,price,alt }=fields;
        await apiWrite('/works/'+id,{title,artist,medium,size,year,notes,visibility,price:priceInCents(price),alt,photoIds,clearance:clearance.checked},'PUT');
        await load(true);dialog.close();state.refresh();announce('Artwork saved.');after?.(id);
      } catch(error) {note.textContent=error.message;}
      finally {save.disabled=false;}
    });
    open(item.id?'Edit artwork':'Add artwork',form);
  }
  function own(item) {
    const block=el('div');const photo=image(preview(item),'visit-detail-image');if(photo)block.append(photo);
    block.append(el('p',[item.artist,item.medium,item.size,item.year].filter(Boolean).join(' · ')),
      el('p',labels[item.visibility]),el('p',item.notes),button('Edit artwork',()=>editWork(item),'button'));
    open(item.title,block);
  }
  function offerForm(item) {
    const box=el('form');
    const amount=field('input','amount','',{type:'number',min:'1',max:'100000',step:'.01'});
    const message=field('textarea','message','',{required:'',maxlength:'1000'});
    const report=el('p');report.setAttribute('role','status');
    const go=el('button','Start conversation','button');
    const id=crypto.randomUUID();
    box.append(el('p','This is a test listing. Use a sandbox payment link for any payment rehearsal.'),
      labeled('Test offer (USD, optional)',amount),labeled('Message',message),go,report);
    box.addEventListener('submit',async event=>{
      event.preventDefault();go.disabled=true;
      try {
        const result=await apiWrite('/offers',{id,workId:item.id,message:message.value, ...(amount.value?{amount:priceInCents(amount.value)}:{})});
        await load(true);
        const found=market.offers.find(entry=>entry.id===result.id);
        if(found)await thread(found);else dialog.close();
        state.refresh();
      }catch(error){report.textContent=error.message;}
      finally{go.disabled=false;}
    });
    open('Offer for '+item.title,box);
  }
  function other(item) {
    const block=el('div');const photo=image(preview(item),'visit-detail-image');if(photo)block.append(photo);
    block.append(el('p',[item.artist,item.medium,item.size].filter(Boolean).join(' · ')));
    if(item.visibility==='sale')block.append(el('p','Test listing · '+money(item.price)),button('Make an offer or message',()=>offerForm(item),'button'));
    open(item.title,block);
  }
  async function thread(offer) {
    const box=el('div');
    box.append(el('p',steps[offer.state]+(offer.turn?' · Your turn':'')+' '+money(offer.amount||null)));
    const messages=await request('/visit-app/offers/'+offer.id+'/messages').catch(error=>[{message:error.message}]);
    for(const item of messages) box.append(el('p',(item.mine?'You: ':'')+item.message,'visit-message'));
    const form=el('form');
    const message=field('textarea','message','',{maxlength:'1000'});
    const amount=field('input','amount','',{type:'number',min:'1',max:'100000',step:'.01'});
    const url=field('input','url','',{type:'url',maxlength:'500'});
    const report=el('p');report.setAttribute('role','status');
    const buttons=el('div',null,'visit-actions');
    async function action(actionName) {
      for(const control of buttons.querySelectorAll('button'))control.disabled=true;
      try {
        await apiWrite('/offers/'+offer.id+'/actions',{id:crypto.randomUUID(),action:actionName,
          ...(message.value.trim()?{message:message.value}:{}),...(amount.value?{amount:priceInCents(amount.value)}:{}),...(url.value?{url:url.value}:{})});
        await load(true);await thread(market.offers.find(row=>row.id===offer.id)||offer);state.refresh();
      }catch(error){report.textContent=error.message;}
      finally{for(const control of buttons.querySelectorAll('button'))control.disabled=false;}
    }
    form.append(labeled('Message',message));
    buttons.append(button('Send message',()=>action('message')));
    if(['open','countered'].includes(offer.state)) {
      if (offer.turn) {
        form.append(labeled('Counteroffer (USD)',amount));
        buttons.append(button('Counter',()=>action('counter')));
        if(offer.amount)buttons.append(button('Accept',()=>action('accept'),'button'));
      }
      const choice=offer.role==='seller'?'decline':'withdraw';
      buttons.append(button(choice==='decline'?'Decline':'Withdraw',()=>action(choice)));
    }
    if(offer.state==='agreed') {
      if(offer.role==='seller') {
        form.append(labeled('Stripe, Square or PayPal sandbox link',url));buttons.append(button('Set test payment link',()=>action('link')));
      } else if(offer.paymentUrl) {
        buttons.append(link('Open sandbox payment',offer.paymentUrl,'text-link'),button('Mark test payment sent',()=>action('paid')));
      }
      buttons.append(button('Withdraw',()=>action('withdraw')));
    }
    if(offer.state==='paid'&&offer.role==='seller')buttons.append(button('Confirm test payment received',()=>action('received'),'button'));
    form.addEventListener('submit',event=>{event.preventDefault();action('message');});
    form.append(buttons,report);box.append(form);open(offer.title,box);
  }
  async function studio() {
    const current=await request('/visit-app/studio');
    const form=el('form');
    const selected=new Set(current?.workIds||[]);
    let portrait=current?.portrait||null;
    const studioOpen=field('input','open',undefined,{type:'checkbox'});studioOpen.checked=Boolean(current?.open);
    const notice=el('p','Save your studio page as a private draft. Submit public artist and artwork details through artist intake.','visit-muted');
    const report=el('p'); report.setAttribute('role','status');
    form.append(notice,labeled('Artist name',field('input','name',current?.name,{required:'',maxlength:'120'})),
      labeled('Practice',field('input','practice',current?.practice,{maxlength:'120'})),
      labeled('City or area',field('input','area',current?.area,{maxlength:'120'})),
      labeled('Visiting hours or appointment notes',field('input','visitingHours',current?.visitingHours,{maxlength:'120'})),
      labeled('Open for planned studio visits',studioOpen),labeled('Bio',field('textarea','bio',current?.bio,{maxlength:'1500'})),
      labeled('Website',field('input','website',current?.website,{type:'url'})),
      labeled('Gallery names, one per line',field('textarea','galleries',current?.galleries?.map(row=>row.name).join('\n'),{maxlength:'1400'})),
      labeled('Profile photo',field('input','portrait',undefined,{type:'file',accept:'image/jpeg,image/png,image/webp'})));
    const art=el('fieldset');art.append(el('legend','Artwork on this studio draft'));
    for(const item of market.mine) {
      const check=field('input','item',undefined,{type:'checkbox'});check.checked=selected.has(item.id);
      check.addEventListener('change',()=>{if(check.checked)selected.add(item.id);else selected.delete(item.id);});
      const actions=el('div',null,'visit-actions');
      actions.append(labeled(item.title,check),button('Edit or price',()=>editWork(item,{after:()=>studio().catch(error=>announce(error.message))})));
      art.append(actions);
    }
    const preview=button('Preview studio page',()=>{
      const profile=el('div');
      if (portrait) { const photo=image({title:form.elements.name.value,image:'/api/visit-app/photos/'+portrait},'visit-detail-image');if(photo)profile.append(photo); }
      profile.append(el('h3',form.elements.name.value||'Your studio'),el('p',form.elements.practice.value),
        el('p',form.elements.area.value),el('p',form.elements.bio.value),el('p',form.elements.visitingHours.value));
      const names=form.elements.galleries.value.split('\n').map(name=>name.trim()).filter(Boolean);
      if(names.length)profile.append(el('p','Galleries: '+names.join(', ')));
      profile.append(cards(market.mine.filter(item=>selected.has(item.id)).map(previewWork=>({...previewWork,image:previewWork.photoIds?.[0]?'/api/visit-app/photos/'+previewWork.photoIds[0]:null})),
        item=>own(item),'Select artwork to show on your draft.'));
      profile.append(button('Back to editor',()=>open('Artist Studio',form)));
      open('Private studio preview',profile);
    });
    const next=link('Open artist intake','https://artist.artsouthwest.com/?campaign=taos-artists','text-link');
    const save=el('button','Save private studio draft','button');
    form.append(art,save,preview,next,report);
    form.addEventListener('submit',async event=>{
      event.preventDefault();save.disabled=true;
      try {
        const fields=new FormData(form);const photo=form.elements.portrait.files[0];
        if (photo) { [portrait]=await upload([photo]);form.elements.portrait.value=''; }
        const values=Object.fromEntries([...fields].filter(([key])=>!['portrait','item'].includes(key)));
        await apiWrite('/studio',{...values,open:studioOpen.checked,portrait,workIds:[...selected],galleries:values.galleries.split('\n').map(name=>name.trim()).filter(Boolean).map(name=>({name,note:''}))},'PUT');
        report.textContent='Your private draft is saved.';
      }catch(error){report.textContent=error.message;}
      finally{save.disabled=false;}
    });
    open('Artist Studio',form);
  }
  async function stripeSeller() {
    const box=el('div');
    const message=el('p','Checking your Stripe sandbox account…');
    message.setAttribute('role','status');
    box.append(el('p','Use the verified email from your artist intake. Stripe Sandbox uses test data.'),message);
    open('Stripe sandbox for artists',box);
    try {
      const result=await request('/visit-app/art-stripe/status');
      message.textContent={not_started:'Start onboarding to accept test payments.',needs_information:'Finish updating your test account in Stripe.',ready:'Ready to accept test payments.'}[result.state];
      if (result.state!=='ready') {
        const go=button('Continue to Stripe sandbox',async ()=>{
          go.disabled=true;
          try {
            const next=await apiWrite('/art-stripe/onboard',{});
            openStripe(next.url,'connect.stripe.com');
          } catch(error) {
            message.textContent=error.message;
            go.disabled=false;
          }
        },'button');
        box.append(go);
      }
    } catch(error) { message.textContent=error.message; }
  }
  async function stripeOrders(panel) {
    try {
      const rows=await request('/visit-app/art-stripe/orders');
      const orderLabel={reserved:'Awaiting payment',paid:'Paid in sandbox',expired:'Expired'};
      panel.replaceChildren(el('h3','Stripe sandbox orders'));
      if (!rows.length) panel.append(el('p','No Stripe sandbox orders yet.'));
      for(const row of rows) {
        const paid=row.state==='paid';
        const amount=paid ? money(row.total) || 'Total unavailable' : money(row.amount);
        panel.append(el('p',row.title+' · '+amount+' · '+orderLabel[row.state],'visit-panel'));
        if(paid) panel.append(el('p','Artwork '+money(row.amount)+' · Tax '+(money(row.tax)||'unavailable'),'visit-muted'));
      }
    } catch(error) { panel.replaceChildren(el('p',error.message)); }
  }
  function draw({showSaved=false}={}) {
    if (showSaved) section='Saved';
    heading('My Collection','Saved art, places, plans and artwork you own.');
    if(state.session().user && loaded!==state.session().user.id) {
      view.append(el('p','Loading your collection…','visit-muted'));
      load().then(()=>{if(loaded)state.refresh();}).catch(error=>announce(error.message));return;
    }
    const choicesBar=el('nav',null,'visit-actions');choicesBar.setAttribute('aria-label','Collection sections');
    for(const name of ['Overview','Saved','Other collectors','Offers','Purchases']) {
      const count=name==='Offers'?market.offers.filter(row=>row.turn&&!['complete','declined','withdrawn'].includes(row.state)).length:0;
      const toggle=button(name+(count?' ('+count+')':''),()=>{section=name;draw();view.querySelector('[aria-pressed=true]')?.focus();});
      toggle.setAttribute('aria-pressed',String(section===name));choicesBar.append(toggle);
    }
    view.append(choicesBar);
    const saved=Object.keys(state.decisions()).filter(id=>state.decisions()[id]==='saved').map(id=>indexed.get(id)).filter(Boolean);
    if(section==='Saved') {
      view.append(savedPlans(),el('h2','Saved art, events and places'));
      const panel=el('div');
      for(const item of saved) {
        const actions=el('div',null,'visit-actions');
        actions.append(button(item.title,()=>open(item.title,details(item))),button('Remove',()=>state.removeChoice(item.id)));
        panel.append(actions);
      }
      view.append(panel.childElementCount?panel:el('p','Save a card in Now or Art to find it here.'));
      return;
    }
    if(section==='Purchases') {
      view.append(el('h2','Purchase history'));
      const demo = state.session().demo ? demoPurchases : [];
      const purchases=[...demo.map(item=>[indexed.get(item.id)?.title,item.amount,'Demo purchase · '+item.date]),
        ...market.offers.filter(row=>row.state==='complete'&&row.role==='buyer').map(row=>[row.title,row.amount,'Completed test purchase'])];
      for(const [title,amount,label] of purchases)view.append(el('p',[title,money(amount),label].filter(Boolean).join(' · '),'visit-panel'));
      if(state.session().artStripe && state.session().user) {
        const panel=el('section');
        panel.append(el('p','Checking your Stripe sandbox orders…'));
        view.append(panel);
        stripeOrders(panel);
      } else if(!purchases.length) view.append(el('p','No purchases yet.'));
      return;
    }
    if(section==='Other collectors'||section==='Offers') {
      if(!state.session().user){
        if(section==='Other collectors'&&state.session().demo) {
          const examples=[{id:'demo-collector-1',title:'Mesa circle',artist:'Demo collector Rowan',visibility:'public',image:'/assets/abstract-study-card.webp'},
            {id:'demo-collector-2',title:'Vessel study',artist:'Demo collector Lark',visibility:'sale',price:18000,image:'/assets/ceramic-study-card.webp'}];
          view.append(cards(examples,item=>{
            const box=el('div');box.append(el('p','Fictional collector listing. Sign in to exchange offers on the test marketplace.'));
            open(item.title,box);
          },''));
        }
        view.append(el('p','Sign in to view other collectors’ works and offers.'),button('Sign in',state.signIn,'button'));return;
      }
      const refresh=button('Refresh',async event=>{event.currentTarget.disabled=true;try{await load(true);draw();}catch(error){announce(error.message);}});
      view.append(refresh);
      if(section==='Other collectors') {
        view.append(cards(market.others.map(preview),other,'No other collectors have shared artwork.'));
      } else {
        for(const row of market.offers) view.append(el('p',steps[row.state]+(row.turn?' · Your turn':'')),
          button('Open offer for '+row.title,()=>thread(row).catch(error=>announce(error.message))));
        if(!market.offers.length)view.append(el('p','No offers or messages yet.'));
      }
      return;
    }
    const demoOwned=state.session().demo?demoPurchases.map(row=>indexed.get(row.id)).filter(Boolean):[];
    view.append(el('p',market.mine.length+demoOwned.length+' owned · '+saved.length+' saved · '+state.plans().length+' itineraries','visit-muted'));
    const actions=el('div',null,'visit-actions');
    if(state.session().user) actions.append(button('Add artwork',()=>editWork(),'button'),button('Artist Studio',()=>studio().catch(error=>announce(error.message))));
    else actions.append(button('Sign in to sync or upload',state.signIn));
    if(state.session().artStripe && state.session().user) actions.append(button('Stripe sandbox for artists',stripeSeller));
    view.append(actions);
    const filters=choices('filter',[['All','All owned works'],['private','Private'],['public','Public'],['sale','For sale']],filter);
    filters.addEventListener('change',()=>{filter=filters.value;draw();view.querySelector('select[name=filter]')?.focus();});
    view.append(labeled('Filter collection',filters),
      cards(market.mine.filter(item=>filter==='All'||item.visibility===filter).map(preview),own,'No artwork matches this filter.'));
    if(demoOwned.length)view.append(el('h2','Demo purchases'),cards(demoOwned,item=>open(item.title,details(item)),''));
  }
  return {draw,reset,demoCheckout};
}

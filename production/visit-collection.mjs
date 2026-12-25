const labels={private:'Private',public:'Public',sale:'For sale in the test marketplace'};
const steps={open:'Open',countered:'Countered',agreed:'Agreed',paid:'Test payment marked sent',complete:'Complete',declined:'Declined',withdrawn:'Withdrawn'};
const priceInCents=value=>value ? Math.round(Number(value)*100) : null;

export function collections(ui, state) {
  const {el,button,field,choices,labeled,link,open,dialog,view,heading,image,announce,request,money,indexed,details,store,read}=ui;
  let onlyFollowing=false;
  let market={mine:[],others:[],offers:[]}, loaded, pending, section='My art', filter='All';
  if (['#stripe-success','#stripe-canceled'].includes(location.hash)) section='Purchases';
  let demoPurchases=read('asw-visit-demo-purchases',[]);

  function card(item,openCard) {
    const article=el('article',null,'visit-card');
    const photo=image(item);if(photo)article.append(photo);
    const info=el('div');
    info.append(el('h3',item.title),el('p',[item.artist||item.area,labels[item.visibility],money(item.price)].filter(Boolean).join(' · ')),
      button('Open '+item.title,openCard));
    if(item.collector) {
      const following=state.following().includes(item.collector);
      info.append(el('p','Collector '+item.collector.slice(0,6).toUpperCase(),'visit-muted'),
        button(following?'Unfollow':'Follow collector',async()=>{
          try {
            await state.apply({follow:[item.collector,!following]});state.refresh();
          }catch(error){announce(error.message);}
        }));
    }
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
    const task=Promise.all([request('/visit-app/works'),request('/visit-app/offers')]).then(([rows,offers])=>{
      if(pending!==task || state.session().user?.id!==account)return;
      market={ ...rows, offers };loaded=account;
    }).finally(()=>{if(pending===task)pending=null;});
    pending=task;
    return task;
  }
  function reset() {onlyFollowing=false;section='My art';filter='All';market={mine:[],others:[],offers:[]};loaded=pending=null;}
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
  function editWork(existing) {
    const form=el('form',null,'collection-editor');
    const item=existing||{};
    const visible=choices('visibility',Object.entries(labels),item.visibility||'private');
    const photos=field('input','photos',undefined,{type:'file',accept:'image/jpeg,image/png,image/webp',multiple:''});
    const clearance=field('input','clearance',undefined,{type:'checkbox'});clearance.checked=Boolean(item.clearance);
    const note=el('p',null,'visit-dialog-notice');note.setAttribute('role','status');
    const id=item.id||crypto.randomUUID();
    let photoIds=[...(item.photoIds||[])];
    const existingPhotos=el('div',null,'visit-actions');
    const progress=el('progress');progress.max=100;progress.hidden=true;progress.setAttribute('aria-label','Upload progress');
    const save=el('button','Save artwork','button');
    function showPhotos() {
      existingPhotos.replaceChildren();
      photoIds.forEach((asset,index)=>{
        const card=el('div');
        card.append(image({image:'/api/visit-app/photos/'+asset,title:'Artwork photo '+(index+1)}),button('Remove photo '+(index+1),()=>{
          photoIds=photoIds.filter(id=>id!==asset);showPhotos();
        }));
        existingPhotos.append(card);
      });
    }
    function upload(file) {
      return new Promise((resolve,reject)=>{
        const xhr=new XMLHttpRequest();
        xhr.open('POST','/api/visit-app/photos');
        xhr.setRequestHeader('Content-Type','application/octet-stream');
        xhr.setRequestHeader('X-Intake-Request','1');
        xhr.responseType='json';xhr.timeout=55000;
        xhr.upload.onprogress=e=>{if(e.lengthComputable)progress.value=e.loaded*100/e.total;};
        xhr.onload=()=>xhr.status===201&&xhr.response?.id?resolve(xhr.response.id):reject(Error(xhr.response?.message||'Check this photo and try again.'));
        xhr.onerror=xhr.ontimeout=()=>reject(Error('Upload interrupted. Please retry.'));
        xhr.send(file);
      });
    }
    let files=[];
    const retry=button('Retry photo',send);retry.hidden=true;
    async function send(){
      retry.hidden=true;photos.disabled=save.disabled=true;
      try {
        while(files.length){
          const file=files[0];
          if(file.size>12*1024*1024)throw Error('Choose an image no larger than 12 MB.');
          if(!['image/jpeg','image/webp','image/png'].includes(file.type))throw Error('Choose a JPEG, PNG or WebP file.');
          progress.hidden=false;progress.value=0;note.textContent='Uploading '+file.name+'…';
          photoIds.push(await upload(file));files.shift();showPhotos();note.textContent='Photo uploaded.';
        }
      } catch(error){note.textContent=error.message;retry.hidden=false;}
      finally{progress.hidden=true;photos.disabled=save.disabled=false;}
    }
    photos.onchange=()=>{
      files=Array.from(photos.files);photos.value='';
      if(photoIds.length+files.length>8){files=[];note.textContent='Choose up to eight photos.';return;}
      send();
    };
    showPhotos();
    const media=el('section'),info=el('section');
    media.append(el('h3','Artwork photos'),el('p','JPEG, PNG or WebP · 1,080 pixels or more on the longest side · up to 12 MB and 52 megapixels per image.','visit-muted'),
      labeled('Choose photos',photos),progress,note,retry,existingPhotos,labeled('Photo description',field('input','alt',item.alt,{maxlength:'120'})));
    form.append(media,info);
    info.append(el('h3','Artwork details'),labeled('Title',field('input','title',item.title,{required:'',maxlength:'120'})),
      labeled('Artist',field('input','artist',item.artist,{maxlength:'120'})),
      labeled('Medium',field('input','medium',item.medium,{maxlength:'120'})),
      labeled('Dimensions',field('input','size',item.size,{maxlength:'120'})),
      labeled('Year',field('input','year',item.year,{maxlength:'12'})),
      el('h3','Private record'),
      labeled('Acquired',field('input','acquired',item.acquired,{type:'date'})),
      labeled('Purchased from',field('input','provenance',item.provenance,{maxlength:120})),
      labeled('Purchase price (USD)',field('input','cost',item.cost==null?'':(item.cost/100).toFixed(2),{type:'number',step:'.01',min:0,max:10000000})),
      labeled('Private notes',field('textarea','notes',item.notes,{maxlength:'1000'})));
    const price=labeled('Listing price (USD)',field('input','price',item.price ? (item.price/100).toFixed(2) : '',{type:'number',min:'1',max:'100000',step:'.01'}));
    const permission=labeled('I have permission to publish the work and its photos',clearance);
    const test=el('p','This listing accepts test offers and sandbox payments only.');
    visible.onchange=()=>{
      price.hidden=test.hidden=visible.value!=='sale';
      permission.hidden=visible.value==='private';
      clearance.required=!permission.hidden;
      price.querySelector('input').required=!price.hidden;
    };
    visible.onchange();
    media.append(el('h3','Sharing'),labeled('Visibility',visible),price,permission,test);
    const issue=el('p');issue.setAttribute('role','alert');info.append(save,issue);
    form.addEventListener('submit',async event=>{
      event.preventDefault();save.disabled=true;
      try {
        if(files.length)throw Error('Retry the upload or choose a different photo.');
        const {title,artist,medium,size,year,notes,visibility,price,alt,acquired,provenance,cost}=Object.fromEntries(new FormData(form));
        await apiWrite('/works/'+id,{title,artist,medium,size,year,notes,visibility,price:visibility==='sale'?priceInCents(price):null,
          alt,photoIds,clearance:visibility!=='private'&&clearance.checked,acquired,provenance,cost:priceInCents(cost)},'PUT');
        await load(true);dialog.close();state.refresh();announce('Artwork saved.');
      } catch(error) {issue.textContent=error.message;}
      finally {save.disabled=false;}
    });
    open(item.id?'Edit artwork':'Add artwork',form);
  }
  function own(item) {
    const block=el('div');const photo=image(preview(item),'visit-detail-image');if(photo)block.append(photo);
    block.append(el('p',[item.artist,item.medium,item.size,item.year].filter(Boolean).join(' · ')),
      el('p',labels[item.visibility]),el('p',[item.acquired,item.provenance,money(item.cost)].filter(Boolean).join(' · ')),el('p',item.notes),button('Edit artwork',()=>editWork(item),'button'));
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
        if(!box.isConnected || !dialog.open)return;
        if(found)await thread(found,box);else dialog.close();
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
  async function thread(offer,source) {
    const viewer=state.session().user?.id;
    const current=()=>viewer && viewer===state.session().user?.id && source.isConnected &&
      (dialog.contains(source)?dialog.open:!dialog.open);
    if(!current())return;
    const box=el('div');
    box.append(el('p',steps[offer.state]+(offer.turn?' · Your turn':'')+' '+money(offer.amount||null)));
    const messages=await request('/visit-app/offers/'+offer.id+'/messages').catch(error=>[{message:error.message}]);
    // A slow response must never reopen private messages after leaving the offer or signing out.
    if(!current())return;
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
        await load(true);await thread(market.offers.find(row=>row.id===offer.id)||offer,box);state.refresh();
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
  function draw() {
    heading('My Collection','Keep a private record of your art. Choose which pieces other collectors can see.');
    if(state.session().user && loaded!==state.session().user.id) {
      const loading=el('p','Loading your collection…','visit-muted');
      view.append(loading);
      load().then(()=>{if(loaded && loading.isConnected)state.refresh();}).catch(error=>{
        if(!loading.isConnected)return;
        loading.textContent=error.message;
        loading.setAttribute('role','alert');
        loading.after(button('Try again',state.refresh,'button secondary'));
      });
      return;
    }
    const choicesBar=el('nav',null,'visit-actions');choicesBar.setAttribute('aria-label','Collection sections');
    for(const name of ['My art','Other collectors','Offers','Purchases']) {
      const count=name==='Offers'?market.offers.filter(row=>row.turn&&!['complete','declined','withdrawn'].includes(row.state)).length:0;
      const toggle=button(name+(count?' ('+count+')':''),()=>{section=name;state.refresh();view.querySelector('[aria-pressed=true]')?.focus();});
      toggle.setAttribute('aria-pressed',String(section===name));choicesBar.append(toggle);
    }
    view.append(choicesBar);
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
        if(state.session().signInAvailable)view.append(el('p','Sign in to view other collectors’ works and offers.'),button('Sign in',state.signIn,'button'));
        else view.append(el('p','Collector sharing requires an account. Sign-in is unavailable on this site.'));
        return;
      }
      const refresh=button('Refresh',async()=>{
        refresh.disabled=true;
        try {
          await load(true);
          if(refresh.isConnected){announce('');state.refresh();}
        } catch(error){if(refresh.isConnected)announce(error.message);}
        finally {refresh.disabled=false;}
      });
      const controls=el('div',null,'visit-actions');
      controls.append(refresh);
      view.append(controls);
      if(section==='Other collectors') {
        const follow=button('Following',()=>{onlyFollowing=!onlyFollowing;state.refresh();});
        follow.setAttribute('aria-pressed',String(onlyFollowing));
        const items=market.others.filter(item=>!onlyFollowing||state.following().includes(item.collector));
        controls.append(follow);
        view.append(cards(items.map(preview),other,onlyFollowing?'No shared works from collectors you follow yet.':'No other collectors have shared artwork.'));
      } else {
        for(const row of market.offers) view.append(el('p',steps[row.state]+(row.turn?' · Your turn':'')),
          button('Open offer for '+row.title,event=>thread(row,event.currentTarget).catch(error=>announce(error.message))));
        if(!market.offers.length)view.append(el('p','No offers or messages yet.'));
      }
      return;
    }
    const demoOwned=state.session().demo?demoPurchases.map(row=>indexed.get(row.id)).filter(Boolean):[];
    const actions=el('div',null,'visit-actions collection-actions');
    if(state.session().user) actions.append(button('Add artwork',()=>editWork(),'button'));
    else if(state.session().signInAvailable)actions.append(button('Sign in to add artwork',state.signIn,'button'));
    else actions.append(el('p','Sign-in and private uploads are unavailable in this preview.'));
    view.append(actions);
    if (!market.mine.length && !demoOwned.length) {
      const intro=el('section',null,'patron-start patron-collection-start');
      const copy=el('div');
      copy.append(el('p','Your private archive','eyebrow'),el('h2','Keep the story behind each work'),
        el('p','Record the artist, materials and dimensions alongside a photo. Keep the purchase price, where you found it and your notes private.'),
        el('p','Share individual works with other collectors when you choose.'),actions);
      const illustration=el('div',null,'collection-illustration');
      illustration.append(image({image:'/assets/abstract-study-card.webp',title:'Fields of terracotta, cream and ultramarine'}));
      intro.append(copy,illustration);view.append(intro);
    }
    const filters=choices('filter',[['All','All owned works'],['private','Private'],['public','Public'],['sale','For sale']],filter);
    filters.addEventListener('change',()=>{filter=filters.value;state.refresh();view.querySelector('select[name=filter]')?.focus();});
    if(market.mine.length)actions.append(labeled('Filter collection',filters));
    if(market.mine.length)view.append(
      cards(market.mine.filter(item=>filter==='All'||item.visibility===filter).map(preview),own,market.mine.length?'No artwork matches this filter.':'Add a photograph, artist and title to start your collection.'));
    if(state.session().artStripe&&state.session().user&&['All','private'].includes(filter)){
      const orders=el('section');view.append(orders);
      request('/visit-app/art-stripe/orders').then(rows=>{
        const paid=rows.filter(row=>row.state==='paid');
        if(paid.length)orders.append(el('h2','From ArtSouthwest'),el('p','Private records of your test purchases.'));
        for(const item of paid)orders.append(el('p',item.title+' · '+money(item.amount),'visit-panel'));
      }).catch(()=>{orders.append(el('p','Could not load purchase history.'));});
    }
    if(demoOwned.length)view.append(el('h2','Demo purchases'),cards(demoOwned,item=>open(item.title,details(item)),''));
  }
  return {draw,reset,demoCheckout};
}

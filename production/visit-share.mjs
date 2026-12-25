// Only public listing fields leave the route. Never serialize the planning
// request, device location, account, private notes or internal route IDs.
function listingURL(item) {
  if(!item?.link || !/^\/(taos|santa-fe)\//.test(item.link))return '';
  const origin=location.protocol==='file:'?'https://artsouthwest.com':location.origin;
  const url=new URL(item.link,origin);
  return url.origin===origin ? origin+url.pathname : '';
}

function shareText(title,days) {
  const parts=[title];
  for(const day of days) {
    parts.push(day.label);
    day.stops.forEach((stop,index)=>{
      parts.push([(index+1)+'. '+stop.title,stop.time||stop.visitLength,stop.info,stop.address,listingURL(stop.item)].filter(Boolean).join('\n'));
    });
  }
  return parts.join('\n\n');
}

// Prepare the first public listing photo while the preview is open. A slow
// request must never block a share or consume the browser's click activation.
async function coverFile(item,signal){
  if(!navigator.canShare || !item?.image?.startsWith('/') || !listingURL(item))return;
  try{
    const response=await fetch(item.image,{mode:'same-origin',credentials:'omit',signal});
    if(!response.ok)return;
    const blob=await response.blob();
    const extension=({'image/webp':'webp','image/jpeg':'jpg','image/png':'png'})[blob.type];
    if(!extension || !blob.size || blob.size>5000000)return;
    // A failed event download can still return a successful response with an image MIME type.
    if(item.type==='event' && window.createImageBitmap)(await createImageBitmap(blob)).close();
    return new File([blob],'ArtSouthwest.'+extension,{type:blob.type});
  }catch{ /* Native sharing also works with text alone. */ }
}

export function shareRoute(ui,title,days,onShare=()=>{}){
  const {el,open,field,listingPhoto,button}=ui;
  const content=el('div',null,'route-share'),controls=el('div',null,'visit-actions');
  const text=shareText(title,days);
  const report=el('p',null,'visit-muted');report.setAttribute('role','status');
  const controller=new AbortController();
  if(navigator.share){
    const cover=days.flatMap(day=>day.stops).find(stop=>stop.item?.image && listingURL(stop.item))?.item;
    let file;
    coverFile(cover,controller.signal).then(photo=>{file=photo;});
    controls.append(button('Share',async()=>{
      try {
        const payload={title,text};
        if(file && navigator.canShare({files:[file]})){
          payload.files=[file];
          if(cover.credit)payload.text+='\n\nPhoto Credits · '+new URL('/photo-credits',listingURL(cover)).href;
        }
        await navigator.share(payload);
        onShare();
      }catch(error){
        if(error.name!=='AbortError')report.textContent='Sharing failed. Choose email, text message or copy.';
      }
    },'button'));
  }
  const email=el('a','Email',navigator.share?'button secondary':'button');
  email.href='mailto:?subject='+encodeURIComponent(title)+'&body='+encodeURIComponent(text.replaceAll('\n','\r\n'));
  const sms=el('a','Text message','button secondary');
  const ios=/iPad|iPhone|iPod/.test(navigator.userAgent) || navigator.platform==='MacIntel' && navigator.maxTouchPoints>1;
  sms.href='sms:'+(ios?'&':'?')+'body='+encodeURIComponent(text);
  for(const control of [email,sms])control.addEventListener('click',onShare);
  controls.append(email,sms,button('Copy',async()=>{
    try{await navigator.clipboard.writeText(text);onShare();report.textContent='Route copied.';}
    catch {
      const area=field('textarea','route',text,{readonly:'',rows:6,'aria-label':'Route to copy'});
      report.replaceChildren('Copy the selected text.',area);area.focus();area.select();
    }
  },'button secondary'));
  content.append(controls,report,el('h3',title));
  for(const day of days){
    content.append(el('h4',day.label));
    day.stops.forEach((stop,index)=>{
      const line=el('div',null,'route-object');
      const copy=el('div');
      copy.append(el('p',(index+1)+'. '+stop.title,'route-title'));
      if(stop.time||stop.visitLength)copy.append(el('p',stop.time||stop.visitLength,'route-time'));
      if(stop.info)copy.append(el('p',stop.info,'visit-muted'));
      if(stop.address)copy.append(el('p',stop.address,'visit-muted'));
      const photo=listingPhoto(stop.item);
      if(photo)line.append(photo);
      line.append(copy);content.append(line);
    });
  }
  open('Share route',content,()=>controller.abort());
}

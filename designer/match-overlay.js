import {matchFeedScope,statKeys} from './match-feed.js';

// Only the visual layout determines the lookup key. The data in a live
// widget can change independently of its position or the installed package.
export function overlayKey({key,colour,card}){
  if(!statKeys.has(key))return undefined;
  const shape=JSON.stringify([key,colour,card]);
  let hash=2166136261;
  for(let i=0;i<shape.length;i++)hash=Math.imul(hash^shape.charCodeAt(i),16777619);
  return (hash>>>0).toString(16).padStart(8,'0');
}
async function paint(entry,colour){
  const canvas=document.createElement('canvas'),context=canvas.getContext('2d');
  // Panorama already supplies the frame and horizontal padding.
  const w=entry.w-(entry.card?0:Math.round(12*entry.scale)*2),h=entry.h;
  const dpi=Math.min(2,1800/w,1024/h);
  canvas.width=Math.floor(w*dpi);canvas.height=Math.floor(h*dpi);
  context.scale(dpi,dpi);
  context.fillStyle=colour;context.textBaseline='middle';
  function line(text,x,y,width,font){
    context.font='500 '+font+'px "Segoe UI",sans-serif';
    context.fillText(text,x,y,width);
  }
  if(entry.matchParts){
    for(const part of entry.matchParts){
      if(part.icon){
        const img=new Image();
        img.src=part.icon;
        try {
          await img.decode();
          const ratio=Math.min(part.w/img.naturalWidth,part.h/img.naturalHeight);
          const pw=img.naturalWidth*ratio,ph=img.naturalHeight*ratio;
          context.drawImage(img,part.x+(part.w-pw)/2,part.y+(part.h-ph)/2,pw,ph);
        }catch {line(part.title||'',part.x,part.y+part.h/2,part.w,part.font);}
      }else if(part.text)line(part.text,part.x,part.y+part.h/2,part.w,part.font);
    }
  }else{
    const lines=entry.text.split('\n'),height=entry.font*1.17;
    lines.forEach((value,i)=>line(value,0,h/2+height*(i-(lines.length-1)/2),w,entry.font));
  }
  return canvas.toDataURL('image/png').split(',')[1];
}

export function bindMatchOverlays(entries,colour){
  const host=globalThis.chrome?.webview;
  if(!host||!globalThis.playsinMusicAddress)return;
  let sent=new Map(),scope='',generation=0,debounce;
  async function publish(){
    const revision=++generation;
    const cards=new Map(entries().filter(e=>statKeys.has(e.key)).map(e=>[overlayKey(e),e]));
    if(scope!==matchFeedScope()||[...sent.keys()].some(id=>!cards.has(id))){
      host.postMessage('matchCard:clear');sent.clear();scope=matchFeedScope();
    }
    for(const [id,entry] of cards){
      const signature=JSON.stringify([entry.text,entry.matchParts]);
      if(sent.get(id)===signature)continue;
      try{
        const png=await paint(entry,colour(entry.colour));
        if(revision!==generation||scope!==matchFeedScope())return;
        if(png&&png.length<1024*1024-64){
          host.postMessage('matchCard:'+id+':'+scope+':'+png);
          sent.set(id,signature);
        }
      }catch{ /* The installed snapshot still works if an image cannot be drawn. */ }
    }
  }
  function refresh(){clearTimeout(debounce);debounce=setTimeout(publish,160);}
  document.addEventListener('studio-widgets-change',refresh);
  document.addEventListener('studio-preview-refresh',refresh);
  window.addEventListener('focus',refresh);
  // Refresh calendar windows at midnight and include future-dated manual rows
  // only when their time arrives. No frame is sent if its content is unchanged.
  setInterval(refresh,30000);
  refresh();
}

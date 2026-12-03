import {loopCanvas} from './loop-media.js';
import {hudThemes,normaliseHud,normaliseHudScale} from './hud-pack.js';
import {portraitCrop,readPortrait,readHeroPortraits,effectivePortrait} from './portrait.js';
const zones={map:'Миникарта',portrait:'Герой',abilities:'Способности',items:'Инвентарь',shop:'Магазин'};
const W=1280,H=176;
function loadImage(url){return new Promise((ok,fail)=>{const img=new Image();img.onload=()=>ok(img);img.onerror=()=>fail(Error('Не удалось прочитать изображение.'));img.src=url})}
function portraitFrame(ctx,pieces,x,y,w,h){
  ctx.save();ctx.translate(x,y);ctx.scale(w/159,h/145);
  for(const p of pieces){ctx.save();ctx.translate(p.x+p.w/2,p.y+p.h/2);ctx.rotate(p.angle*Math.PI/180);ctx.fillStyle=p.color;
    ctx.beginPath();ctx.roundRect(-p.w/2,-p.h/2,p.w,p.h,p.radius);ctx.fill();ctx.restore()}
  ctx.restore();
}
function regionFrame(ctx,pieces,x,y,w,h){
  const unit=2/3;
  for(const s of pieces){
    const a=s.w==='100%'?w:s.w*unit,b=s.h==='100%'?h:s.h*unit;
    const left=s.ax==='right'?w-a-s.x*unit:s.ax==='center'?(w-a)/2+s.x*unit:s.x*unit;
    const top=s.ay==='bottom'?h-b-s.y*unit:s.y*unit;
    ctx.save();ctx.translate(x+left+a/2,y+top+b/2);ctx.rotate(s.angle*Math.PI/180);ctx.fillStyle=s.color;ctx.fillRect(-a/2,-b/2,a,b);ctx.restore();
  }
}
export async function normaliseHudOverlay(file){
  if(!(file instanceof Blob)||file.size>32*1024*1024)throw Error('Выберите PNG до 32 МиБ.');
  const sig=new Uint8Array(await file.slice(0,26).arrayBuffer());
  if(sig.length<26||sig.slice(0,8).join(',')!=='137,80,78,71,13,10,26,10')throw Error('Для рамки нужен файл PNG с прозрачностью.');
  const dims=new DataView(sig.buffer),w=dims.getUint32(16),h=dims.getUint32(20);
  if(!w||!h||w*h>40000000)throw Error('Слишком большое разрешение PNG.');
  let bmp;try{bmp=await createImageBitmap(file)}catch{throw Error('PNG повреждён. Предыдущая рамка сохранена.')}
  try{
    const c=document.createElement('canvas');c.width=W;c.height=H;const ctx=c.getContext('2d',{willReadFrequently:true});
    const s=Math.min(W/bmp.width,H/bmp.height),nw=bmp.width*s,nh=bmp.height*s;ctx.drawImage(bmp,(W-nw)/2,(H-nh)/2,nw,nh);
    const pixels=ctx.getImageData(0,0,W,H).data;let ink=false,clear=false;
    // Test the original drawing bounds, so letterboxing cannot turn an opaque file into a mask.
    const x0=Math.min(W-1,Math.ceil((W-nw)/2)),y0=Math.min(H-1,Math.ceil((H-nh)/2));
    for(let y=y0;y<Math.max(y0+1,Math.floor((H+nh)/2))&&!(ink&&clear);y++){
      for(let x=x0;x<Math.max(x0+1,Math.floor((W+nw)/2));x++){const a=pixels[(y*W+x)*4+3];if(a>0)ink=true;if(a<255)clear=true;if(ink&&clear)break}
    }
    if(!ink||!clear)throw Error(ink?'В рисунке нет прозрачных областей. Очистите фон в редакторе PNG.':'Полностью прозрачный PNG не содержит рисунка.');
    const png=await new Promise(resolve=>c.toBlob(resolve,'image/png'));if(!png)throw Error('Не удалось подготовить PNG.');return png;
  }finally{bmp.close()}
}
export function setupHud(settings,persist,storage){
  const page=document.getElementById('hudPage');if(!page)return;
  const $=id=>page.querySelector('#'+id),main=$('hudStripCanvas'),detail=$('hudDetailCanvas'),compare=$('hudCompare');
  const buttons=new Map(),chips=new Map();let region='portrait',holding=false,busy=false,open=false,bg=null,foreground=null,frames=null,strip=null,art=null,custom=null,prior=null;
  let movie=null,movieUrl=null,record=null,generation=0,frameTask=0;
  const portraitLayer=document.createElement('canvas');portraitLayer.width=159;portraitLayer.height=145;
  const say=msg=>{$('hudNotice').textContent=msg};
  const chosen=()=>normaliseHud(settings.hud);
  function paintTheme(ctx,id,includePortrait=true){
    if(id==='custom'){if(custom)ctx.drawImage(custom,0,0,W,H);return}
    if(!strip?.themes[id])return;
    for(const [key,r] of Object.entries(strip.rects)){
      if(key==='portrait'){if(includePortrait)portraitFrame(ctx,frames[id],...r);}
      else regionFrame(ctx,strip.themes[id],...r);
    }
  }
  function draw(){
    if(!bg||!strip||!frames)return;
    const ctx=main.getContext('2d'),active=holding?'stock':chosen();ctx.clearRect(0,0,W,H);ctx.drawImage(bg,0,0,W,H);
    const ready=movie&&(movie.videoWidth||movie.naturalWidth||movie.width);
    const pieces=frames[active];
    if(!holding&&(ready||pieces?.length)){
      const p=portraitLayer.getContext('2d');
      p.clearRect(0,0,159,145);
      if(ready){
        const mw=movie.videoWidth||movie.naturalWidth||movie.width,mh=movie.videoHeight||movie.naturalHeight||movie.height;
        const crop=portraitCrop(mw,mh,159,145,record);
        p.fillStyle='#101317';p.fillRect(0,0,159,145);
        p.drawImage(movie,crop.sx,crop.sy,crop.sw,crop.sh,0,0,159,145);
      }
      if(pieces)portraitFrame(p,pieces,0,0,159,145);
      // Stock labels, level badge and shadow are in front of both the movie and frame.
      p.save();if(!ready)p.globalCompositeOperation='destination-out';
      p.drawImage(foreground,0,0,159,145);p.restore();
      ctx.drawImage(portraitLayer,...strip.rects.portrait);
    }
    paintTheme(ctx,active,false);
    const [x,y,w,h]=strip.rects[region],pad=6,l=Math.max(0,x-pad),t=Math.max(0,y-pad),rw=Math.min(W-l,w+pad*2),rh=Math.min(H-t,h+pad*2);
    const c=detail.getContext('2d'),scale=Math.min(detail.width/rw,detail.height/rh),dw=rw*scale,dh=rh*scale;
    c.clearRect(0,0,detail.width,detail.height);c.drawImage(main,l,t,rw,rh,(detail.width-dw)/2,(detail.height-dh)/2,dw,dh);
  }
  const slider=$('hudScale');
  function paintScale(value){
    $('hudPercent').textContent=value+'%';
    main.style.transform='scale('+(holding?1:value/100)+')';
  }
  slider.oninput=()=>paintScale(Number(slider.value));
  slider.onchange=()=>{
    const value=normaliseHudScale(Number(slider.value));
    if(value!==normaliseHudScale(settings.hudScale))return run(()=>commit(chosen(),art,false,value));
  };
  $('hudScaleReset').onclick=()=>run(()=>commit(chosen(),art,false,100));
  function render(){
    const percent=normaliseHudScale(settings.hudScale);
    slider.value=percent;slider.disabled=busy;$('hudScaleReset').disabled=busy||percent===100;paintScale(percent);
    const id=chosen();$('hudPreviewTitle').textContent=hudThemes[id].title;$('hudRegionTitle').textContent=zones[region];$('hudIncluded').textContent=id==='stock'?'Штатное оформление':'В сборке · '+hudThemes[id].title;
    for(const [key,b] of buttons){b.setAttribute('aria-pressed',String(key===id));b.disabled=busy}
    for(const [key,b] of chips)b.setAttribute('aria-pressed',String(key===region));
    compare.disabled=busy||(id==='stock'&&percent===100);$('hudUndo').disabled=busy||!prior;$('hudUpload').disabled=busy;
    $('hudSourceLabel').textContent=record&&!holding?'Invoker · '+record.name:'Локальный повтор · Invoker';draw();
  }
  function notify(){document.dispatchEvent(new CustomEvent('studio-hud-change',{detail:{id:chosen(),title:hudThemes[chosen()].title}}))}
  async function commit(id,nextArt,undo=false,scale=normaliseHudScale(settings.hudScale)){
    const oldId=chosen(),oldArt=art;let decoded=null;
    if(nextArt!==oldArt&&nextArt)decoded=await createImageBitmap(nextArt);
    try{
      await storage('readwrite',s=>{if(nextArt!==oldArt){if(nextArt)s.put(nextArt,'hudOverlay');else s.delete('hudOverlay')}
        return s.put({...settings,hud:id,hudScale:scale},'features')});
    }catch(e){decoded?.close();throw e}
    if(nextArt!==oldArt){custom?.close();custom=decoded;art=nextArt}
    prior=undo?null:{id:oldId,art:oldArt,scale:normaliseHudScale(settings.hudScale)};settings.hud=id;settings.hudScale=scale;holding=false;notify();render();
  }
  async function run(fn){
    if(busy)return;busy=true;render();
    try{await fn()}catch(err){say(err.message||'Не удалось сохранить рамку.')}
    finally{busy=false;render()}
  }
  for(const [id,theme] of Object.entries(hudThemes)){
    const b=document.createElement('button');b.type='button';b.dataset.hud=id;
    const mark=document.createElement('span');mark.className='strip-swatch swatch-'+id;mark.ariaHidden='true';
    const caption=document.createElement('span'),title=document.createElement('strong'),sub=document.createElement('small');title.textContent=theme.title;sub.textContent=theme.description;caption.append(title,sub);b.append(mark,caption);
    b.onclick=()=>{if(id==='custom'&&!art){$('hudFile').click();return}if(chosen()!==id)run(async()=>{await commit(id,art);say('Оформление сохранено.')})};$('hudOptions').append(b);buttons.set(id,b);
  }
  for(const [key,label] of Object.entries(zones)){
    const b=document.createElement('button');b.type='button';b.dataset.hudZone=key;b.textContent=label;b.onclick=()=>{region=key;render()};$('hudZones').append(b);chips.set(key,b);
  }
  function release(){
    generation++;if(frameTask)cancelAnimationFrame(frameTask);frameTask=0;
    movie?.closeLoop?.();
    if(movie?.tagName==='VIDEO'){movie.pause();movie.removeAttribute('src');movie.load()}movie=null;record=null;
    if(movieUrl)URL.revokeObjectURL(movieUrl);movieUrl=null;
  }
  async function sync(){
    release();const token=generation;
    const [common,assigned]=await Promise.all([readPortrait(storage),readHeroPortraits(storage)]);
    const saved=effectivePortrait(assigned,common,'invoker');
    if(token!==generation||!open||!saved?.enabled){render();return}
    const n=saved.loop?loopCanvas(saved.media,saved.loop,true):document.createElement(saved.media.type.startsWith('video/')?'video':'img');
    if(!saved.loop){movieUrl=URL.createObjectURL(saved.media);n.src=movieUrl;}movie=n;record=saved;
    if(n.tagName==='VIDEO'){n.muted=true;n.loop=true;n.playsInline=true;n.onloadeddata=()=>{if(token===generation){n.play().catch(()=>{});draw()}}}
    else n.onload=()=>{if(token===generation)draw()};
    let last=0;function tick(time){if(token!==generation||!open)return;if(time-last>=85){if(!document.hidden)draw();last=time}frameTask=requestAnimationFrame(tick)}
    // Animated image sources also need their current frame copied to canvas.
    if(saved.loop||n.tagName==='VIDEO'||/image\/(gif|webp)/.test(saved.media.type))frameTask=requestAnimationFrame(tick);render();
  }
  async function enter(){
    const visible=!page.hidden;if(visible===open)return;open=visible;holding=false;
    if(!open){release();return}
    const asJSON=async url=>{const r=await fetch(url);if(!r.ok)throw Error('Комплект файлов HUD неполон.');return r.json()};
    try{
      if(!bg)[bg,foreground,frames,strip]=await Promise.all([loadImage('assets/hud-full-strip.webp'),loadImage('assets/portrait-hud-foreground.png'),asJSON('modules/hud-shapes.json'),asJSON('modules/hud-strip-shapes.json')]);
      const blob=await storage('readonly',s=>s.get('hudOverlay'));
      if(blob&&!custom){const image=await createImageBitmap(blob);custom?.close();custom=image;art=blob}
      if(open)await sync();render();
    }catch(err){say(err.message)}
  }
  const hold=v=>{holding=v;render()};
  compare.onpointerdown=e=>{if(e.button===0){compare.setPointerCapture(e.pointerId);hold(true)}};
  compare.onpointerup=compare.onpointercancel=compare.onlostpointercapture=compare.onblur=()=>hold(false);
  compare.onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();hold(true)}};compare.onkeyup=()=>hold(false);
  $('hudTemplate').onclick=()=>{if(!strip)return;const c=document.createElement('canvas');c.width=W;c.height=H;paintTheme(c.getContext('2d'),['stock','custom'].includes(chosen())?'forge':chosen());
    c.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Dota-Studio-HUD-1280x176.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)},'image/png')};
  $('hudUpload').onclick=()=>$('hudFile').click();
  $('hudFile').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)run(async()=>{const png=await normaliseHudOverlay(file);await commit('custom',png);say('Прозрачная полоса сохранена в проекте.')})};
  $('hudUndo').onclick=()=>{if(prior)run(async()=>{await commit(prior.id,prior.art,true,prior.scale);say('Изменение отменено.')})};
  $('hudCompose').onclick=()=>{document.querySelector('.sections [data-page=features]').click();document.getElementById('export').focus()};
  document.addEventListener('studio-preview-refresh',enter);document.addEventListener('studio-portrait-change',()=>{if(open)sync().catch(e=>say(e.message))});
  render();enter();
}

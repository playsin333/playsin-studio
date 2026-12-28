import {gifTimes,isMoving,loopCanvas,loopSummary,normaliseLoop,sourceCrop} from './loop-media.js';
import {editLoop} from './loop-editor.js';
import {heroCatalog,abilityByKey} from './abilities-pack.js';
import {itemCatalog} from './items-pack.js';
import {latin} from './items.js';
// Coordinates describe the remaining travel after the source covers the target.
export const PORTRAIT_LIMITS=Object.freeze({maxBytes:32*1024*1024,maxSeconds:15,maxSide:4096,maxPixels:16*1024*1024,width:159,height:145});
const supported=new Set(['image/png','image/jpeg','image/webp','image/gif','video/mp4','video/webm']);
const key='portrait';
const check=(ok,message)=>{if(!ok)throw Error(message)};
const bounded=(value,min,max,fallback)=>{
  const n=value??fallback;
  check(typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max,'Некорректное кадрирование портрета.');
  return n;
};

export function normalisePortrait(input){
  if(input==null)return null;
  const media=input.media;
  check(media instanceof Blob&&supported.has(media.type),'Формат портрета не поддерживается.');
  check(media.size>0&&media.size<=PORTRAIT_LIMITS.maxBytes,'Портрет должен быть непустым файлом до 32 МиБ.');
  const name=String(input.name||media.name||'Портрет').split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,180)||'Портрет';
  check(input.enabled===undefined||typeof input.enabled==='boolean','Некорректное состояние портрета.');
  const loop=normaliseLoop(input.loop);
  check(!loop||isMoving(media),'Интервал петли требует анимационного источника.');
  return {...(loop?{loop}:{}),media,name,x:bounded(input.x,0,1,.5),y:bounded(input.y,0,1,.5),
    zoom:bounded(input.zoom,1,2,1),enabled:input.enabled!==false};
}
const byHero = new Map(heroCatalog.map(hero=>[hero.key,hero]));
export function normaliseHeroPortraits(value){
  if(value==null)return {};
  check(typeof value==='object'&&!Array.isArray(value),'Некорректный список портретов.');
  return Object.fromEntries(Object.entries(value).map(([key,record])=>{
    check(byHero.has(key)&&record!=null,'Неизвестный герой или пустое назначение портрета.');
    return [key,normalisePortrait(record)];
  }));
}
export async function readHeroPortraits(storage){
  return normaliseHeroPortraits(await storage('readonly',store=>store.get('heroPortraits')));
}
async function writeHeroPortrait(storage,heroKey,record){
  let next;
  await storage('readwrite',store=>{
    const request=store.get('heroPortraits');
    request.onsuccess=()=>{
      next=normaliseHeroPortraits(request.result);
      if(record)next[heroKey]=record;else delete next[heroKey];
      store.put(next,'heroPortraits');
    };
    return request;
  });
  return next;
}
export async function validatePortraitRecord(record){
  const next=normalisePortrait(record);
  if(!next)return null;
  const info=await inspect(next.media);
  if(next.loop)normaliseLoop(next.loop,info.duration);
  return {...next,media:info.media};
}
export async function setHeroPortrait(storage,heroKey,record){
  check(byHero.has(heroKey),'Выберите героя из каталога.');
  const next=await validatePortraitRecord(record);
  const entries=await writeHeroPortrait(storage,heroKey,next);
  document.dispatchEvent(new CustomEvent('studio-hero-portrait-saved',{detail:{heroKey,entries}}));
  return next;
}
export async function readPortrait(storage){
  return normalisePortrait(await storage('readonly',store=>store.get(key)));
}
export function portraitCrop(sourceW,sourceH,targetW,targetH,options={}){
  check([sourceW,sourceH,targetW,targetH].every(n=>Number.isFinite(n)&&n>0),'Не удалось определить размер кадра.');
  return sourceCrop(sourceW,sourceH,targetW,targetH,{zoom:bounded(options.zoom,1,2,1),x:bounded(options.x,0,1,.5),y:bounded(options.y,0,1,.5)});
}

const ascii=(b,start,count)=>String.fromCharCode(...b.subarray(start,start+count));
async function identify(file){
  check(file instanceof Blob&&file.size>0&&file.size<=PORTRAIT_LIMITS.maxBytes,'Выберите непустой файл до 32 МиБ.');
  const bytes=new Uint8Array(await file.slice(0,32).arrayBuffer());
  if(ascii(bytes,0,3)==='GIF'){
    const duration=gifTimes(new Uint8Array(await file.arrayBuffer())).at(-1);
    check(duration<=PORTRAIT_LIMITS.maxSeconds+.001,'Для портрета нужен GIF до 15 секунд.');
    return {type:'image/gif',seconds:duration};
  }
  if(bytes[0]===0x89&&ascii(bytes,1,3)==='PNG'){
    const raw=new Uint8Array(await file.arrayBuffer()),v=new DataView(raw.buffer);
    for(let i=8;i+12<=raw.length;){
      const chunk=ascii(raw,i+4,4);
      check(chunk!=='acTL','Для анимации выберите GIF или видео. PNG поддерживается как статичное изображение.');
      if(chunk==='IDAT'||chunk==='IEND')break;
      i+=12+v.getUint32(i);
    }
    return {type:'image/png'};
  }
  if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return {type:'image/jpeg'};
  if(ascii(bytes,0,4)==='RIFF'&&ascii(bytes,8,4)==='WEBP'){
    check(!(ascii(bytes,12,4)==='VP8X'&&(bytes[20]&2)),'Для анимации выберите GIF или видео. WebP поддерживается как статичное изображение.');
    return {type:'image/webp'};
  }
  if(ascii(bytes,4,4)==='ftyp')return {type:'video/mp4'};
  if(bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3)return {type:'video/webm'};
  throw Error('Поддерживаются PNG, JPG, WebP, GIF, MP4 и WebM.');
}

function waitMedia(node,success,start){
  return new Promise((resolve,reject)=>{
    const finish=error=>{
      clearTimeout(timer);node.removeEventListener(success,done);node.removeEventListener('error',bad);
      error?reject(error):resolve();
    };
    const done=()=>finish(),bad=()=>finish(Error('Этот файл не декодируется в установленном WebView2.'));
    const timer=setTimeout(()=>finish(Error('Не удалось загрузить кадр. Проверьте формат исходного файла.')),15000);
    node.addEventListener(success,done);node.addEventListener('error',bad);
    try{start()}catch(e){finish(e)}
  });
}
async function inspect(file){
  const {type,seconds}=await identify(file);
  const media=file.type===type?file:file.slice(0,file.size,type),video=type.startsWith('video/');
  const url=URL.createObjectURL(media),node=document.createElement(video?'video':'img');
  try{
    node.preload='auto';node.muted=true;
    await waitMedia(node,video?'loadeddata':'load',()=>node.src=url);
    const width=video?node.videoWidth:node.naturalWidth,height=video?node.videoHeight:node.naturalHeight;
    check(width>0&&height>0&&Math.max(width,height)<=PORTRAIT_LIMITS.maxSide&&width*height<=PORTRAIT_LIMITS.maxPixels,'Максимальный размер источника — 4096 пикселей по стороне.');
    let duration=seconds;
    if(video){
      if(!Number.isFinite(node.duration))await waitMedia(node,'seeked',()=>node.currentTime=1e8);
      duration=node.duration;
      check(Number.isFinite(duration)&&duration>0,'В видео не указана длительность. Пересохраните его в MP4 или WebM.');
      check(duration<=PORTRAIT_LIMITS.maxSeconds+.001,'Для портрета нужен ролик до 15 секунд.');
    }
    return {media,width,height,duration:duration||0};
  }finally{
    if(video)node.pause();node.removeAttribute('src');if(video)node.load();URL.revokeObjectURL(url);
  }
}

function fileSize(bytes){
  if(bytes<1024)return bytes.toLocaleString('ru-RU')+' Б';
  const unit=bytes<1024*1024?1024:1024*1024;
  return (bytes/unit).toLocaleString('ru-RU',{maximumFractionDigits:2})+(unit===1024?' КиБ':' МиБ');
}
export function effectivePortrait(assigned,common,heroKey){
  const personal=assigned[heroKey];
  return personal?.enabled?personal:common?.enabled?common:null;
}

// Each preview owns its media element and URL. Reuse the decoder while dragging.
function previewSlot(host){
  let mounted=null,url=null,node=null,record=null,rangeKey='';
  function position(){
    if(!node||!record)return;
    const w=node.videoWidth||node.naturalWidth||node.width,h=node.videoHeight||node.naturalHeight||node.height;
    if(!w||!h)return;
    const {sx,sy,sw,sh}=portraitCrop(w,h,159,145,record);
    Object.assign(node.style,{width:(100*w/sw)+'%',height:(100*h/sh)+'%',left:(-100*sx/sw)+'%',top:(-100*sy/sh)+'%'});
  }
  return (source,selection=null)=>{
    record=selection;
    const range=selection?.loop,tag=range?range.start+'-'+range.end:'';
    if(source!==mounted||rangeKey!==tag){
      rangeKey=tag;node?.closeLoop?.();
      if(node?.tagName==='VIDEO'){node.pause();node.removeAttribute('src');node.load();}
      host.replaceChildren();
      if(url)URL.revokeObjectURL(url);
      url=null;mounted=source;node=null;
      if(source){
        const video=!range&&source instanceof Blob&&source.type.startsWith('video/');
        node=range?loopCanvas(source,range):document.createElement(video?'video':'img');
        if(video){node.muted=true;node.autoplay=true;node.loop=true;node.playsInline=true;}
        else node.alt=typeof source==='string'?'Справочный портрет героя':'Назначенный портрет';
        node.addEventListener(video?'loadedmetadata':'load',position,{once:true});
        if(typeof source==='string')node.className='portrait-original';
        if(!range)node.src=source instanceof Blob?(url=URL.createObjectURL(source)):source;
        host.append(node);
      }
    }
    position();
  };
}
export async function bindPortrait(storage){
  const $=id=>document.getElementById(id),root=$('portraitEditor'),feedback=$('portraitFeedback');
  let invalidMedia=null,heroKey='',common=null,assigned={};
  const target=$('portraitTarget'),model=$('portraitModel'),compare=$('portraitCompare');
  const search=$('portraitSearch'),assignments=$('portraitAssignments'),commonButton=$('portraitCommon');
  let assignedOnly=false,comparing=false,renderedHero=null,iconGeneration=0;
  const heroButtons=new Map(),heroUrls=new Map(),iconUrls=[];
  let skillIcons={},bagIcons={};
  const frame=$('portraitFrame'),dragHint=document.createElement('small');
  const largePreview=previewSlot(frame),fallbackPreview=previewSlot($('portraitFallback')),hudPreview=previewSlot($('portraitHudFrame'));
  let current=null,previous,details=null,draft=null,locked=false,generation=0;
  const cropControls={x:$('portraitX'),y:$('portraitY'),zoom:$('portraitZoom')};
  dragHint.id='portraitDragHint';dragHint.hidden=true;$('portraitDrop').append(dragHint);
  frame.setAttribute('aria-describedby',dragHint.id);
  let gesture=null;
  function endDrag(){
    if(!gesture)return;
    const id=gesture.id;gesture=null;
    frame.classList.remove('dragging');
    if(frame.hasPointerCapture(id))frame.releasePointerCapture(id);
  }
  function cancelDrag(){
    if(!gesture)return;
    endDrag();draft=null;position();
  }
  function say(text,error=false){feedback.textContent=text;feedback.dataset.kind=error?'error':'info'}
  function announce(){
    const entries=Object.values(assigned),enabled=entries.filter(r=>r.enabled).length;
    document.dispatchEvent(new CustomEvent('studio-portrait-change',{detail:{present:!!common||entries.length>0,enabled:!!common?.enabled||enabled>0,heroes:enabled}}));
  }
  function filterHeroes(){
    const terms=search.value.toLowerCase().replace(/ё/g,'е').trim().split(/\s+/);
    let count=0;
    for(const [k,button] of heroButtons){
        button.hidden=assignedOnly&&!assigned[k]||!terms.every(term=>button.dataset.search.includes(term)||button.dataset.search.includes(latin(term)));
      if(!button.hidden)count++;
    }
    $('portraitNoHeroes').hidden=count>0;
    $('portraitNoHeroes').textContent=assignedOnly&&!Object.keys(assigned).length?'Здесь появятся герои, которым вы назначили портрет.':'Герой не найден';
  }
  function drawLibrary(){
    commonButton.disabled=locked;
    commonButton.setAttribute('aria-pressed',String(!heroKey));
    commonButton.dataset.assigned=common?.enabled?'on':common?'off':'';
    $('portraitAssigned').querySelector('span').textContent=Object.keys(assigned).length;
    for(const [k,button] of heroButtons){
      const state=assigned[k]?.enabled?'on':assigned[k]?'off':'';
      button.disabled=locked;
      button.setAttribute('aria-pressed',String(heroKey===k));
      button.dataset.assigned=state;
      button.title=byHero.get(k).title+(state==='on'?' · Свой портрет':state?' · Портрет выключен':'');
    }
    filterHeroes();
  }
  function clearIcons(){
    for(const url of iconUrls)URL.revokeObjectURL(url);
    iconUrls.length=0;renderedHero=null;
  }
  // Replacements change gallery icons. An unmodified portrait still uses the game's model.
  function updateGallery(icons={}){
    for(const [k,url] of heroUrls){
      heroButtons.get(k).querySelector('img').src=byHero.get(k).icon;
      URL.revokeObjectURL(url);
    }
    heroUrls.clear();
    for(const [k,blob] of Object.entries(icons)){
      if(!(blob instanceof Blob)||blob.type!=='image/png'||!heroButtons.has(k))continue;
      const url=URL.createObjectURL(blob);
      heroUrls.set(k,url);heroButtons.get(k).querySelector('img').src=url;
    }
  }
  function drawHud(hero){
    if(renderedHero===hero)return;
    clearIcons();renderedHero=hero;
    $('portraitHudHero').textContent=hero.title;
    function icon(row,overrides){
      const image=new Image(),override=overrides[row.key];
      image.alt=row.title;image.title=row.title;
      if(override instanceof Blob){
        const url=URL.createObjectURL(override);iconUrls.push(url);image.src=url;
      }else image.src=row.icon;
      return image;
    }
    const skills=(hero.hudSlots||hero.abilities.slice(0,4)).map(k=>abilityByKey.get(k)).filter(Boolean);
    $('portraitHudSlots').replaceChildren(...skills.map(row=>icon(row,skillIcons)));
    const bag=['branches','blink','power_treads','magic_wand','black_king_bar','tpscroll'];
    $('portraitHudBag').replaceChildren(...bag.map(k=>itemCatalog.find(row=>row.key===k)).filter(Boolean).map(row=>icon(row,bagIcons)));
  }
  async function refreshIcons(){
    if(!visible())return;
    const token=++iconGeneration;
    try{
      const [skills,items,heroes]=await Promise.all(['abilityIcons','itemIcons','heroIcons'].map(k=>storage('readonly',s=>s.get(k))));
      if(token!==iconGeneration||!visible())return;
      skillIcons=skills||{};bagIcons=items||{};
      updateGallery(heroes||{});
      renderedHero=null;previews();
    }catch{ /* The local catalogue remains usable when project icons cannot be read. */ }
  }
  function release(){
    cancelDrag();
    largePreview(null);fallbackPreview(null);hudPreview(null);
    clearIcons();
    if(!visible()){iconGeneration++;skillIcons={};bagIcons={};updateGallery();}
  }
  function previews(){
    if(!visible()){release();return;}
    const selection=draft||current;
    const hero=byHero.get(heroKey||model.value)||heroCatalog[0];
    const inherited=heroKey&&common?.enabled?common:null;
    const personal=heroKey?selection:assigned[hero.key];
    const shared=heroKey?common:selection;
    const effective=personal?.enabled?personal:shared?.enabled?shared:null;
    const active=!!effective&&(effective!==selection||!!details);
    const showCustom=active&&!comparing;
    drawHud(hero);
    $('portraitFallbackCaption').textContent=inherited?'Перетащите файл для личного портрета':'Перетащите файл сюда';
    largePreview(details?selection?.media:null,selection);
    fallbackPreview(current?null:inherited?.media||hero.icon,inherited);
    $('portraitExample').classList.toggle('group',!heroKey);
    $('portraitFallback').classList.toggle('portrait-stock',!inherited);
    compare.hidden=!active;compare.setAttribute('aria-pressed',String(comparing));
    compare.textContent=comparing?'К проекту':'Сравнить';
    hudPreview(showCustom?effective.media:hero.icon,showCustom?effective:null);
    $('portraitHudCaption').textContent=showCustom?
      (effective===personal?(heroKey?'Личный портрет':'У героя свой портрет'):'Общий портрет')+' · '+effective.name:
      'Вместо игровой 3D-модели показана иконка из каталога.';
  }
  function position(){
    if(!current||!details)return;
    const selection=draft||current,{width,height}=details;
    const {sw,sh}=portraitCrop(width,height,159,145,selection);
    previews();
    for(const [k,control] of Object.entries(cropControls)){
      const value=Math.round(selection[k]*100);
      control.value=value;$(control.id+'Value').textContent=value+' %';
    }
    cropControls.x.disabled=sw>=width-.001;cropControls.y.disabled=sh>=height-.001;
    const movable=!cropControls.x.disabled||!cropControls.y.disabled;
    frame.classList.toggle('movable',movable&&!locked);
    dragHint.textContent=movable?'Перетащите кадр мышью':'Увеличьте масштаб, чтобы сдвинуть кадр';
  }
  function visible(){return document.body.dataset.page==='portrait'&&!document.hidden}
  function render(){
    const has=!!current,ready=has&&!!details;
    root.dataset.state=locked?'busy':has?(ready?'ready':invalidMedia===current.media?'invalid':'loading'):'empty';
    target.disabled=locked;
    drawLibrary();
    model.hidden=!!heroKey;
    $('portraitSubject').textContent=heroKey?byHero.get(heroKey).title:'Общий портрет';
    $('portraitScope').textContent=!heroKey?'Для всех героев без своего портрета':
      current?.enabled?'Только для этого героя':common?.enabled?'Сейчас используется общий портрет':'Сейчас используется игровая модель';
    $('portraitEmpty').hidden=has;frame.hidden=!has;dragHint.hidden=!ready;
    $('portraitSettings').hidden=$('portraitExport').hidden=$('portraitNote').hidden=!has;
    $('choosePortrait').hidden=$('resetPortrait').hidden=!has;
    $('undoPortrait').hidden=previous===undefined;
    $('choosePortrait').disabled=locked;$('emptyChoosePortrait').disabled=locked;$('samplePortrait').disabled=locked;
    $('resetPortrait').disabled=locked||!has;$('undoPortrait').disabled=locked||previous===undefined;
    $('portraitEnabled').disabled=locked||!has;$('portraitEnabled').checked=!!current?.enabled;
    $('portraitLoop').hidden=$('portraitLoopInfo').hidden=!ready||!isMoving(current?.media);
    $('portraitLoop').disabled=locked;
    $('portraitLoopInfo').textContent=loopSummary(current?.loop);
    $('portraitCropControls').disabled=locked||!ready;$('exportPortrait').disabled=locked||!ready;
    $('portraitName').textContent=current?.name||(heroKey&&common?.enabled?'Общий · '+common.name:'Оригинал');
    $('portraitInfo').textContent=!has?'PNG, JPG, WebP, GIF, MP4 или WebM · до 32 МиБ и 15 секунд':
      details?[details.width+' × '+details.height,fileSize(current.media.size),details.duration?details.duration.toLocaleString('ru-RU',{maximumFractionDigits:2})+' с':''].filter(Boolean).join(' · '):invalidMedia===current.media?'Источник недоступен. Выберите другой файл.':'Проверка источника…';
    if(ready&&visible())position();else previews();
  }
  async function commit(next,info,message,undo=false){
    if(locked)return false;
    cancelDrag();locked=true;comparing=false;render();
    try{
      if(heroKey)assigned=await writeHeroPortrait(storage,heroKey,next);
      else {await storage('readwrite',s=>next?s.put(next,key):s.delete(key));common=next;}
      if(undo)previous=undefined;else previous={record:current,details};
      current=next;details=info;draft=null;say(message);announce();return true;
    }catch{draft=null;say('Не удалось сохранить портрет. Проверьте свободное место на диске.',true);return false}
    finally{locked=false;render();if(current&&!details&&invalidMedia!==current.media&&visible())activation()}
  }
  async function add(source){
    if(!source||locked)return;
    generation++;locked=true;render();say('Проверяем файл…');
    try{
      const file=typeof source==='function'?await source():source;
      const info=await inspect(file);
      const next=normalisePortrait({media:info.media,name:file.name});
      locked=false;await commit(next,info,'Портрет сохранён. Его можно включить в игровой ZIP.');
    }catch(e){locked=false;render();say(e.message,true)}
  }
  $('portraitLoop').onclick=()=>{
    const original=current;
    if(!original||locked||!details)return;
    editLoop({source:original.media,loop:original.loop,title:original.name,crop:original,save:async loop=>{
      if(current!==original)throw Error('Портрет изменился. Откройте монтаж ещё раз.');
      if(!await commit(normalisePortrait({...original,loop}),details,'Петля портрета сохранена.'))throw Error('Петля не сохранена.');
    }});
  };
  $('choosePortrait').onclick=$('emptyChoosePortrait').onclick=()=>$('portraitFile').click();
  $('samplePortrait').onclick=()=>add(async()=>{
    const response=await fetch('assets/neutral.webp',{mode:'same-origin'});
    if(!response.ok)throw Error('Не удалось открыть пример. Выберите свой файл.');
    return new File([await response.blob()],'Графит.webp',{type:'image/webp'});
  });
  $('portraitFile').onchange=e=>{const file=e.target.files[0];e.target.value='';return add(file)};
  const drop=$('portraitDrop');
  drop.ondragover=e=>{e.preventDefault();if(!locked)drop.classList.add('over')};
  drop.ondragleave=()=>drop.classList.remove('over');
  drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');return add(e.dataTransfer.files[0])};
  frame.onpointerdown=e=>{
    if(e.button!==0||gesture||locked||!details||!current||!frame.classList.contains('movable'))return;
    const start=current,{sw,sh}=portraitCrop(details.width,details.height,159,145,start);
    const rect=frame.getBoundingClientRect(),style=getComputedStyle(frame);
    const viewWidth=rect.width-parseFloat(style.borderLeftWidth)-parseFloat(style.borderRightWidth);
    const viewHeight=rect.height-parseFloat(style.borderTopWidth)-parseFloat(style.borderBottomWidth);
    const travelX=(details.width-sw)/sw*viewWidth,travelY=(details.height-sh)/sh*viewHeight;
    frame.setPointerCapture(e.pointerId);
    gesture={id:e.pointerId,cx:e.clientX,cy:e.clientY,start,travelX,travelY};
    frame.classList.add('dragging');e.preventDefault();
  };
  function moveDrag(e){
    if(!gesture||e.pointerId!==gesture.id)return;
    const {start,cx,cy,travelX,travelY}=gesture;
    const shift=(value,distance,travel)=>travel<.001?value:Math.max(0,Math.min(1,value-distance/travel));
    const x=shift(start.x,e.clientX-cx,travelX),y=shift(start.y,e.clientY-cy,travelY);
    draft={...start,x,y};position();
  }
  frame.onpointermove=moveDrag;
  frame.onpointerup=e=>{
    if(!gesture||e.pointerId!==gesture.id)return;
    moveDrag(e);endDrag();
    const next=draft;draft=null;
    if(next&&(Math.abs(next.x-current.x)>1e-8||Math.abs(next.y-current.y)>1e-8))
      return commit(next,details,'Кадр сохранён.');
    position();
  };
  frame.onpointercancel=frame.onlostpointercapture=e=>{if(gesture?.id===e.pointerId)cancelDrag()};
  window.addEventListener('blur',cancelDrag);
  for(const [k,control] of Object.entries(cropControls)){
    control.oninput=()=>{if(!locked&&current){draft={...(draft||current),[k]:control.valueAsNumber/100};position()}};
    control.onchange=()=>{if(!draft)control.oninput();if(draft)return commit(draft,details,'Кадр сохранён.')};
  }
  $('centerPortrait').onclick=()=>current&&commit({...current,x:.5,y:.5,zoom:1},details,'Кадр отцентрирован.');
  $('portraitEnabled').onchange=e=>current&&commit({...current,enabled:e.target.checked},details,e.target.checked?($('portraitPackNotice').hidden?'Портрет включён в следующий общий ZIP.':'Портрет выбран. Включите портреты в сборку.'): 'Портрет исключён из следующего общего ZIP.');
  $('resetPortrait').onclick=()=>commit(null,null,'Портрет убран из проекта. Для отката установленного ZIP откройте настройки.');
  $('undoPortrait').onclick=()=>previous&&commit(previous.record,previous.details,'Последнее изменение отменено.',true);
  $('exportPortrait').onclick=()=>{
    if(locked||!current||!details)return;
    const event=new CustomEvent('studio-portrait-export',{cancelable:true,detail:{
      portrait:{...current},heroKey,
      setBusy:(message='Подготовка ZIP…')=>{locked=true;render();say(message)},
      finish:(message,ok=true)=>{locked=false;render();say(message,!ok)}
    }});
    event.detail.setBusy();
    document.dispatchEvent(event);
  };
  // Validate a persisted blob only when its editor is opened. Other pages stay responsive.
  let checking=null;
  async function activation(){
    if(!visible()){release();return}
    if(!renderedHero)refreshIcons();
    if(!current||details||checking===generation||invalidMedia===current.media){render();return}
    const gen=generation,media=current.media;checking=gen;render();
    try{const info=await inspect(media);if(gen===generation&&current?.media===media)details=info}
    catch(e){if(gen===generation&&current?.media===media){invalidMedia=media;say(e.message,true)}}
    finally{if(checking===gen)checking=null;if(gen===generation)render()}
  }
  new MutationObserver(activation).observe(document.body,{attributes:true,attributeFilter:['data-page']});
  document.addEventListener('visibilitychange',activation);
  document.addEventListener('studio-abilities-change',refreshIcons);
  function selectTarget(k){
    if(locked||k&&!byHero.has(k))return;
    generation++;cancelDrag();release();heroKey=k;target.value=k;current=heroKey?(assigned[heroKey]||null):common;
    if(!heroKey&&assigned[model.value]?.enabled)model.value=heroCatalog.find(h=>!assigned[h.key]?.enabled)?.key||model.value;
    comparing=false;
    previous=undefined;details=null;draft=null;invalidMedia=null;
    say('');render();if(visible())activation();
  }
  const options=()=>heroCatalog.map(hero=>new Option(hero.title,hero.key));
  target.replaceChildren(new Option('Общий портрет',''),...options());
  model.replaceChildren(...options());model.value=byHero.has('crystal_maiden')?'crystal_maiden':heroCatalog[0].key;
  model.onchange=()=>{comparing=false;previews()};
  compare.onclick=()=>{comparing=!comparing;previews()};
  commonButton.onclick=()=>{if(heroKey)selectTarget('')};
  for(const hero of heroCatalog){
    const button=document.createElement('button'),name=document.createElement('span'),img=new Image();
    button.type='button';button.dataset.hero=hero.key;
    button.dataset.search=[hero.title,hero.key,...hero.aliases].join(' ').toLowerCase().replaceAll('_',' ');
    name.textContent=hero.title;img.alt='';img.loading='lazy';img.src=hero.icon;
    button.append(img,name);button.onclick=()=>{if(heroKey!==hero.key)selectTarget(hero.key)};
    heroButtons.set(hero.key,button);assignments.append(button);
  }
  $('portraitAll').querySelector('span').textContent=heroButtons.size;
  for(const id of ['portraitAll','portraitAssigned'])$(id).onclick=()=>{
    assignedOnly=id==='portraitAssigned';
    $('portraitAll').setAttribute('aria-pressed',String(!assignedOnly));
    $('portraitAssigned').setAttribute('aria-pressed',String(assignedOnly));
    filterHeroes();assignments.scrollTop=0;
  };
  search.oninput=()=>{filterHeroes();assignments.scrollTop=0};
  search.onkeydown=e=>{
    if(e.key==='Enter')assignments.querySelector('button:not([hidden])')?.click();
  };
  target.onchange=()=>selectTarget(target.value);
  document.addEventListener('studio-hero-portrait-saved',event=>{
    assigned=event.detail.entries;
    if(heroKey===event.detail.heroKey)selectTarget(heroKey);else render();
    announce();
  });
  document.addEventListener('studio-select-portrait',event=>{
    if(!locked&&byHero.has(event.detail?.heroKey))selectTarget(event.detail.heroKey);
  });
  try{[common,assigned]=await Promise.all([readPortrait(storage),readHeroPortraits(storage)]);current=common;}
  catch(e){say('Не удалось прочитать локальные портреты. '+e.message,true)}
  render();announce();if(visible())await activation();
}


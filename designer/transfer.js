import {brightness,desaturation} from './backdrop-contrast.js';
import {validateMediaWidget} from './media-widgets.js';
import {profileOptions} from './profile-options.js';
import {backgroundKeys,pickerSettings} from './background-choices.js';
import {normaliseLoop,isMoving} from './loop-media.js';
import {normaliseSceneRules,sceneWidgetSnapshot} from './scene-rules.js';
import {normaliseHud,normaliseHudScale} from './hud-pack.js';
import {studioLayers} from './lobby-layers.js';
import {cleanLabels} from './label-values.js';
import {englishGroups,normaliseEnglish} from './english.js';
import {itemCatalog} from './items-pack.js';
import {soundEvents,validateSound} from './sound-pack.js';
import {normaliseMatch} from './dashboard.js';
import {panelSpec} from './panel-skins.js';
import {widgetConfig} from './widgets.js';
import {bindThemes} from './themes.js';
import {themeUndoKey} from './theme-parts.js';
import {pendingKey,validDraft} from './resume.js';
import {normalisePortrait,normaliseHeroPortraits,validatePortraitRecord} from './portrait.js';

const sceneNames=['normal','win','loss'];
import {presetKeys as presets} from './lobby-presets.js';
const utf8=new TextEncoder();
const magic='DSTUDIO7';
const sceneKey=/^scene:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const previous='beforeProjectImport';
const maxMeta=32*1024*1024;
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const isObject=v=>v&&typeof v==='object'&&!Array.isArray(v);
function valid(ok,message='Неверный формат проекта.'){if(!ok)throw Error(message)}
async function hash(data){return new Uint8Array(await crypto.subtle.digest('SHA-256',data))}
function hex(bytes){return [...bytes].map(n=>n.toString(16).padStart(2,'0')).join('')}
function safeSettings(input,includePrivate){
  valid(isObject(input));
  const out=profileOptions(input);
  if(input.customLabels)out.customLabels=cleanLabels(input.customLabels);
  out.personalAbilityIcons=input.personalAbilityIcons===true;
  for(const k of ['ownRank','statSite','autoAccept','accept','clock','english','lessMotion','eventMapFix','confirmationMeme','compactRanked','dashboardBackground','backgroundMono','backgroundDim','quietLobby'])out[k]=!!input[k];
  out.backgroundDesaturation=desaturation(input);
  out.backgroundBrightness=brightness(input);
  out.sceneRules=normaliseSceneRules(input.sceneRules);
  out.sceneRulesAtBuild=input.sceneRulesAtBuild===true;
  out.sceneRulesLive=input.sceneRulesLive===true;
  out.backgroundButtons=backgroundKeys(input.backgroundButtons);
  out.backgroundNames=Object.fromEntries(sceneNames.flatMap(key=>{
    const name=input.backgroundNames?.[key];
    return typeof name==='string'&&name.trim()?[[key,name.trim().slice(0,60)]]:[];
  }));
  Object.assign(out,pickerSettings(input));
  out.includeLobby=input.includeLobby!==false;
  out.includePortrait=input.includePortrait!==false;
  out.hud=normaliseHud(input.hud);
  out.hudScale=normaliseHudScale(input.hudScale);
  if(input.englishGroups){
    valid(isObject(input.englishGroups));
    for(const key of Object.keys(englishGroups))valid(input.englishGroups[key]===undefined||typeof input.englishGroups[key]==='boolean');
    out.englishGroups=normaliseEnglish(input.englishGroups);
  }
  for(const [k,v] of Object.entries(input)){
    if(['font','fontText','fontSize','fontCompare'].includes(k)&&['string','number','boolean'].includes(typeof v)){
      valid(typeof v!=='string'||v.length<=512);out[k]=v;
    }
  }
  out.tone=['mint','copper','ice','olive','violet'].includes(input.tone)?input.tone:'graphite';
  out.widgets=widgetConfig(input);delete out.widgets.clock;
  out.matchFilter=input.matchFilter==='ranked'?'ranked':'all';
  if(includePrivate){
    const matches=input.matches??[];
    valid(Array.isArray(matches)&&matches.length<=100000);
    out.matches=matches.map(normaliseMatch);
  }
  return out;
}
function cards(value){
  valid(Array.isArray(value)&&value.length===3);
  return value.map(c=>{
    valid(isObject(c)&&typeof c.visible==='boolean'&&[c.x,c.y,c.w].every(n=>Number.isFinite(n)&&n>=0&&n<=100)&&c.w>0);
    return {x:c.x,y:c.y,w:c.w,visible:c.visible};
  });
}
export async function encodeProject(data,withHistory){
  const media=[],parts=[],byHash=new Map();
  async function attachment(blob,name){
    if(!blob)return null;
    const digest=hex(await hash(await blob.arrayBuffer()));
    if(!byHash.has(digest)){byHash.set(digest,parts.length);parts.push(blob);media.push({digest,size:blob.size})}
    return {index:byHash.get(digest),name:name||'Медиа',type:blob.type};
  }
  async function scene(s){
    const panelSkins={};
    for(const key of [...Object.keys(panelSpec),'profile','search','navLogo']){
      const skin=s.panelSkins?.[key];
      if(['play','nav','profile','search'].includes(key)&&skin?.transparent===true){
        panelSkins[key]={transparent:true};
        if(key==='play'&&(skin.media||skin.tone))Object.assign(panelSkins[key],{tone:skin.tone,attachment:await attachment(skin.media,skin.media?.type==='image/gif'?'play.gif':'play.png')});
      }
      else if(skin&&(skin.media||skin.tone))panelSkins[key]={tone:skin.tone,attachment:await attachment(skin.media,key+(key==='play'&&skin.media?.type==='image/gif'?'.gif':'.png'))};
    }
    const mediaWidgets=await Promise.all((s.mediaWidgets||[]).map(async({media,...props})=>({...props,attachment:await attachment(media,props.caption||'Виджет')})));
    return {mediaWidgets,...(s.loop?{loop:normaliseLoop(s.loop)}:{}),panelSkins,widgetSnapshot:sceneWidgetSnapshot(s.widgetSnapshot),preset:s.preset||'stock',cards:cards(s.cards),studioLayers:studioLayers(s.studioLayers),attachment:await attachment(s.media,s.media?.name||'Фон')};
  }
  const scenes={};
  for(const key of sceneNames)scenes[key]=await scene(data.scenes[key]);
  const library=[];
  for(const {key,name,time,origin,state} of data.library)library.push({key,name,time,origin,state:await scene(state)});
  async function packPortrait(record){
    const p=normalisePortrait(record);
    return p?{...(p.loop?{loop:p.loop}:{}),enabled:p.enabled,x:p.x,y:p.y,zoom:p.zoom,attachment:await attachment(p.media,p.name)}:null;
  }
  const portrait=await packPortrait(data.portrait);
  const heroPortraits={};
  for(const [key,value] of Object.entries(normaliseHeroPortraits(data.heroPortraits)))
    heroPortraits[key]=await packPortrait(value);
  async function encodeIcons(icons){
    const list=[];
    for(const [key,photo] of Object.entries(icons||{})){
      if(photo instanceof Blob)list.push({key,attachment:await attachment(photo,key+'.png')});
    }
    return list;
  }
  const heroIcons=await encodeIcons(data.heroIcons),items=await encodeIcons(data.items),abilities=await encodeIcons(data.abilities);
  const abilityGifs=[];
  for(const [key,blob] of Object.entries(data.abilityGifs||{})){
    if(blob instanceof Blob&&data.abilities?.[key])abilityGifs.push({key,edit:data.abilityGifEdits?.[key],attachment:await attachment(blob,key+'.gif')});
  }
  const abilityAnimations=abilityGifs.filter(entry=>data.abilityAnimations?.[entry.key]===true).map(entry=>entry.key);
  const hudOverlay=await attachment(data.hudOverlay,'hud-strip.png');
  const sounds=[];
  for(const [key,record] of Object.entries(data.soundOverrides||{})){
    valid(Object.hasOwn(soundEvents,key));await validateSound(record);
    sounds.push({key,name:record.name,volume:record.volume,attachment:await attachment(record.media,key+'.wav')});
  }
  const activeScene=sceneNames.includes(data.activeScene)?data.activeScene:undefined;
  const manifest=utf8.encode(JSON.stringify({items,heroIcons,abilities,abilityGifs,abilityAnimations,sounds,hudOverlay,withHistory,features:safeSettings(data.features,withHistory),activeScene,scenes,library,media,portrait,heroPortraits}));
  valid(manifest.byteLength<=maxMeta,'Описание проекта превышает 32 МБ.');
  const size=new Uint8Array(4);new DataView(size.buffer).setUint32(0,manifest.byteLength,true);
  return new Blob([utf8.encode(sounds.length?'DSTUDIO8':magic),size,await hash(manifest),manifest,...parts],{type:'application/octet-stream'});
}
export async function decodeProject(file){
  const header=new Uint8Array(await file.slice(0,44).arrayBuffer());
  valid(header.length===44&&['DSTUDIO8',magic,'DSTUDIO6','DSTUDIO5','DSTUDIO4','DSTUDIO3','DSTUDIO2','DSTUDIO1'].includes(new TextDecoder().decode(header.slice(0,8))),'Это не поддерживаемый файл проекта Playsin Studio.');
  const size=new DataView(header.buffer).getUint32(8,true);valid(size>0&&size<=maxMeta&&44+size<=file.size);
  const bytes=await file.slice(44,44+size).arrayBuffer();
  const manifestId=hex(await hash(bytes));
  valid(manifestId===hex(header.slice(12)),'Описание проекта повреждено.');
  const meta=JSON.parse(new TextDecoder().decode(bytes));
  valid(isObject(meta)&&typeof meta.withHistory==='boolean'&&Array.isArray(meta.media)&&Array.isArray(meta.library)&&isObject(meta.scenes));
  const blobs=[];let offset=44+size;
  for(const part of meta.media){
    valid(isObject(part)&&integer(part.size,1,file.size-offset)&&/^[0-9a-f]{64}$/.test(part.digest));
    const blob=file.slice(offset,offset+part.size);offset+=part.size;
    valid(hex(await hash(await blob.arrayBuffer()))===part.digest,'Медиафайл в копии повреждён. Текущий проект сохранён.');
    blobs.push(blob);
  }
  valid(offset===file.size);
  function readAttachment(a,sound=false){
    if(a===null)return null;
    valid(isObject(a)&&integer(a.index,0,blobs.length-1)&&typeof a.name==='string'&&a.name.length<=400&&typeof a.type==='string'&&(sound?a.type==='audio/wav':/^(image|video)\/[a-z0-9+.-]+$/i.test(a.type)));
    return new File([blobs[a.index]],a.name,{type:a.type});
  }
  const playAnimations=new Map();
  async function readScene(s){
    valid(isObject(s)&&presets.includes(s.preset));
    const panelSkins={};
    if(s.panelSkins!==undefined){
      valid(isObject(s.panelSkins));
      for(const [key,skin] of Object.entries(s.panelSkins)){
        valid((Object.hasOwn(panelSpec,key)||key==='navLogo'||['profile','search'].includes(key)&&skin?.transparent===true)&&isObject(skin));
        if(['nav','profile','search'].includes(key)&&skin.transparent===true){panelSkins[key]={transparent:true};continue}
        const result=key==='play' && skin.transparent===true ? {transparent:true} : {};
        if(skin.tone!=null){valid(/^#[0-9a-f]{6}$/i.test(skin.tone));result.tone=skin.tone}
        if(skin.attachment!=null){
          const media=readAttachment(skin.attachment),{width:w,height:h}=key==='navLogo'?{width:128,height:128}:panelSpec[key];
          if(key==='play'&&media?.type==='image/gif'){
            const {preparePlayGif}=await import('./panel-motion.js'),index=skin.attachment.index;
            if(!playAnimations.has(index))playAnimations.set(index,await preparePlayGif(media));
            result.media=playAnimations.get(index);panelSkins[key]=result;continue;
          }
          valid(media?.type==='image/png'&&media.size<=4*1024*1024,'Некорректный фон панели.');
          const header=new DataView(await media.slice(0,24).arrayBuffer());
          valid(header.byteLength===24&&header.getUint32(0)===0x89504e47&&header.getUint32(4)===0x0d0a1a0a&&header.getUint32(16)===w&&header.getUint32(20)===h,'Проверьте формат и размер фона панели.');
          const bitmap=await createImageBitmap(media);
          try{valid(bitmap.width===w&&bitmap.height===h)}finally{bitmap.close()}
          result.media=media;
        }
        if(result.transparent||result.tone||result.media)panelSkins[key]=result;
      }
    }
    const media=readAttachment(s.attachment),loop=normaliseLoop(s.loop);
    valid(!loop||!media||isMoving(media),'Петля фона требует видео или GIF.');
    const rows=s.mediaWidgets??[];valid(Array.isArray(rows)&&rows.length<=1000);
    const ids=new Set(),mediaWidgets=[];
    for(const {attachment,...props} of rows){
      const w={...props,media:readAttachment(attachment)};validateMediaWidget(w);valid(!ids.has(w.id));ids.add(w.id);mediaWidgets.push(w);
    }
    return {mediaWidgets,...(loop?{loop}:{}),panelSkins,widgetSnapshot:sceneWidgetSnapshot(s.widgetSnapshot),preset:s.preset,cards:cards(s.cards),studioLayers:studioLayers(s.studioLayers),media};
  }
  const scenes={};for(const key of sceneNames)scenes[key]=await readScene(meta.scenes[key]);
  const libraryKeys=new Set();
  const library=[];for(const row of meta.library){
    valid(isObject(row)&&typeof row.name==='string'&&row.name.length<=60&&integer(row.time,0,8640000000000000)&&sceneNames.includes(row.origin));
    const key=row.key===undefined?'scene:'+crypto.randomUUID():row.key;
    valid(typeof key==='string'&&sceneKey.test(key)&&!libraryKeys.has(key),'Повреждён идентификатор сохранённой сцены.');
    libraryKeys.add(key);
    // The verified manifest covers the attachment digests. Reapplying this exact
    // theme can reuse its own unedited snapshots without trusting a foreign key.
    library.push({key,name:row.name,time:row.time,origin:row.origin,state:await readScene(row.state),themeSource:manifestId+'/'+key});
  }
  function unpackPortrait(p){
    valid(isObject(p)&&typeof p.enabled==='boolean'&&[p.x,p.y].every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&Number.isFinite(p.zoom)&&p.zoom>=1&&p.zoom<=2&&p.attachment!=null,'Повреждены параметры портрета.');
    const file=readAttachment(p.attachment);
    return normalisePortrait({media:file,name:file.name,enabled:p.enabled,x:p.x,y:p.y,zoom:p.zoom,loop:p.loop});
  }
  const portrait=meta.portrait!=null?unpackPortrait(meta.portrait):null;
  if(portrait?.loop)await validatePortraitRecord(portrait);
  valid(meta.heroPortraits==null||isObject(meta.heroPortraits),'Повреждены назначения портретов.');
  const heroPortraits=normaliseHeroPortraits(Object.fromEntries(Object.entries(meta.heroPortraits||{}).map(([key,p])=>[key,unpackPortrait(p)])));
  for(const portrait of Object.values(heroPortraits))await validatePortraitRecord(portrait);
  let hudOverlay=null;
  if(meta.hudOverlay!=null){
    hudOverlay=readAttachment(meta.hudOverlay);
    valid(hudOverlay?.type==='image/png'&&hudOverlay.size<=3*1024*1024,'Повреждено изображение рамки HUD.');
    const sig=new Uint8Array(await hudOverlay.slice(0,8).arrayBuffer());
    valid(sig.join(',')==='137,80,78,71,13,10,26,10','Некорректный PNG рамки HUD.');
    const bitmap=await createImageBitmap(hudOverlay);
    try{valid(bitmap.width===1280&&bitmap.height===176,'Неверный размер рамки HUD.');}finally{bitmap.close();}
  }
  valid(meta.features?.hud!=='custom'||hudOverlay,'В проекте отсутствует выбранная рамка HUD.');
  async function readIcons(entries,catalog){
    const icons={};
    if(entries==null)return icons;
    const known=new Map(catalog.map(entry=>[entry.key,entry]));
    valid(Array.isArray(entries)&&entries.length<=known.size,'Повреждён список заменённых иконок.');
    for(const entry of entries){
      valid(isObject(entry)&&known.has(entry.key)&&!Object.hasOwn(icons,entry.key),'Неизвестная или повторяющаяся иконка.');
      const media=readAttachment(entry.attachment);
      valid(media?.type==='image/png'&&media.size<=4*1024*1024,'В проекте повреждена иконка.');
      const sig=new Uint8Array(await media.slice(0,8).arrayBuffer());
      valid(sig.join(',')==='137,80,78,71,13,10,26,10','В проекте повреждён PNG иконки.');
      const decoded=await createImageBitmap(media);
      try{
        const resource=known.get(entry.key);
        valid(decoded.width===resource.width&&decoded.height===resource.height,'Размер сохранённой иконки расходится с каталогом.');
      }finally{decoded.close();}
      icons[entry.key]=media;
    }
    return icons;
  }
  const heroIcons=await readIcons(meta.heroIcons,meta.heroIcons?.length?(await import('./abilities-pack.js')).heroIconCatalog:[]);
  const items=await readIcons(meta.items,itemCatalog);
  const abilityCatalog=meta.abilities?.length?(await import('./abilities-pack.js')).abilityCatalog:[];
  const abilities=await readIcons(meta.abilities,abilityCatalog);
  const abilityGifs={},abilityGifEdits={},gifInfo=new Map();
  if(meta.abilityGifs!=null){
    valid(Array.isArray(meta.abilityGifs)&&meta.abilityGifs.length<=Object.keys(abilities).length,'Повреждён список GIF способностей.');
    if(meta.abilityGifs.length){
      const {validateAbilityGif,validateGifEdit}=await import('./ability-media.js');
      for(const entry of meta.abilityGifs){
        valid(isObject(entry)&&Object.hasOwn(abilities,entry.key)&&!Object.hasOwn(abilityGifs,entry.key),'Не найдена связанная иконка для GIF способности.');
        const media=readAttachment(entry.attachment);
        valid(media?.type==='image/gif','Неверный формат анимации способности.');
        const info=await validateAbilityGif(media);abilityGifs[entry.key]=media;
        const edit=validateGifEdit(entry.edit,info.frames);
        if(edit.frame||edit.speed!==1)abilityGifEdits[entry.key]=edit;
        gifInfo.set(entry.key,info);
      }
    }
  }
  const abilityAnimations={};
  if(meta.abilityAnimations!=null){
    const {motionInterval,motionLimit}=await import('./ability-media.js');
    valid(Array.isArray(meta.abilityAnimations)&&meta.abilityAnimations.length<=motionLimit,'Проверьте количество анимаций игрового HUD.');
    for(const key of meta.abilityAnimations){
      valid(typeof key==='string'&&gifInfo.has(key)&&!Object.hasOwn(abilityAnimations,key),'Для игровой анимации нужен связанный GIF.');
      motionInterval(gifInfo.get(key),abilityGifEdits[key]);
      abilityAnimations[key]=true;
    }
  }
  const soundOverrides={};
  if(meta.sounds!==undefined){
    valid(Array.isArray(meta.sounds)&&meta.sounds.length<=Object.keys(soundEvents).length,'Некорректный список звуков.');
    for(const sound of meta.sounds){
      valid(isObject(sound)&&Object.hasOwn(soundEvents,sound.key)&&!Object.hasOwn(soundOverrides,sound.key),'Неизвестное или повторное событие звука.');
      const record={name:sound.name,volume:sound.volume,media:readAttachment(sound.attachment,true)};
      await validateSound(record);soundOverrides[sound.key]=record;
    }
  }
  const activeScene=sceneNames.includes(meta.activeScene)?meta.activeScene:'normal';
  return {activeScene,scenes,library,portrait,heroPortraits,items,heroIcons,abilities,abilityGifs,abilityGifEdits,abilityAnimations,soundOverrides,hudOverlay,features:safeSettings(meta.features,meta.withHistory),withHistory:meta.withHistory,mediaCount:blobs.length};
}

export function bindProjectTransfer({storage,project,features}){
  const $=id=>document.getElementById(id),feedback=$('transferStatus');
  const home=document.createElement('output');home.className='home-transfer';home.setAttribute('role','status');
  document.querySelector('[data-content=home] .page-heading').after(home);
  new MutationObserver(()=>{home.textContent=feedback.textContent}).observe(feedback,{childList:true,characterData:true,subtree:true});
  let pending=null,busy=false;
  const owned=k=>k==='workspaceView'||k==='scenes'||k==='features'||k==='portrait'||k==='heroPortraits'||k==='heroIcons'||k==='itemIcons'||k==='abilityIcons'||k==='abilityGifs'||k==='abilityGifEdits'||k==='abilityAnimations'||k==='soundOverrides'||k==='hudOverlay'||k==='sceneLibraryIndex'||(typeof k==='string'&&k.startsWith('scene:'));
  // Read application-owned keys in a single IndexedDB transaction before any replacement.
  async function snapshot(mode,after,includeKey=owned){
    const map=new Map();
    let draft;
    await storage(mode,s=>{
      const request=s.openCursor();
      request.onsuccess=()=>{
        const cursor=request.result;
        if(cursor){
          if(cursor.key===pendingKey)draft=cursor.value;
          else if(includeKey(cursor.key))map.set(cursor.key,cursor.value);
          cursor.continue();return;
        }
        // A backup or replacement may run between staging an edit and committing it.
        // Capture the same scenes and widget options that startup would recover.
        if(validDraft(draft)){
          map.set('scenes',draft.scenes);
          map.set('workspaceView',{scene:draft.scene});
          if(draft.widgets)map.set('features',{...(map.get('features')||features),...draft.widgets});
        }
        if(after)after(s,map);
      };
      return request;
    });
    return map;
  }
  const resetKey='beforeProjectReset';
  const resetOwned=key=>owned(key)||key===previous||key===themeUndoKey;
  async function resetTransaction(restore){
    if(busy)return;
    busy=true;
    const dialog=$('resetStudioDialog');
    try{
      await snapshot('readwrite',(store,map)=>{
        store.delete(pendingKey);
        if(restore){
          const entries=map.get(resetKey);
          if(!Array.isArray(entries))return;
          for(const key of map.keys())store.delete(key);
          for(const [key,value] of entries)if(resetOwned(key))store.put(value,key);
        }else{
          const old=[...map].filter(([key])=>key!==resetKey);
          store.put(old,resetKey);
          for(const [key] of old)store.delete(key);
          const current=map.get('features')||features;
          if(!$('resetHistory').checked)store.put({matches:current.matches||[]},'features');
        }
      },key=>resetOwned(key)||key===resetKey);
      location.reload();
    }catch(err){
      if(dialog.open)dialog.close();
      $('resetStatus').textContent=err.name==='QuotaExceededError'?'Недостаточно места для резервной копии. Проект сохранён.':err.message;
    }finally{busy=false}
  }
  $('resetProject').onclick=()=>{if(!busy){$('resetHistory').checked=false;$('resetStudioDialog').showModal()}};
  $('cancelReset').onclick=()=>$('resetStudioDialog').close();
  $('confirmReset').onclick=()=>resetTransaction(false);
  $('undoReset').onclick=()=>resetTransaction(true);
  storage('readonly',s=>s.count(resetKey)).then(n=>$('undoReset').hidden=!n).catch(()=>{});
  const buttons=['backupProject','chooseProject','undoImport','applyProject'];
  async function run(fn){
    if(busy)return;busy=true;buttons.forEach(id=>$(id).disabled=true);
    try{await fn()}catch(err){feedback.textContent=err.name==='QuotaExceededError'?'Для восстановления недостаточно места на диске.':err.message;$('importProjectDialog').close()}
    finally{busy=false;buttons.forEach(id=>$(id).disabled=false)}
  }
  async function readProject(){
    const map=await snapshot('readonly'),library=(map.get('sceneLibraryIndex')||[]).map(row=>({key:row.key,name:row.name,time:row.time,origin:row.scene,state:map.get(row.key),themeSource:row.themeSource}));
    return {activeScene:map.get('workspaceView')?.scene||'normal',features:map.get('features')||features,scenes:map.get('scenes')||project,portrait:map.get('portrait'),heroPortraits:map.get('heroPortraits'),items:map.get('itemIcons'),heroIcons:map.get('heroIcons'),abilities:map.get('abilityIcons'),abilityGifs:map.get('abilityGifs'),abilityGifEdits:map.get('abilityGifEdits'),abilityAnimations:map.get('abilityAnimations'),soundOverrides:map.get('soundOverrides'),hudOverlay:map.get('hudOverlay'),library};
  }
  const previewParts=bindThemes({storage,project,features,decode:decodeProject,encode:encodeProject,readProject});
  $('chooseProjectParts').onclick=()=>{
    if(!pending)return;
    const data=pending,title=$('projectFile').dataset.name;$('importProjectDialog').close();
    previewParts(data,title);
  };
  $('backupProject').onclick=()=>run(async()=>{
    const include=$('includeJournal').checked;
    if(document.body.dataset.page==='home'&&include&&!confirm('Добавить журнал матчей в копию проекта?'))return;
    feedback.textContent='Подготовка копии…';
    const blob=await encodeProject(await readProject(),include);
    const link=document.createElement('a'),url=URL.createObjectURL(blob);link.href=url;link.download='Dota-Studio-'+new Date().toISOString().slice(0,10)+'.dotastudio';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),60000);feedback.textContent='Копия подготовлена для сохранения.';
  });
  $('chooseProject').onclick=()=>$('projectFile').click();
  $('projectFile').onchange=e=>run(async()=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    e.target.dataset.name=file.name;
    feedback.textContent='Проверка копии…';pending=null;pending=await decodeProject(file);
    $('importSummary').textContent='«'+file.name+'» · 3 сцены · снимков: '+pending.library.length+' · медиафайлов: '+pending.mediaCount+'. '+('Назначений портретов: '+Object.keys(pending.heroPortraits).length+'. ')+(pending.portrait?'Есть общий портрет. ':'')+('Иконок героев: '+Object.keys(pending.heroIcons).length+' · предметов: '+Object.keys(pending.items).length+' · способностей: '+Object.keys(pending.abilities).length+'. ')+(pending.withHistory?'Журнал матчей будет взят из копии.':'Текущий журнал матчей сохранится.');
    feedback.textContent='Копия проверена.';$('importProjectDialog').showModal();
  });
  $('cancelProject').onclick=()=>$('importProjectDialog').close();
  $('importProjectDialog').addEventListener('close',()=>{pending=null});
  function reload(){location.reload()}
  $('applyProject').onclick=()=>run(async()=>{
    if(!pending)return;
    const next=pending;
    await snapshot('readwrite',(s,old)=>{
      s.delete(pendingKey);s.delete(resetKey);s.delete(themeUndoKey);s.put([...old],previous);
      for(const k of old.keys())s.delete(k);
      const f={...next.features};
      if(!next.withHistory)f.matches=(old.get('features')||features).matches||[];
      s.put(f,'features');s.put(next.scenes,'scenes');s.put({scene:next.activeScene},'workspaceView');
      if(next.hudOverlay)s.put(next.hudOverlay,'hudOverlay');
      if(next.portrait)s.put(next.portrait,'portrait');
      if(Object.keys(next.heroPortraits).length)s.put(next.heroPortraits,'heroPortraits');
      if(Object.keys(next.abilityAnimations).length)s.put(next.abilityAnimations,'abilityAnimations');
      if(Object.keys(next.abilityGifs).length)s.put(next.abilityGifs,'abilityGifs');
      if(Object.keys(next.abilityGifEdits).length)s.put(next.abilityGifEdits,'abilityGifEdits');
      if(Object.keys(next.heroIcons).length)s.put(next.heroIcons,'heroIcons');
      if(Object.keys(next.abilities).length)s.put(next.abilities,'abilityIcons');
      if(Object.keys(next.items).length)s.put(next.items,'itemIcons');
      if(Object.keys(next.soundOverrides).length)s.put(next.soundOverrides,'soundOverrides');
      const index=next.library.map(row=>{
        const key=row.key;s.put(row.state,key);
        return {key,name:row.name,time:row.time,scene:row.origin,media:row.state.media?.name||'',themeSource:row.themeSource};
      });s.put(index,'sceneLibraryIndex');
    });reload();
  });
  $('undoImport').onclick=()=>run(async()=>{
    await snapshot('readwrite',(s,current)=>{
      const req=s.get(previous);
      req.onsuccess=()=>{
        if(!Array.isArray(req.result))return;
        s.delete(pendingKey);s.delete(themeUndoKey);
        for(const key of current.keys())s.delete(key);
        for(const [key,v] of req.result)if(owned(key))s.put(v,key);
        s.delete(previous);
      };
    });reload();
  });
  storage('readonly',s=>s.count(previous)).then(n=>$('undoImport').hidden=!n).catch(()=>{});
}


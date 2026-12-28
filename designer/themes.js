import {activeCards} from './lobby-cards.js';
import {bindComparison} from './comparison.js';
import {brightness,desaturation} from './backdrop-contrast.js';
import {rotationTime} from './background-choices.js';
import {applyParts,originalSample,playlistId,portableTheme,projected,sceneTitles,selectedChanges,snapshotSource,themeKeys,themeParts,themeTransaction,themeUndoKey,undoParts} from './theme-parts.js';
import {buildPanelSurface,createSkinPainter,placeGuild} from './panel-editor.js';
import {studioLayerRect} from './lobby-layers.js';
import {paintWidgets,widgetEntries} from './widgets.js';

const indexKey='themeLibraryIndex';
const $=id=>document.getElementById(id);
function element(tag,cls,text){
  const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;
}
const button=(cls,title,fn)=>{const b=element('button',cls,title);b.type='button';b.onclick=fn;return b};
function menuScenes(data){
  const library=new Map((data.library||[]).map(row=>[row.key,row]));
  return (data.features.backgroundButtons||[]).map(key=>{
    const row=library.get(key);
    return {name:row?.name||data.features.backgroundNames?.[key]||sceneTitles[key],state:row?.state||data.scenes[key]};
  }).filter(item=>item.state);
}
function menuSummary(features){
  const count=features.backgroundButtons?.length||0,rules=features.sceneRules?.length||0;
  const time=rotationTime(features),period=time%60?time+' с':time/60+' мин';
  return [count&&'Фонов — '+count,rules&&'Правил — '+rules,
    count&&(features.afterClip?'После ролика':time&&'Каждые '+period),
    count&&features.fadeBackground&&'Плавная смена'].filter(Boolean).join(' · ');
}
function bounds(node,r){
  Object.assign(node.style,{position:'absolute',left:r.x/19.2+'%',top:r.y/10.8+'%',width:r.w/19.2+'%',height:r.h/10.8+'%'});
}
import {wallpaperKey} from './lobby-presets.js';

async function coverFor(scene){
  const file=scene.media;
  if(!file)return {preset:wallpaperKey(scene.preset)};
  const src=URL.createObjectURL(file),video=file.type.startsWith('video/');
  const media=document.createElement(video?'video':'img');
  function until(event,begin){
    return new Promise((ok,fail)=>{
      const timer=setTimeout(()=>done(Error('Не удалось прочитать кадр обложки.')),12000);
      function done(error){clearTimeout(timer);media.removeEventListener(event,loaded);media.removeEventListener('error',broken);if(error)fail(error);else ok()}
      const loaded=()=>done(),broken=()=>done(Error('Не удалось прочитать фон темы.'));
      media.addEventListener(event,loaded);media.addEventListener('error',broken);begin();
    });
  }
  try{
    if(video){media.muted=true;media.playsInline=true}
    await until(video?'loadeddata':'load',()=>{media.src=src});
    if(video&&scene.loop?.start>0)await until('seeked',()=>{media.currentTime=scene.loop.start});
    const w=video?media.videoWidth:media.naturalWidth,h=video?media.videoHeight:media.naturalHeight;
    const canvas=new OffscreenCanvas(640,360),scale=Math.max(640/w,360/h);
    canvas.getContext('2d',{alpha:false}).drawImage(media,(640-w*scale)/2,(360-h*scale)/2,w*scale,h*scale);
    return {image:await canvas.convertToBlob({type:'image/webp',quality:.86})};
  }finally{media.removeAttribute('src');if(video)media.load();URL.revokeObjectURL(src)}
}

export function bindThemes({storage,project,features,decode,encode,readProject}){
  const dialog=$('themeDialog'),canvas=$('themeScenePreview'),paintSkin=createSkinPainter();
  const fallback=()=>({features,scenes:project});
  let incoming=null,groups=[],selected=new Set(),current={},original=false,busy=false,request=0,fromLibrary=false,paintId=0;
  const covers=new Map();
  const allParts=()=>groups.flatMap(g=>g.parts);
  const linkedParts=()=>new Set(selected.has(playlistId)?
    groups.find(g=>g.key==='playlist').parts[0].linked.map(key=>'background/'+key):[]);
  function selectedCount(){
    const linked=linkedParts();
    return allParts().filter(p=>selected.has(p.id)||linked.has(p.id)).length;
  }
  let urls=new Map();
  function url(blob){
    if(!urls.has(blob))urls.set(blob,URL.createObjectURL(blob));
    return urls.get(blob);
  }
  function release(){
    for(const value of urls.values())URL.revokeObjectURL(value);
    urls.clear();
    // Release panel background blob URLs held by the shared painter, too.
    for(const id of ['nav','guild','play'])paintSkin(buildPanelSurface(id,'div'),{});
    canvas.replaceChildren();$('themeSamples').replaceChildren();$('themeParts').replaceChildren();
  }
  function mediaNode(blob,cls){
    const video=blob.type.startsWith('video/'),n=element(video?'video':'img',cls);
    if(video){n.muted=true;n.playsInline=true;n.preload='auto'}else n.alt='';
    n.src=url(blob);return n;
  }
  function paintScene(values,canvas=$('themeScenePreview'),slot=$('themeSlot').value,drawSkin=paintSkin){
    const scene=values.scenes[slot],settings=values.features;
    canvas.classList.toggle('clear-social',scene.panelSkins?.profile?.transparent===true);
    canvas.classList.toggle('flat-search',scene.panelSkins?.search?.transparent===true);
    const fragment=document.createDocumentFragment();
    const back=scene.media?mediaNode(scene.media,'theme-back'):element('img','theme-back');
    if(!scene.media){back.src='assets/'+wallpaperKey(scene.preset)+'.webp';back.alt=''}
    if(back.tagName==='VIDEO')back.onloadedmetadata=()=>{back.currentTime=scene.loop?.start||0};
    if(settings.backgroundMono||settings.backgroundDim)back.style.filter=(settings.backgroundMono?'grayscale('+desaturation(settings)/100+') ':'')+(settings.backgroundDim?'brightness('+brightness(settings)/100+')':'');
    fragment.append(back);
    for(const id of ['nav','play','guild']){
      const n=buildPanelSurface(id,'div');drawSkin(n,scene.panelSkins,settings.dashboardBackground===true);
      if(id==='guild')placeGuild(n,studioLayerRect(scene.studioLayers,'party'));
      fragment.append(n);
    }
    for(const id of ['profile','party']){
      const n=element('div',id==='profile'?'profile':'party-layer');
      for(const child of $('board').querySelector('[data-layer="'+id+'"]').children)n.append(child.cloneNode(true));
      bounds(n,studioLayerRect(scene.studioLayers,id));fragment.append(n);
    }
    const guild=fragment.querySelector('.guild-surface');fragment.append(guild);
    const chat=element('div','chat'),img=element('img');img.src='assets/chat.webp';img.alt='';chat.append(img);fragment.append(chat);
    if(!settings.quietLobby)for(const card of activeCards(scene.cards)){
      if(!card.visible)continue;
      const n=element('img','theme-card');n.alt='';n.src=card.src;bounds(n,card);fragment.append(n);
    }
    for(const w of scene.mediaWidgets||[]){
      if(!w.visible)continue;
      const n=mediaNode(w.media,'theme-picture');n.alt=w.caption;bounds(n,w);fragment.append(n);
    }
    const widgets=element('div');paintWidgets(widgets,widgetEntries(settings,slot));fragment.append(widgets);
    canvas.replaceChildren(fragment);
  }
  function samples(){
    const box=$('themeSamples');box.replaceChildren();
    for(const group of groups){
      const samples=group.parts.filter(p=>selected.has(p.id)&&p.media);
      if(!samples.length)continue;
      const row=element('div','theme-samples'),label=element('h4','',group.title);row.append(label);
      for(const p of samples.slice(0,6)){
        const sample=original?originalSample(p,current):p;
        if(!sample.media){
          if(group.key==='sounds')row.append(element('small','','Штатная реплика Dota'));
        }else if(sample.media.type?.startsWith('audio/')){
          const wrap=element('label','theme-sound-preview',original?sample.name:p.label),n=element('audio');n.controls=true;n.preload='none';n.src=url(sample.media);
          n.volume=Math.max(0,Math.min(1,(sample.volume??100)/100));wrap.append(n);row.append(wrap);
        }else{
          const n=typeof sample.media==='string'?element('img','theme-swatch'):mediaNode(sample.media,'theme-swatch');
          if(typeof sample.media==='string')n.src=sample.media;
          if(n.tagName==='VIDEO'&&sample.loop?.start)n.onloadedmetadata=()=>{n.currentTime=sample.loop.start};
          n.title=p.label;n.setAttribute('aria-label',p.label);row.append(n);
        }
      }
      if(samples.length>6)row.append(element('small','','+'+(samples.length-6)));box.append(row);
    }
  }
  function paint(){
    if(!incoming)return;
    const all=allParts(),ability=all.some(p=>p.id.startsWith('abilities/')&&selected.has(p.id));
    const conflicts=Object.keys(current.abilityIcons||{}).length>0&&Boolean(current.features.personalAbilityIcons)!==incoming.features.personalAbilityIcons;
    const scope=$('themeScope');
    scope.parentElement.hidden=!ability||!conflicts;
    $('themeScopeText').textContent=incoming.features.personalAbilityIcons?'Переключить все иконки проекта в личный HUD':'Переключить все иконки проекта в глобальный режим';
    const fields=selectedChanges(groups,selected,incoming,current,ability&&conflicts&&scope.checked);
    const next=projected(current,fields),tooMany=Object.values(next.abilityAnimations||{}).filter(Boolean).length>8;
    const playlist=selected.has(playlistId)?all.find(p=>p.id===playlistId):null;
    const slot=$('themeSlot'),menu=slot.querySelector('optgroup');
    if(menu){
      menu.hidden=menu.disabled=!playlist;
      if(!playlist&&slot.value.startsWith('menu-'))slot.value='normal';
    }
    if(slot.value.startsWith('menu-')){
      const state=menuScenes(incoming)[Number(slot.value.slice(5))]?.state;
      // F8 changes the movie, while the normal lobby keeps its own layout.
      if(!original&&state)Object.assign(next.scenes.normal,{media:state.media,preset:state.preset,loop:state.loop});
      paintScene(original?current:next,canvas,'normal');
    }else paintScene(original?current:next);
    samples();
    $('themeCompare').setAttribute('aria-pressed',original);
    $('themeCompare').textContent=original?'После применения':'До применения';
    const count=selectedCount();
    $('themeSelectAll').textContent=count===all.length?'Снять всё':'Выбрать всё';
    $('themeSelection').textContent=tooMany?'В проекте получится больше восьми анимаций. Снимите часть иконок.':
      count?'Выбрано '+count+' из '+all.length+(ability&&conflicts&&!scope.checked?' · Сохранится текущий режим иконок проекта.':''):'Выберите компоненты для применения.';
    if(!tooMany&&current.features.includePortrait===false&&all.some(p=>p.id.startsWith('portraits/')&&selected.has(p.id)))
      $('themeSelection').textContent+=' Портреты сохранятся в редакторе. Для сборки включите их в «Моих модах».';
    if(playlist?.incomplete)$('themeSelection').textContent='Часть снимков отсутствует. Снимите отметку «Фоны в игре», чтобы перенести остальные компоненты.';
    else if(playlist&&!tooMany){
      $('themeSelection').textContent+=' Список и правила будут заменены. Ваши снимки останутся в библиотеке.';
      if(current.features.includeLobby===false)$('themeSelection').textContent+=' Для показа включите оформление лобби.';
    }
    $('applyTheme').disabled=busy||!selected.size||tooMany||!!playlist?.incomplete;
    $('saveIncomingTheme').disabled=busy||!selected.size||!!playlist?.incomplete;
    const linked=linkedParts();
    for(const toggle of $('themeParts').querySelectorAll('[data-part]')){
      toggle.disabled=linked.has(toggle.dataset.part);
      toggle.checked=toggle.disabled||selected.has(toggle.dataset.part);
      toggle.parentElement.title=toggle.disabled?'Фон входит в подборку «Фоны в игре».':'';
    }
    for(const top of $('themeParts').querySelectorAll('[data-group]')){
      const g=groups.find(group=>group.key===top.dataset.group),count=g.parts.filter(p=>selected.has(p.id)||linked.has(p.id)).length;
      top.disabled=g.parts.every(p=>linked.has(p.id));
      top.checked=count===g.parts.length;top.indeterminate=count>0&&!top.checked;
    }
  }
  function choices(){
    const holder=$('themeParts');holder.replaceChildren();
    for(const group of groups){
      const section=element('section','theme-group'),top=element('div','theme-group-head'),label=element('label'),box=element('input');
      box.type='checkbox';box.dataset.group=group.key;label.append(box,group.title);
      if(group.key==='playlist'){
        const part=group.parts[0];
        box.onchange=()=>{if(box.checked)selected.add(part.id);else selected.delete(part.id);paint()};
        const summary=element('div','theme-menu-summary',menuSummary(incoming.features));
        if(part.linked.length)summary.append(element('div','','Включены фоны сцен «'+part.linked.map(k=>sceneTitles[k]).join('», «')+'».'));
        top.append(label);section.append(top,summary);holder.append(section);
        continue;
      }
      const list=element('div','theme-part-list');list.hidden=true;
      const expand=button('theme-disclose',String(group.parts.length)+' ▾',()=>{list.hidden=!list.hidden;expand.setAttribute('aria-expanded',!list.hidden)});
      expand.setAttribute('aria-label','Состав: '+group.title);expand.setAttribute('aria-expanded','false');
      box.onchange=()=>{for(const p of group.parts)if(box.checked)selected.add(p.id);else selected.delete(p.id);paint()};
      for(const part of group.parts){
        const line=element('label'),toggle=element('input');toggle.type='checkbox';toggle.dataset.part=part.id;
        toggle.onchange=()=>{if(toggle.checked)selected.add(part.id);else selected.delete(part.id);paint()};
        line.append(toggle,part.label);list.append(line);
      }
      top.append(label,expand);section.append(top,list);holder.append(section);
    }
    if(!groups.length)holder.append(element('p','','В проекте нет оформленных элементов для переноса.'));
  }
  async function open(data,title,description,token,saved){
    const stored=await themeTransaction(storage,'readonly',themeKeys);
    if(token!==request||document.body.dataset.page!=='themes')return;
    release();incoming=data;current={...fallback(),...stored};groups=themeParts(data);selected=new Set(allParts().map(p=>p.id));
    fromLibrary=saved;$('saveIncomingTheme').hidden=saved;
    $('themeTitle').textContent=title;$('themeDescription').textContent=description||'';
    const slot=$('themeSlot'),backgrounds=menuScenes(data);
    slot.querySelector('optgroup')?.remove();
    if(backgrounds.length){
      const menu=element('optgroup');menu.label='Фоны в игре';
      backgrounds.forEach(({name},i)=>menu.append(new Option((i+1)+'. '+name,'menu-'+i)));
      slot.append(menu);
    }
    slot.value=backgrounds.length&&groups.length===1?'menu-0':$('scene').value||'normal';
    $('themeScope').checked=false;original=false;choices();paint();
    $('themeStatus').textContent='';dialog.showModal();
  }
  function report(err){$('themeStatus').textContent=err.name==='QuotaExceededError'?'Недостаточно места для проекта и его отмены.':err.message}
  async function load(source,start){
    const token=++request;$('themeStatus').textContent=start;
    try{const {data,title,description,saved=false}=await source();if(token===request)await open(data,title,description,token,saved)}
    catch(err){if(token===request)report(err)}
  }
  let favoritesOnly=false;
  function showFavorites(only){
    favoritesOnly=only;
    $('myLibrary').setAttribute('aria-pressed',String(!only));
    $('starLibrary').setAttribute('aria-pressed',String(only));
    const grid=$('themeCatalog');
    let shown=0;
    for(const card of grid.children){
      card.hidden=only&&!card.querySelector('.library-star[aria-pressed=true]');
      if(!card.hidden)shown++;
    }
    $('themesEmpty').hidden=only||grid.childElementCount>0;
    $('noStars').hidden=!only||shown>0;
  }
  $('myLibrary').onclick=()=>showFavorites(false);
  $('starLibrary').onclick=()=>showFavorites(true);
  function star(row){
    const toggle=button('library-star',row.favorite?'★':'☆',async()=>{
      toggle.disabled=true;
      try{
        await themeTransaction(storage,'readwrite',[indexKey],(store,data)=>{
          const rows=data[indexKey]||[];
          const current=rows.find(item=>item.key===row.key);
          if(current){current.favorite=!current.favorite;store.put(rows,indexKey)}
        });
        await gallery();
      }catch(err){report(err)}
      finally{toggle.disabled=false}
    });
    toggle.setAttribute('aria-pressed',String(!!row.favorite));
    toggle.title=(row.favorite?'Убрать из избранного · ':'В избранное · ')+row.title;
    toggle.setAttribute('aria-label',toggle.title);
    return toggle;
  }
  bindComparison({storage,paintScene,project,features,release});
  async function gallery(){
    const version=++paintId;
    try{
      const rows=await storage('readonly',s=>s.get(indexKey))||[];
      if(version!==paintId)return;
      const grid=$('themeCatalog'),fragment=document.createDocumentFragment();
      for(const [key,cover] of covers)if(!rows.some(row=>row.key===key)){URL.revokeObjectURL(cover);covers.delete(key)}
      for(const row of rows){
        const get=async()=>{const blob=await storage('readonly',s=>s.get(row.key));if(!blob)throw Error('Тема уже удалена.');return blob};
        const tile=button('theme-tile','',()=>load(async()=>{
          const data=await decode(await get());
          for(const snapshot of data.library)if(row.sources?.[snapshot.key])snapshot.themeSource=row.sources[snapshot.key];
          return {data,title:row.title,description:row.description,saved:true};
        },'Открываем тему…'));
        tile.dataset.themeId=row.key;const photo=element('img');photo.alt='';
        if(row.cover.image){
          if(!covers.has(row.key))covers.set(row.key,URL.createObjectURL(row.cover.image));photo.src=covers.get(row.key);
        }else photo.src='assets/'+row.cover.preset+'.webp';
        const legend=element('span','theme-legend');legend.append(element('strong','',row.title),element('span','theme-blurb',row.description));
        if(row.menu)legend.append(element('span','theme-blurb',row.menu));
        legend.append(element('span','theme-preview-link','Примерить →'));tile.append(photo,legend);
        const card=element('section','theme-card-wrap'),actions=element('div','theme-card-actions');
        actions.append(button('','Сохранить файл',async()=>{
          try{
            const link=element('a'),src=URL.createObjectURL(await get());link.href=src;link.download=row.title.replace(/[<>:"/\\|?*]/g,'-')+'.dotastudio';link.click();
            setTimeout(()=>URL.revokeObjectURL(src),60000);
          }catch(e){report(e)}
        }));
        const remove=button('','Удалить',async()=>{
          if(remove.dataset.confirm!=='yes'){remove.dataset.confirm='yes';remove.textContent='Точно удалить?';return}
          try{await themeTransaction(storage,'readwrite',[indexKey],(s,v)=>{s.put((v[indexKey]||[]).filter(r=>r.key!==row.key),indexKey);s.delete(row.key)});await gallery()}
          catch(e){report(e)}
        });
        actions.prepend(star(row));actions.append(remove);card.append(tile,actions);fragment.append(card);
      }
      grid.replaceChildren(fragment);showFavorites(favoritesOnly);
    }catch(err){report(err)}
  }
  async function undoState(){
    const count=await storage('readonly',s=>s.count(themeUndoKey));$('undoTheme').hidden=!count;
  }
  document.querySelector('.sections [data-page=themes]').addEventListener('click',()=>{gallery();undoState().catch(report)});
  $('themeImport').onclick=()=>$('themeFile').click();
  $('themeChooseBackground').onclick=()=>{document.querySelector('.sections [data-page=lobby]').click();$('file').click()};
  const saveDialog=$('saveThemeDialog');let saving=null,includeMenu;
  function nameTheme(data,title){
    if(!includeMenu){
      includeMenu=element('input');includeMenu.type='checkbox';includeMenu.id='themeIncludeMenu';
      const option=element('label','theme-include-menu');
      option.append(includeMenu,element('span'));
      $('themeSaveForm').querySelector('p').before(option);
    }
    const source=data?.features||features,summary=menuSummary(source);
    includeMenu.checked=!!summary;
    includeMenu.parentElement.hidden=!!data||!summary;
    includeMenu.nextElementSibling.textContent='Сохранить «Фоны в игре»';
    includeMenu.nextElementSibling.append(element('small','',summary));
    $('themeSaveForm').querySelector('p').textContent='Для обложки используем фон сцены или первый фон подборки. Журнал матчей останется в проекте.';
    saving=data;$('themeName').value=title||'';$('themeNote').value='';$('themeSaveError').textContent='';saveDialog.showModal();$('themeName').focus();
  }
  $('themeSaveCurrent').onclick=()=>nameTheme(null,'');
  $('saveIncomingTheme').onclick=()=>{if(incoming&&!fromLibrary)nameTheme(portableTheme(incoming,groups,selected),$('themeTitle').textContent.replace(/\.dotastudio$/i,''))};
  $('themeCancelSave').onclick=()=>saveDialog.close();
  saveDialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
  $('themeSaveForm').onsubmit=async e=>{
    e.preventDefault();const title=$('themeName').value.trim();
    if(!title||busy)return;busy=true;$('themeConfirmSave').disabled=true;$('themeCancelSave').disabled=true;
    try{
      const include=includeMenu.checked,source=saving||await readProject(),parts=themeParts(source);
      const ids=new Set(parts.flatMap(group=>group.parts.map(p=>p.id)));
      if(!include)ids.delete(playlistId);
      if(!ids.size)throw Error(parts.length?'Отметьте «Фоны в игре», чтобы сохранить подборку.':'Оформите хотя бы один элемент проекта, затем сохраните тему.');
      const data=saving||portableTheme(source,parts,ids);
      const blob=await encode(data,false);
      const slot=(saving?$('themeSlot'):$('scene')).value||'normal',backgrounds=menuScenes(data);
      const scene=data.scenes[slot]||backgrounds[Number(slot.slice(5))]?.state||data.scenes.normal;
      const cover=await coverFor(!scene.media&&scene.preset==='stock'&&backgrounds.length?backgrounds[0].state:scene);
      const row={key:'theme:'+crypto.randomUUID(),title,description:$('themeNote').value.trim(),cover,menu:menuSummary(data.features)};
      if(data.library.length)row.sources=Object.fromEntries(data.library.map(item=>[item.key,snapshotSource(item)]));
      await themeTransaction(storage,'readwrite',[indexKey],(s,v)=>{s.put(blob,row.key);s.put([row,...(v[indexKey]||[])],indexKey)});
      saveDialog.close();if(dialog.open)dialog.close();saving=null;favoritesOnly=false;await gallery();$('themeStatus').textContent='Тема сохранена в вашей коллекции.';
      if(document.body.dataset.page==='home')document.querySelector('.sections [data-page=themes]').click();
      $('themeCatalog').scrollIntoView({block:'nearest'});
    }catch(err){$('themeSaveError').textContent=err.message}
    finally{busy=false;$('themeConfirmSave').disabled=false;$('themeCancelSave').disabled=false}
  };
  $('themeFile').onchange=e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    load(async()=>({data:await decode(file),title:file.name,description:'Перенос выбранных компонентов'}),'Проверяем проект…');
  };
  $('closeTheme').onclick=()=>dialog.close();
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
  dialog.addEventListener('close',()=>{incoming=null;release()});
  $('themeSlot').onchange=paint;$('themeScope').onchange=paint;
  $('themeSelectAll').onclick=()=>{const all=allParts();selected=selectedCount()===all.length?new Set():new Set(all.map(p=>p.id));paint()};
  $('themeCompare').onclick=()=>{original=!original;paint()};
  function returnHere(message){
    try{sessionStorage.setItem('studio.theme.return',message)}catch{}
    location.reload();
  }
  $('applyTheme').onclick=async()=>{
    if(busy||!incoming||!selected.size)return;busy=true;$('applyTheme').disabled=true;$('closeTheme').disabled=true;
    const ids=new Set(selected),scope=!$('themeScope').parentElement.hidden&&$('themeScope').checked;
    try{
      await themeTransaction(storage,'readwrite',themeKeys,(s,records)=>applyParts(s,records,fallback(),groups,ids,incoming,scope));
      returnHere('Тема применена к проекту. Чтобы обновить оформление в игре, нажмите «Применить в Dota».');
    }catch(err){$('themeSelection').textContent=err.message;$('applyTheme').disabled=false}
    finally{busy=false;$('closeTheme').disabled=false}
  };
  $('undoTheme').onclick=async()=>{
    if(busy)return;busy=true;$('undoTheme').disabled=true;
    try{await themeTransaction(storage,'readwrite',[...themeKeys,themeUndoKey],undoParts);returnHere('Применение темы отменено.')}
    catch(err){report(err)}finally{busy=false;$('undoTheme').disabled=false}
  };
  let returned='';
  try{returned=sessionStorage.getItem('studio.theme.return');sessionStorage.removeItem('studio.theme.return')}catch{}
  if(returned){document.querySelector('.sections [data-page=themes]').click();$('themeStatus').textContent=returned}
  return (data,title)=>{
    document.querySelector('.sections [data-page=themes]').click();
    return load(async()=>({data,title,description:'Перенос выбранных компонентов'}),'Открываем состав проекта…');
  };
}

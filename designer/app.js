import {musicEnabled,musicSide,setMusicSide} from './music-widget.js';
import {displayedRank,leaderboardNumber} from './profile-options.js';
import {mediaInspector,prepareWidgetFile} from './media-widgets.js';
import {importBackgroundLink} from './gridstudio.js';
import {isMoving,loopCanvas,loopSummary} from './loop-media.js';
import {editLoop} from './loop-editor.js';
import {canvasHistory as history,recordCanvasEdit,discardCanvasEdit,bindSceneUndo,undoCanvasEdit as undo} from './canvas-history.js';
import {bindWidgetSceneObjects} from './widget-scene-objects.js';
import {bindProjectActions} from './project-actions.js';
import {widgetKey,canvasWidgetRect,setCanvasWidgetPosition,snapshotWidgetPosition,restoreWidgetPosition,widgetProperties} from './canvas-widgets.js';
import {bindLoadout} from './loadout.js';
import {bindPanelEditor} from './panel-editor.js';
import {panelSpec,skinState} from './panel-skins.js';
import {defaultLobbyScene as defaults,layerAnchorHeight,studioLayerRect,studioLayers} from './lobby-layers.js';
import {lobbyCards,activeCards,currentCards,cardRect,maxCardWidth} from './lobby-cards.js';
import {applySceneWidgets,bindSceneRules,captureSceneWidgets,resolveJournalScene,withSceneWidgets} from './scene-rules.js';
import {readAbilityMedia} from './heroes.js';
import {readItemIcons} from './items.js';
import {bindProjectTransfer} from './transfer.js';
import {paintWidgets,widgetEntries} from './widgets.js';
import {bindWorkspace} from './workspace.js';
import { setupSections } from './sections.js';
import { makePack, movieFor } from './pack.js';
import {collectLiveScenes} from './live-scenes.js';
import { readPortrait,readHeroPortraits } from './portrait.js';
import { encodePortrait } from './encode-portrait.js';
const $=id=>document.getElementById(id);
$('sceneSelect').append($('scene'));
const inspector=document.querySelector('.inspect');
const showInspector=show=>{inspector.hidden=!show;$('toggleProperties').setAttribute('aria-expanded',String(show))};
$('closeprops').onclick=()=>{showInspector(false);$('toggleProperties').focus()};
$('toggleProperties').onclick=()=>{if(!editing)setMode(true);else showInspector(inspector.hidden)};

const catalog=lobbyCards.map(c=>[c.id,c.title]);
const social={profile:['Профиль и друзья','assets/profile-head.webp'],party:['Группа','assets/party-neutral.webp']};
const project={normal:defaults(),win:defaults(),loss:defaults()};
let active='normal',selection='background',snap=true,reference=false,drag=null,assetUrl=null,revision=0;
let editing=false;
function setMode(edit){
  if(drag)return;
  editing=edit;
  if(!edit)document.dispatchEvent(new Event('studio-close-widget-dock'));
  showInspector(edit);
  document.body.classList.toggle('editing',edit);
  $('viewMode').setAttribute('aria-pressed',!edit);
  $('editMode').setAttribute('aria-pressed',edit);
  $('board').classList.remove('zones');
  $('zones').setAttribute('aria-pressed',false);
  render();
}
$('viewMode').onclick=()=>setMode(false);
$('editMode').onclick=()=>setMode(true);
document.querySelector('.sections [data-page=lobby]').addEventListener('click',()=>setMode(true));
$('board').addEventListener('pointerdown',()=>{$('board').dataset.input='pointer'},true);
document.addEventListener('keydown',()=>{$('board').dataset.input='keyboard'},true);
import {presetNames,wallpaperKey} from './lobby-presets.js';
const themeFor=state=>[Object.hasOwn(presetNames,state.preset)?presetNames[state.preset]:presetNames.stock,wallpaperKey(state.preset)];
const wallpaper=state=>'assets/'+themeFor(state)[1]+'.webp';
const moviePath=state=>'assets/'+themeFor(state)[1]+'.webm';
const milanaFile='Милана Стар (с видосов).webm';
const db=await new Promise((resolve,reject)=>{
  const r=indexedDB.open('DotaStudio.Designer',1);
  r.onupgradeneeded=()=>r.result.createObjectStore('project');
  r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
});
function storage(mode,action){
  return new Promise((ok,fail)=>{const tx=db.transaction('project',mode,mode==='readwrite'?{durability:'strict'}:{});const req=action(tx.objectStore('project'));tx.oncomplete=()=>ok(req.result);tx.onabort=()=>fail(tx.error);});
}
import {finishDraft,saveDraft,validDraft} from './resume.js';
import {stageComparison} from './comparison.js';
import {stageFeatureState} from './feature-state.js';
const recovered=validDraft(await finishDraft(storage).catch(()=>null));
const saved=await storage('readonly',s=>s.get('scenes'));
if(saved)for(const key of Object.keys(project)){
  const previous=saved[key];if(previous?.cards?.length!==3)continue;
  const oldDefaults=previous.cards.every((c,i)=>c.x===1558/19.2&&c.y===(i===2?600:100)/10.8&&c.w===330/19.2&&c.visible===(i===1));
  project[key]={...previous,preset:previous.preset||'stock',cards:!previous.preset&&oldDefaults?defaults().cards:currentCards(previous.cards)};
}
const model=()=>project[active];
const lastView=await storage('readonly',s=>s.get('workspaceView'));
if(lastView&&Object.hasOwn(project,lastView.scene))active=lastView.scene;
$('scene').value=active;
let hasWorked=!!(lastView||saved),statusTimer;
function rememberScene(){
  hasWorked=true;
  storage('readwrite',s=>s.put({scene:active},'workspaceView')).catch(()=>status('Не удалось сохранить выбранную сцену'));
}
function status(text){
  clearTimeout(statusTimer);$('status').textContent=text;
  $('status').classList.toggle('shown',!!text);
  statusTimer=setTimeout(()=>$('status').classList.remove('shown'),4500);
}
function save(withWidgets=false){
  rememberScene();document.dispatchEvent(new Event('studio-scene-change'));
  const current=++revision;
  const written=saveDraft(storage,project,active,withWidgets?features:null).then(()=>{if(current===revision){
    const n=$('sceneSaveFeedback');n.textContent='Сохранено';clearTimeout(save.notice);
    save.notice=setTimeout(()=>{n.textContent=''},2200);
  }return true},()=>{status('Ошибка локального сохранения');return false});
  $('undo').disabled=!history.length;
  return written;
}
function checkpoint(){recordCanvasEdit([active,structuredClone(model())])}
bindSceneUndo(([scene,state,widgets,position])=>{active=scene;$('scene').value=scene;project[scene]=state;
  if(widgets){applySceneWidgets(features,scene,widgets);document.dispatchEvent(new Event('studio-widgets-change'))}
  if(position){restoreWidgetPosition(features,scene,position);selection='widget:'+position.key;document.dispatchEvent(new Event('studio-widgets-change'))}
  render();save(!!(widgets||position))});
document.addEventListener('studio-canvas-history',()=>{$('undo').disabled=!history.length});
$('undo').onclick=undo;
document.onkeydown=e=>{if(document.body.dataset.page==='lobby'&&editing&&!document.querySelector('dialog[open]')&&e.ctrlKey&&e.key.toLowerCase()==='z'&&!e.target.matches('input,textarea,select')){e.preventDefault();undo()}};
function btn(label,click){const b=document.createElement('button');b.textContent=label;b.onclick=click;return b}
function photo(path){const img=new Image();img.alt='';img.src=path;img.draggable=false;return img}
function inspectSceneObject(id){
  if(document.body.dataset.page!=='lobby')document.querySelector('.sections [data-page=lobby]').click();
  document.dispatchEvent(new Event('studio-close-widget-dock'));
  if(!editing)setMode(true);selection=id;showInspector(true);render();
}
async function setSceneTransparency(id,enabled,slot=active){
  const scene=project[slot];
  if(!scene)return false;
  const previous=scene.panelSkins?.[id];
  if((previous?.transparent===true)===enabled)return true;
  // Live mode uses the normal lobby's panel styles even when editing a different scene.
  const edit=recordCanvasEdit([slot,structuredClone(scene)]);
  const skins=scene.panelSkins??={};
  const next={...previous};
  if(enabled)next.transparent=true;
  else delete next.transparent;
  if(Object.keys(next).length)skins[id]=next;else delete skins[id];
  render();
  if(await save())return true;
  discardCanvasEdit(edit);
  if(project[slot]===scene && scene.panelSkins===skins && (skins[id]===next || (!Object.keys(next).length && !skins[id]))){
    if(previous)skins[id]=previous;else delete skins[id];
    render();
  }
  return false;
}
const panelEditor=bindPanelEditor({board:$('board'),model,status,setSceneTransparency,sharedBackground:()=>features.dashboardBackground===true,select(id){
  if(!reference)inspectSceneObject(id);
},apply(id,value){
  checkpoint();const skins=model().panelSkins??={};const safe=skinState(value,id);
  if(Object.keys(safe).length)skins[id]=safe;else delete skins[id];
  render();save();
}});
function layer(id,label,path){
  const item=btn(label,()=>{selection=id;showInspector(true);render();if(catalog.some(([key])=>key===id))focusLayer(id)});item.prepend(photo(path));item.setAttribute('aria-pressed',selection===id);return item;
}
const cardArt=id=>'assets/ground-'+id+'.webp';
const cardDestinations={patch:'Открывает карточку Trove of Terror.',carnival:'Открывает магазин события Dark Carnival.'};
function layers(){
  const pickerLayer=btn('Кнопка «Фон»',()=>inspectSceneObject('picker'));pickerLayer.setAttribute('aria-pressed',String(selection==='picker'));
  $('layerPicker').querySelector('summary').textContent='Слои · '+(widgetKey(selection)?widgetEntries(features,active).find(e=>e.key===widgetKey(selection))?.title||'Виджет':Object.fromEntries(catalog)[selection]||social[selection]?.[0]||panelSpec[selection]?.title||({music:'Сейчас играет',picker:'Кнопка фона',chat:'Чат группы',background:'Фон'})[selection]);
  $('layers').replaceChildren(layer('background','Фон',wallpaper(model())),...(musicEnabled()?[btn('Сейчас играет',()=>inspectSceneObject('music'))]:[]),...(features.sceneRulesLive&&features.backgroundButtons?.length?[pickerLayer]:[]),...Object.entries(social).map(([id,[label,path]])=>layer(id,label,path)),...Object.entries(panelSpec).map(([id,s])=>layer(id,s.title,s.stock)),...catalog.map(([id,label],i)=>{
    const item=layer(id,label,cardArt(id));item.dataset.selectLayer=id;
    if(model().cards[i].visible!==false)return item;
    const group=document.createElement('span');group.className='hidden-layer-group';
    item.title=label+' · скрыта';item.classList.add('layer-hidden');
    const restore=btn('Вернуть',()=>{selection=id;changeCardVisibility(id,true);focusLayer(id)});
    restore.dataset.restoreLayer=id;restore.ariaLabel='Вернуть на экран: '+label;group.append(item,restore);return group;
  }),...widgetEntries(features,active).map(e=>btn(e.title,()=>inspectSceneObject('widget:'+e.key))),...(model().mediaWidgets||[]).map(w=>btn(w.caption||'Картинка',()=>inspectSceneObject('media:'+w.id))));
}
$('layers').addEventListener('click',()=>$('layerPicker').open=false);
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#layerPicker'))$('layerPicker').open=false});
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.key!=='Delete'||document.body.dataset.page!=='lobby'||!editing||reference||drag||document.querySelector('dialog[open]'))return;
  if((e.target!==document.body&&!e.target.closest('#layers,#props'))||e.target.matches('input,textarea,select,[contenteditable=true]'))return;
  if(catalog.some(([id])=>id===selection)&&rect(selection).visible){
    e.preventDefault();changeCardVisibility(selection,false);focusLayer(selection);
  }
});
function focusLayer(id){
  const node=$('board').querySelector('[data-layer="'+id+'"]');
  if(node&&!node.hidden)node.focus({preventScroll:true});else $('layers').querySelector('[data-restore-layer="'+id+'"]')?.focus({preventScroll:true});
}
function changeCardVisibility(id,visible){
  const i=catalog.findIndex(([key])=>key===id);
  if(i<0||!editing||reference||model().cards[i].visible===visible)return;
  checkpoint();model().cards[i].visible=visible;render();save();
}
const hideCardButton=btn('Убрать с экрана',()=>{const id=selection;changeCardVisibility(id,false);focusLayer(id)});
hideCardButton.id='canvasHideCard';hideCardButton.type='button';hideCardButton.hidden=true;$('board').append(hideCardButton);
function cardAction(){
  const available=editing&&!reference&&!drag&&catalog.some(([id])=>id===selection)&&rect(selection).visible;
  hideCardButton.hidden=!available;if(!available)return;
  const r=rect(selection);hideCardButton.style.left=Math.min(91,Math.max(1,(r.x+r.w/2)/19.2))+'%';
  hideCardButton.style.top=(r.y/10.8)+'%';hideCardButton.dataset.inside=r.y<68?'true':'false';
}
function geometry(node,r){
  if(node.dataset.layer==='party')panelEditor.moveParty(r);
  Object.assign(node.style,{left:r.x/19.2+'%',top:r.y/10.8+'%',width:r.w/19.2+'%',height:r.h/10.8+'%'});
  node.hidden=r.visible===false;
}
function rect(id,state=model()){
  if(id.startsWith('media:'))return state.mediaWidgets?.find(w=>w.id===id.slice(6));
  if(widgetKey(id))return canvasWidgetRect(features,active,id);
  if(id==='music'&&!state.studioLayers?.music&&musicSide()==='left')return {...studioLayerRect(null,id),x:24};
  if(id==='picker'||id==='music'||social[id])return studioLayerRect(state.studioLayers,id);
  return activeCards(state.cards).find(card=>card.id===id);
}
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
function setRect(id,r){
  const key=widgetKey(id);
  if(key){
    const x=clamp(Math.round(r.x),0,1920-r.w),y=clamp(Math.round(r.y),0,1080-r.h);
    setCanvasWidgetPosition(features,active,key,x,y);return {...r,x,y};
  }
  if(id.startsWith('media:')){Object.assign(rect(id),{x:r.x,y:r.y});return rect(id)}
  if(id==='picker'||id==='music'){model().studioLayers=studioLayers({...model().studioLayers,[id]:{x:r.x,y:r.y}});return rect(id)}
  const state=model();
  if(!social[id]){
    const slot=catalog.findIndex(([key])=>key===id),card=cardRect(slot,r);
    state.cards=currentCards(state.cards);
    Object.assign(state.cards[slot],{x:card.x/19.2,y:card.y/10.8,w:card.w/19.2});
    return card;
  }
  const {w,h}=r;
  const x=clamp(Math.round(r.x),0,Math.floor(1920-w)),y=clamp(Math.round(r.y),0,Math.floor(1080-layerAnchorHeight(id,h)));
  state.studioLayers=studioLayers({...state.studioLayers,[id]:{x,y}});
  return {x,y,w,h,visible:r.visible};
}
function moveObject(id,r){
  const key=widgetKey(id),old=rect(id);
  const x=clamp(Math.round(r.x),0,Math.floor(1920-r.w)),y=clamp(Math.round(r.y),0,Math.floor(1080-layerAnchorHeight(id,r.h)));
  if(old.x===x&&old.y===y)return;
  checkpoint();if(key)history[history.length-1][3]=snapshotWidgetPosition(features,active,key);
  setRect(id,{...r,x,y});render();if(key)document.dispatchEvent(new Event('studio-widgets-change'));save(!!key);
}
function decorate(node,id,state){
  geometry(node,rect(id,state));
  node.classList.toggle('selected',editing&&!reference&&selection===id);
  node.disabled=reference||!editing;
  node.setAttribute('aria-pressed',String(editing&&!reference&&selection===id));
}
function initObject(node,id,label){
  node.ariaLabel=label;if(!widgetKey(id))node.dataset.layer=id;node.title=label;
  node.onpointerdown=e=>startDrag(e,id,node);
  node.onclick=e=>{
    if(reference||!editing||e.detail>0)return;
    selection=id;showInspector(true);render();
    if(!e.detail)node.focus({preventScroll:true});
  };
  node.onkeydown=e=>{
    const vectors={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    if(!editing||reference)return;
    if(e.key==='Delete'&&id==='music'){e.preventDefault();setMusicSide('off');return}
    if(e.key==='Delete'&&(widgetKey(id)||id.startsWith('media:'))){
      e.preventDefault();selection=id;
      if(widgetKey(id))document.dispatchEvent(new CustomEvent('studio-reset-widget',{detail:widgetKey(id)}));
      else removeMedia();
      return;
    }
    if(e.key==='Delete'&&catalog.some(([key])=>key===id)){
      e.preventDefault();selection=id;changeCardVisibility(id,false);focusLayer(id);return;
    }
    if(!Object.hasOwn(vectors,e.key))return;
    e.preventDefault();const [dx,dy]=vectors[e.key],r=rect(id),step=e.shiftKey?10:1;
    selection=id;showInspector(true);moveObject(id,{...r,x:r.x+dx*step,y:r.y+dy*step});
  };
}
function renderCards(state){
  if(!$('cards').children.length){
    const music=btn('Сейчас играет',()=>{});music.type='button';music.className='lobby-object music-preview';
    $('board').append(music);initObject(music,'music','Музыкальный виджет');
    const picker=btn('Фон',()=>{});picker.type='button';picker.className='lobby-object picker-preview';$('board').append(picker);initObject(picker,'picker','Кнопка «Фон»');
    for(const [id,label] of catalog){
      const node=document.createElement('button');node.type='button';node.className='card lobby-object';
      node.append(photo(cardArt(id)));initObject(node,id,label);$('cards').append(node);
    }
    for(const [id,[label]] of Object.entries(social))initObject($('board').querySelector('[data-layer="'+id+'"]'),id,label);
  }
  for(const node of $('board').querySelectorAll('.lobby-object')){decorate(node,node.dataset.layer,state);if(node.dataset.layer==='music')node.hidden=reference||!musicEnabled(); if(node.dataset.layer==='picker')node.hidden=reference||!features.backgroundButtons?.length||!features.sceneRulesLive||(!editing&&features.pickerHidden===true)}
}
function startDrag(e,id,node){
  if(!editing||reference||e.button!==0||drag)return;
  document.dispatchEvent(new Event('studio-close-widget-dock'));
  e.preventDefault();selection=id;layers();props();hideCardButton.hidden=true;
  for(const n of $('board').querySelectorAll('.lobby-object,#lobbyWidgets .studio-widget')){
    n.classList.toggle('selected',n===node);n.setAttribute('aria-pressed',String(n===node));
  }
  const initial=rect(id),board=$('board').getBoundingClientRect(),scene=active;
  drag={x:e.clientX,y:e.clientY,next:initial,initial,id,scene,moved:false,pointer:e.pointerId,node};
  node.setPointerCapture(e.pointerId);node.focus({preventScroll:true});
  const move=ev=>{
    if(!drag||ev.pointerId!==drag.pointer)return;
    const dx=ev.clientX-drag.x,dy=ev.clientY-drag.y;
    if(!drag.moved&&Math.hypot(dx,dy)<3)return;
    drag.moved=true;
    let x=initial.x+dx*1920/board.width,y=initial.y+dy*1080/board.height;
    const cx=(1920-initial.w)/2,cy=(1080-initial.h)/2;
    const sx=snap&&!ev.altKey&&Math.abs(x-cx)*board.width/1920<6,sy=snap&&!ev.altKey&&Math.abs(y-cy)*board.height/1080<6;
    drag.next={...initial,x:Math.round(clamp(sx?cx:x,0,1920-initial.w)),y:Math.round(clamp(sy?cy:y,0,1080-layerAnchorHeight(id,initial.h)))};
    geometry(node,drag.next);updateFields(drag.next);
    $('gx').style.display=sx?'block':'';$('gy').style.display=sy?'block':'';
  };
  const up=ev=>{if(drag?.pointer===ev.pointerId)endDrag(true)};
  const cancel=ev=>{if(drag?.pointer===ev.pointerId)endDrag(false)};
  window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);window.addEventListener('pointercancel',cancel);
  drag.cleanup=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',cancel)};

}
function endDrag(commit){
  if(!drag)return;
  const last=drag;drag=null;last.cleanup?.();
  if(last.node.hasPointerCapture(last.pointer))last.node.releasePointerCapture(last.pointer);
  $('gx').style.display=$('gy').style.display='';
  if(last.scene===active&&commit){
    if(!last.moved)showInspector(true);
    if(last.moved)moveObject(last.id,last.next);
  }
  render();
}
window.addEventListener('blur',()=>endDrag(false));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&drag){e.preventDefault();endDrag(false)}});
function updateFields(r){for(const key of ['x','y','w'])if($(key))$(key).value=Math.round(r[key])}
function props(){
  const pane=$('props');pane.replaceChildren();const heading=document.createElement('h3');pane.append(heading);
  const chosen=widgetKey(selection);
  if(selection.startsWith('media:')){mediaInspector(pane,heading,rect(selection),changeMedia,()=>removeMedia());return}
  if(chosen){
    widgetProperties(pane,heading,chosen,rect(selection),r=>moveObject(selection,r));
    const size=document.createElement('input'),label=document.createElement('label');
    label.textContent='Размер, %';label.append(size);
    size.type='number';size.min=40;size.max=180;size.step=1;size.required=true;size.id='canvasWidgetSize';
    size.value=Math.round(rect(selection).scale*100);
    size.onchange=()=>{if(size.reportValidity())document.dispatchEvent(new CustomEvent('studio-scale-widget',{detail:{key:chosen,scale:size.valueAsNumber/100}}))};
    pane.append(label);
    const reset=btn('Удалить виджет со сцены',()=>{
      document.dispatchEvent(new CustomEvent('studio-reset-widget',{detail:chosen}));
      status('Виджет убран из этой сцены. Доступна отмена.');
    });
    reset.title='Убрать виджет из этой сцены, как в чистой Dota';
    reset.id='canvasResetWidget';pane.append(reset);return;
  }
  if(selection==='music'){
    heading.textContent='Сейчас играет';
    const help=document.createElement('p');help.textContent='Перетащите карточку. Стрелки сдвигают её на 1 пиксель, Shift со стрелками — на 10. Соберите и примените проект.';
    pane.append(help,btn('Настройки музыки…',()=>{
      $('lobbyEditWidgets').click();
      document.dispatchEvent(new CustomEvent('studio-select-widget',{detail:'music'}));
    }),btn('По центру',()=>moveObject('music',{...rect('music'),x:790,y:482})),btn('Вернуть положение из настроек',()=>{
      checkpoint();delete (model().studioLayers||{}).music;render();save();
    }),btn('Убрать из лобби',()=>setMusicSide('off')));return;
  }
  if(selection==='picker'){
    heading.textContent='Кнопка «Фон»';
    const help=document.createElement('p');help.textContent='Перетащите кнопку в лобби. Для точной настройки используйте стрелки.';pane.append(help,btn('Настроить кнопку…',async()=>{await $('sceneRules').onclick('backgrounds');if($('sceneRulesDialog').open)$('pickerKey').focus()}),btn('По умолчанию',()=>moveObject('picker',{...rect('picker'),x:908,y:66})));return;
  }
  if(selection==='chat'){
    heading.textContent='Чат группы';const text=document.createElement('p');text.className='layer-scope';
    text.textContent='Положение и внешний вид чата задаёт Dota. В этой области можно настроить фон лобби.';pane.append(text,btn('Настроить фон лобби',()=>inspectSceneObject('background')));return;
  }
  function featureSwitch(key,label){
    const native=$(key+'Enabled');
    const control=document.createElement('label'),input=document.createElement('input');
    control.className='lobby-feature-switch';input.id=key+'LobbySwitch';input.type='checkbox';input.checked=native.checked;
    input.onchange=async()=>{
      input.disabled=true;native.checked=input.checked;
      try{await native.onchange()}finally{input.checked=native.checked;input.disabled=false;}
    };
    control.append(input,document.createTextNode(label));pane.append(control);
  }
  if(Object.hasOwn(panelSpec,selection)){
    panelEditor.inspect(selection,pane,heading);
    if(selection==='play')featureSwitch('compactRanked','Прозрачная панель «Играть»');
    return;
  }
  if(selection==='background'){
    heading.textContent='Фон лобби';
    const reset=()=>{checkpoint();model().media=null;delete model().loop;render();save()};
    backgroundShelf.mount(pane,model());
    if(!model().media&&model().preset!=='stock')pane.append(btn('Вернуть стандартный фон',()=>{
      checkpoint();model().preset='stock';delete model().loop;render();save();
    }));
    const selected=model().media?.name===milanaFile&&model().media.type==='video/webm';
    const milana=btn('Фон Милана Стар ',async()=>{
      if(selected){reset();$('milanaBackground')?.focus();return}
      const scene=active,version=revision;
      milana.disabled=true;
      try{
        const response=await fetch('assets/milana.webm');
        if(!response.ok)throw Error();
        const file=new File([await response.blob()],milanaFile,{type:'video/webm'});
        if(scene!==active||version!==revision||!milana.isConnected)return;
        if(await importFile(file))$('milanaBackground')?.focus();
      }catch{status('Не удалось открыть встроенный фон «Милана Стар».')}
      finally{milana.disabled=false}
    });
    milana.id='milanaBackground';milana.setAttribute('aria-pressed',String(selected));
    milana.title=selected?'Убрать фон из этой сцены':'Поставить видео на фон этой сцены';
    const source=document.createElement('span');source.textContent='(с видосов)';
    milana.append(source);pane.append(milana);
    featureSwitch('dashboardBackground','Тот же фон на вкладках и за героем');
    if(model().media&&!selected){pane.append(btn('Убрать файл фона',reset));const info=document.createElement('p');info.textContent=model().media.name||'Свой фон';pane.append(info)}
    pane.append(btn('Выбрать файл…',()=>$('file').click()),btn('Вставить ссылку…',()=>{
      $('gridMessage').textContent='';$('gridDialog').showModal();$('gridUrl').focus();
    }));
    pane.append(btn('Фоны в игре…',async()=>{
      await $('sceneRules').onclick('backgrounds');
      if($('sceneRulesDialog').open)$('backgroundAdd').focus();
    }));
    if(!model().media||isMoving(model().media)){
      const edit=btn('Настроить повтор видео…',()=>{
        const scene=active,state=model(),source=state.media||moviePath(state);
        editLoop({source,loop:state.loop,title:state.media?.name||themeFor(state)[0],save:loop=>{
          if(active!==scene||model()!==state||(state.media||moviePath(state))!==source)throw Error('Фон изменился. Откройте монтаж ещё раз.');
          checkpoint();if(loop)state.loop=loop;else delete state.loop;render();save();
        }});
      });
      edit.id='lobbyLoop';const description=document.createElement('small');description.textContent=loopSummary(model().loop);pane.append(edit,description);
    }
    return;
  }
  const id=selection,isSocial=!!social[id],index=catalog.findIndex(([key])=>key===id);
  const r=rect(id);heading.textContent=isSocial?social[id][0]:catalog[index][1];
  const detail=document.createElement('p');detail.className='layer-scope';
  detail.textContent=isSocial?(id==='profile'?'Игровой слой · мини-профиль, поиск и список друзей перемещаются вместе.':'Игровой слой · нижняя строка группы перемещается отдельно.'):'Игровой слой · '+cardDestinations[id];
  pane.append(detail);
  if(id==='profile'){
    const enabled=model().panelSkins?.profile?.transparent===true;
    const toggle=btn(enabled?'Вернуть подложку':'Убрать подложку',()=>setSceneTransparency('profile',!enabled));
    toggle.id='profileClear';toggle.setAttribute('aria-pressed',String(enabled));pane.append(toggle);
    const flat=model().panelSkins?.search?.transparent===true;
    const flatSearch=btn('Плоский поиск',()=>setSceneTransparency('search',!flat));
    flatSearch.id='flatSearch';flatSearch.setAttribute('aria-pressed',String(flat));pane.append(flatSearch);
  }
  if(!isSocial&&features.quietLobby){
    const notice=document.createElement('p');notice.textContent='Фишка «Скрыть афиши» действует во всех сценах.';
    pane.append(notice,btn('Перейти к отдельным афишам',async()=>{
      await storage('readwrite',s=>s.put({...features,quietLobby:false},'features'));
      features.quietLobby=false;document.body.classList.remove('quietLobby');render();document.dispatchEvent(new Event('studio-scene-change'));
    }));
  }
  const fields=document.createElement('div');fields.className='insfields';
  for(const [key,label] of [['x','X, px'],['y','Y, px'],...(!isSocial?[['w','Ширина, px']]:[])]){
    const l=document.createElement('label'),input=document.createElement('input');l.textContent=label;input.type='number';input.id=key;input.step='1';
    input.min=key==='w'?115:0;input.max=key==='w'?maxCardWidth(index):key==='x'?Math.floor(1920-r.w):Math.floor(1080-layerAnchorHeight(id,r.h));
    input.onchange=()=>{if(!Number.isFinite(input.valueAsNumber)){updateFields(r);return}checkpoint();setRect(id,{...rect(id),[key]:input.valueAsNumber});render();save()};
    l.append(input);fields.append(l);
  }
  pane.append(fields);updateFields(r);
  if(!isSocial){
    const l=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=r.visible;
    check.onchange=()=>changeCardVisibility(id,check.checked);l.append(check,' Показывать в меню');pane.append(l);
    const toggle=btn(r.visible?'Убрать с экрана':'Вернуть на экран',()=>{changeCardVisibility(id,!r.visible);focusLayer(id)});
    toggle.id='toggleCardVisibility';pane.append(toggle);
  }
  pane.append(btn('По центру',()=>{checkpoint();setRect(id,{...r,x:(1920-r.w)/2,y:(1080-r.h)/2});render();save()}));
  const stockCard=isSocial?null:defaults().cards[index];
  const reset=btn('По умолчанию',()=>{
    checkpoint();
    if(isSocial)delete model().studioLayers[id];
    else {model().cards=currentCards(model().cards);model().cards[index]=stockCard;}
    render();save();
  });
  reset.id='canvasResetLayer';reset.disabled=isSocial?!studioLayers(model().studioLayers)[id]:
    ['x','y','w','visible'].every(key=>currentCards(model().cards)[index][key]===stockCard[key]);
  reset.title=isSocial?'Вернуть штатное положение':'Вернуть штатное положение, размер и видимость';
  pane.append(reset);
}
let lastBackground,lastLoop;
function background(state){
  const media=state.media,key=media||moviePath(state);
  const loop=state.loop,tag=loop?loop.start+'-'+loop.end:'';
  if(lastBackground===key&&lastLoop===tag)return;lastBackground=key;lastLoop=tag;
  $('back').firstElementChild?.closeLoop?.();
  $('back').replaceChildren();if(assetUrl)URL.revokeObjectURL(assetUrl);assetUrl=null;
  if(loop){$('back').append(loopCanvas(key,loop));return;}
  const film=!media||media.type.startsWith('video/');
  const el=document.createElement(film?'video':'img');
  if(media)assetUrl=URL.createObjectURL(media);
  if(film){el.muted=true;el.autoplay=document.body.dataset.page==='lobby'&&!document.hidden&&!matchMedia('(prefers-reduced-motion: reduce)').matches;el.loop=true;el.playsInline=true;if(!media)el.poster=wallpaper(state)}
  el.src=assetUrl||key;$('back').append(el);
}
function syncPlayback(){
  const video=$('back').querySelector('video');if(!video)return;
  if(document.hidden||document.body.dataset.page!=='lobby'||matchMedia('(prefers-reduced-motion: reduce)').matches)video.pause();
  else video.play().catch(()=>{});
}
new MutationObserver(()=>{if(document.body.dataset.page!=='lobby')endDrag(false);syncPlayback()})
  .observe(document.body,{attributes:true,attributeFilter:['data-page']});
document.addEventListener('visibilitychange',syncPlayback);
const mediaNodes=new Map();
function paintMediaWidgets(state){
  const list=state.mediaWidgets||[];
  for(const [id,rec] of mediaNodes)if(!list.some(w=>w.id===id)){rec.node.remove();URL.revokeObjectURL(rec.url);mediaNodes.delete(id)}
  for(const w of list){
    let rec=mediaNodes.get(w.id);
    if(!rec){
      const node=document.createElement('button');node.type='button';node.className='custom-media-widget';
      node.append(new Image(),document.createElement('span'));$('board').append(node);
      initObject(node,'media:'+w.id,'Картинка');rec={node};mediaNodes.set(w.id,rec);
    }
    if(rec.file!==w.media){if(rec.url)URL.revokeObjectURL(rec.url);rec.file=w.media;rec.url=URL.createObjectURL(w.media);rec.node.firstChild.src=rec.url}
    rec.node.lastChild.textContent=w.caption;rec.node.title=w.caption||'Картинка';
    geometry(rec.node,w);rec.node.disabled=!editing||reference;rec.node.setAttribute('aria-pressed',String(selection==='media:'+w.id));
  }
}
function changeMedia(values){
  checkpoint();Object.assign(rect(selection),values);render();save();
}
function removeMedia(){
  checkpoint();model().mediaWidgets=model().mediaWidgets.filter(w=>w.id!==selection.slice(6));selection='background';render();save();
}
document.addEventListener('studio-add-media',()=>{
  const input=document.createElement('input');input.type='file';input.accept='image/png,image/jpeg,image/webp,image/gif';input.id='widgetMediaFile';
  const state=model();input.hidden=true;document.body.append(input);input.oncancel=()=>input.remove();
  input.onchange=async()=>{
    try{if(!input.files[0])return;const w=await prepareWidgetFile(input.files[0]);if(state!==model())return;
      checkpoint();(state.mediaWidgets??=[]).push(w);inspectSceneObject('media:'+w.id);save();
    }catch(error){status(error.message)}finally{input.remove()}
  };input.click();
});
function render(){
  if(selection.startsWith('media:')&&!rect(selection))selection='background';
  const state=reference?defaults():model();$('back').style.backgroundImage='url('+wallpaper(state)+')';
  const chat=$('board').querySelector('.chat');
  chat.disabled=!editing||reference;chat.setAttribute('aria-pressed',String(!chat.disabled&&selection==='chat'));
  const profile=$('board').querySelector('.profile');
  let badge=profile.querySelector('.preview-own-rank');
  const rank=features.ownRank&&!reference?displayedRank(features):null;
  if(rank){
    if(!badge){badge=document.createElement('span');badge.className='preview-own-rank';profile.append(badge)}
    const pip=rank.tier<8?'url("assets/ranks/pip'+rank.stars+'.webp"),':'';
    badge.style.backgroundImage=pip+'url("assets/ranks/'+rank.badge+'.webp")';badge.replaceChildren();if(rank.place)badge.append(leaderboardNumber(rank.place));
  }else badge?.remove();
  profile.classList.toggle('has-own-rank',!!rank);
  background(state);paintMediaWidgets(state);updateWidgetOverlay();renderCards(state);panelEditor.draw(state,selection,editing,reference);layers();props();cardAction();$('title').textContent=$('scene').selectedOptions[0].textContent;
  document.dispatchEvent(new Event('studio-scene-change'));
}
async function importFile(file,signal){
  if(!file||reference)return;
  if(!/^(image|video)\//.test(file.type)){status('Выберите изображение, GIF или видео');return}
  const scene=active,revisionWhenOpened=revision;
  const url=URL.createObjectURL(file),el=document.createElement(file.type.startsWith('video/')?'video':'img');
  try{
    await new Promise((ok,fail)=>{el.onload=el.onloadeddata=ok;el.onerror=fail;el.src=url});
    if(signal?.aborted)return;
    if(active!==scene||revision!==revisionWhenOpened){status('Сцена изменилась. Перетащите файл ещё раз.');return}
    if(!editing)setMode(true);
    checkpoint();model().media=file;delete model().loop;selection='background';render();save();return true;
  }catch{status('Не удалось открыть этот файл')}finally{el.removeAttribute('src');URL.revokeObjectURL(url)}
}
let gridRequest;
$('gridClose').onclick=()=>$('gridDialog').close();
$('gridDialog').onclose=()=>{if($('gridDialog').open)return;gridRequest?.abort();gridRequest=null;$('gridSubmit').disabled=false};
$('gridImport').onsubmit=async e=>{
  e.preventDefault();
  if(gridRequest)return;
  const link=$('gridUrl').value.trim(),scene=active,startRevision=revision;
  const request=new AbortController();gridRequest=request;$('gridSubmit').disabled=true;
  $('gridMessage').textContent='Загружаем фон…';
  try{
    const media=await importBackgroundLink(link,request.signal);
    if(active!==scene||revision!==startRevision)throw Error('Сцена изменилась во время загрузки.');
    if(request.signal.aborted)return;
    if(!await importFile(media,request.signal))throw Error('Не удалось добавить видео в сцену.');
    $('gridDialog').close();status('Фон добавлен в сцену');
  }catch(error){if(!request.signal.aborted)$('gridMessage').textContent=error.message}
  finally{if(gridRequest===request){gridRequest=null;$('gridSubmit').disabled=false}}
};
$('file').onchange=()=>{importFile($('file').files[0]);$('file').value=''};
$('board').ondragover=e=>e.preventDefault();
$('board').ondrop=async e=>{
  e.preventDefault();
  const files=Array.from(e.dataTransfer.files);
  if(files.length===1)return importFile(files[0]);
  if(!files.length)return;
  await $('sceneRules').onclick('backgrounds');
  if($('sceneRulesDialog').open&&!$('backgroundChoices').hidden)
    $('backgroundChoices').dispatchEvent(new CustomEvent('studio-background-files',{detail:files}));
};
$('scene').onchange=()=>{endDrag(false);active=$('scene').value;rememberScene();render()};
$('zones').onclick=()=>{$('zones').setAttribute('aria-pressed',$('board').classList.toggle('zones'))};
$('snap').onclick=()=>{snap=!snap;$('snap').setAttribute('aria-pressed',snap)};
function compare(on){if(!editing)return;reference=on;$('board').classList.toggle('compare',on);render()}
$('compare').onpointerdown=e=>{$('compare').setPointerCapture(e.pointerId);compare(true)};$('compare').onlostpointercapture=()=>compare(false);
$('compare').onkeydown=e=>{if(e.key===' '){e.preventDefault();compare(true)}};$('compare').onkeyup=()=>compare(false);
let building=false;
function savePack(blob,name){
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
async function exportPack(portraitOnly=null,itemsOnly=false,installToken=null,selectedScene=null,onProgress=null){
  if(building)throw Error('Дождитесь завершения текущей сборки.');
  building=true;$('export').disabled=true;
  const progress=message=>{if(onProgress)onProgress(message);else status(message);if(portraitOnly)portraitOnly.setBusy(message)};
  try{
    const settings=structuredClone(features);
    const useRules=!selectedScene&&!portraitOnly&&!itemsOnly&&settings.includeLobby!==false;
    let live=useRules&&settings.sceneRulesLive ? await collectLiveScenes(storage,settings,project) : null;
    const auto=useRules&&!live&&settings.sceneRulesAtBuild;
    const picked=selectedScene||(auto?await resolveJournalScene(storage,settings,project):null);
    const scene=live?live.scenes[0].state:structuredClone(picked?.state||model()),sceneName=live?'normal':picked?.slot||active;
    const modules=portraitOnly||itemsOnly?{includeLobby:false}:live?settings:withSceneWidgets(settings,sceneName,scene.widgetSnapshot);
    if(!live && useRules && globalThis.playsinMusicAddress){
      live={scenes:[{state:scene,slot:sceneName,title:'Главная'}],rules:[],buttons:[],musicBackground:false};
    }
    if(selectedScene)modules.includeLobby=true;
    const skipPortraits=itemsOnly||(!portraitOnly&&modules.includePortrait===false);
    const record=skipPortraits||portraitOnly?.heroKey?null:portraitOnly?portraitOnly.portrait:await readPortrait(storage);
    const assigned=skipPortraits?{}:portraitOnly?(portraitOnly.heroKey?{[portraitOnly.heroKey]:portraitOnly.portrait}:{}):await readHeroPortraits(storage);
    const items=portraitOnly?[]:Object.entries(await readItemIcons(storage)).map(([key,media])=>({key,media}));
    const heroIcons=itemsOnly||portraitOnly?[]:Object.entries(await storage('readonly',s=>s.get('heroIcons'))||{}).map(([key,media])=>({key,media}));
    const abilityMedia=portraitOnly||itemsOnly?{icons:{},gifs:{},animations:{}}:await readAbilityMedia(storage);
    const abilities=Object.entries(abilityMedia.icons).map(([key,media])=>({key,media,gif:abilityMedia.gifs[key],gifEdit:abilityMedia.edits?.[key],animate:abilityMedia.animations[key]===true}));
    if(itemsOnly&&!items.length)throw Error('Измените иконку хотя бы одного предмета.');
    let movie=null,portraitMovie=null;
    if(record&&(portraitOnly||record.enabled!==false)){
      progress('Подготовка портрета…');
      portraitMovie=await encodePortrait(record,progress);
    }
    const heroPortraitMovies={};
    for(const [hero,entry] of Object.entries(assigned)){
      if(!portraitOnly&&!entry.enabled)continue;
      heroPortraitMovies[hero]=await encodePortrait(entry,msg=>progress(hero+' · '+msg));
    }
    async function background(state){
      if(state.media)return movieFor(state.media,state.loop,progress);
      const response=await fetch(moviePath(state));
      if(!response.ok)throw Error('Видео темы недоступно');
      const blob=await response.blob();
      return state.loop?movieFor(blob,state.loop,progress):blob;
    }
    if(live)live.movie=(state,i)=>{progress('Фон '+(i+1)+' из '+live.scenes.length+'…');return background(state)};
    else if(modules.includeLobby!==false){progress('Подготовка фона…');movie=await background(scene)}
    const hudOverlay=modules.hud==='custom'?await storage('readonly',s=>s.get('hudOverlay')):null;
    const soundOverrides=portraitOnly||itemsOnly?{}:await storage('readonly',s=>s.get('soundOverrides'));
    const pack=await makePack(scene.cards,movie,modules,{mediaWidgets:scene.mediaWidgets,hudOverlay,portraitMovie,heroPortraitMovies,items,abilities,heroIcons,soundOverrides,live,scene:sceneName,studioLayers:scene.studioLayers,panelSkins:scene.panelSkins});
    const name=itemsOnly?'items':portraitOnly?'portrait':modules.includeLobby===false?'modules':live?'live':sceneName;
    const fileName=installToken?'Dota-Studio-'+(itemsOnly?'items':'project')+'-install-'+installToken+'.zip':'Dota-Studio-'+name+'.zip';
    if(installToken&&!itemsOnly){
      stageComparison(installToken,scene,sceneName,modules,live);
      stageFeatureState(installToken,modules,scene.panelSkins,sceneName);
    }
    savePack(pack,fileName);
    if(!installToken)$('inspectBuilt').hidden=false;
    const completion=installToken?'Сборка готова к установке':'Архив подготовлен';
    status(live?completion+' · Автосмена в Dota · сцен: '+live.scenes.length:auto?completion+' · '+picked.title+'. '+picked.reason:completion);
  }finally{building=false;$('export').disabled=false}
}
$('export').onclick=()=>exportPack().catch(e=>status('Ошибка сборки: '+e.message));
document.addEventListener('studio-items-export',e=>{exportPack(null,true,e.detail.installToken).then(e.detail.resolve,e.detail.reject)});
document.addEventListener('studio-portrait-export',async e=>{
  const detail=e.detail;
  try{await exportPack(detail);detail.finish('ZIP портрета подготовлен. Применить его можно в настройках.')}
  catch(err){detail.finish(err.message,false);status('Ошибка сборки: '+err.message)}
});
import {makeBackgroundShelf} from './background-shelf.js';
const backgroundShelf=makeBackgroundShelf({storage,status,apply(value){
  checkpoint();const scene=model();
  scene.media=value.media||null;scene.preset=value.preset||'stock';
  if(value.loop)scene.loop=value.loop;else delete scene.loop;
  selection='background';render();save();
}});
const widgetOverlay=document.createElement('div');widgetOverlay.className='widget-readout';widgetOverlay.id='lobbyWidgets';$('board').append(widgetOverlay);
bindLoadout(storage);
const features=await setupSections(storage,status,{model:(slot=active)=>project[slot],setSceneTransparency});
document.addEventListener('studio-dashboard-background-change',render);
bindWidgetSceneObjects({inspect:inspectSceneObject,rect,commit(id,r){
  const before=history.at(-1);selection=id;moveObject(id,r);return history.at(-1)!==before?history.at(-1):null;
}});
$('sceneRulesDialog').addEventListener('close',()=>render());
let resetSlot=null;
$('resetCurrentScene').onclick=()=>{
  resetSlot=active;$('resetCurrentText').textContent='«'+$('scene').selectedOptions[0].textContent+'»: фон, афиши и игровые панели вернутся на штатные места, их оформление будет сброшено. Виджеты этой сцены будут скрыты. Доступна отмена.';
  $('resetCurrentSceneDialog').showModal();
};
$('cancelCurrentReset').onclick=()=>$('resetCurrentSceneDialog').close();
$('confirmCurrentReset').onclick=()=>{
  $('resetCurrentSceneDialog').close();if(resetSlot!==active)return;
  checkpoint();history.at(-1)[2]=captureSceneWidgets(features,active);project[active]=defaults();
  applySceneWidgets(features,active,captureSceneWidgets({},active));selection='background';
  document.dispatchEvent(new Event('studio-widgets-change'));render();save(true);
};
$('back').onclick=()=>{if(editing&&!reference)inspectSceneObject('background')};
$('board').querySelector('.chat').addEventListener('click',()=>{if(editing&&!reference)inspectSceneObject('chat')});
bindProjectActions((token,progress)=>exportPack(null,false,token,null,progress),status);
function updateWidgetOverlay(){
  const entries=widgetEntries(reference?{}:features,active,editing&&!reference);
  if(widgetKey(selection)&&!reference&&!entries.some(e=>e.key===widgetKey(selection)))selection='background';
  paintWidgets(widgetOverlay,entries,true);
  for(const node of widgetOverlay.children){
    const id='widget:'+node.dataset.widgetKey;
    if(!node.dataset.canvasReady){initObject(node,id,node.ariaLabel);node.dataset.canvasReady='true'}
    node.disabled=!editing||reference;
    node.setAttribute('aria-pressed',String(editing&&!reference&&selection===id));
    if(drag?.id===id)geometry(node,drag.next);
  }
}
document.addEventListener('studio-widgets-change',()=>{updateWidgetOverlay();if(document.body.dataset.page==='lobby'&&!drag){props();cardAction()}});
setInterval(()=>{if(document.body.dataset.page==='lobby')updateWidgetOverlay()},1000);
document.addEventListener('studio-music-change',()=>{
  if(selection==='music'&&!musicEnabled())selection='background';
  render();
});
$('undo').disabled=true;render();document.body.dataset.ready='true';
bindWorkspace({current:()=>({name:$('scene').selectedOptions[0].textContent,theme:model().media?.name||themeFor(model())[0]}),
  first:()=>!hasWorked,openScene:()=>{document.querySelector('.sections [data-page=lobby]').click();setMode(true);rememberScene()}});


import { bindScenes } from './scene-library.js';
async function selectRuleScene(slot,state){
  if(!state){$('scene').value=slot;$('scene').dispatchEvent(new Event('change'));return}
  const {widgetSnapshot,...nextState}=state;
  const oldState=structuredClone(project[slot]),oldWidgets=widgetSnapshot?captureSceneWidgets(features,slot):null;
  const nextFeatures={...features,widgets:structuredClone(features.widgets||{})};
  applySceneWidgets(nextFeatures,slot,widgetSnapshot);
  await storage('readwrite',s=>{
    if(widgetSnapshot)s.put(nextFeatures,'features');
    return s.put({...project,[slot]:nextState},'scenes');
  });
  recordCanvasEdit([slot,oldState,oldWidgets]);
  project[slot]=nextState;
  if(widgetSnapshot){features.clock=nextFeatures.clock;features.widgets=nextFeatures.widgets}
  $('scene').value=slot;$('scene').dispatchEvent(new Event('change'));document.dispatchEvent(new Event('studio-widgets-change'));
}
bindScenes({storage,features,model:()=>({...model(),widgetSnapshot:captureSceneWidgets(features,active)}),active:()=>active,restore:state=>selectRuleScene(active,state),status});
bindSceneRules({storage,features,project,selectScene:selectRuleScene,buildScene:(slot,state)=>exportPack(null,false,null,{state,slot}),
  chooseFavorites:backgroundShelf.choose,
  async replaceSlot(slot,media,loop){
    const old=project[slot],next={...old,media};
    if(loop)next.loop=loop;else delete next.loop;
    await storage('readwrite',s=>s.put({...project,[slot]:next},'scenes'));
    recordCanvasEdit([slot,structuredClone(old)]);project[slot]=next;
    document.dispatchEvent(new Event('studio-scene-change'));
  }
});

bindProjectTransfer({storage,project,features});
import {resumeEditing} from './resume.js';
resumeEditing({status,recovered});

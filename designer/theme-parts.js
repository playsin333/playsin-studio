import {brightness,desaturation} from './backdrop-contrast.js';
import {backgroundKeys,pickerFields,pickerSettings} from './background-choices.js';
import {normaliseSceneRules} from './scene-rules.js';
import {abilityByKey,heroCatalog} from './abilities-pack.js';
import {itemCatalog} from './items-pack.js';
import {soundEvents} from './sound-pack.js';
import {defaultLobbyScene} from './lobby-layers.js';
import {currentCards,lobbyCards} from './lobby-cards.js';
import {arrangement,widgetConfig,widgetSpecs} from './widgets.js';

export const sceneTitles={normal:'Обычное лобби',win:'После победы',loss:'После поражения'};
export const themeUndoKey='beforeThemeApply';
const heroNames=new Map(heroCatalog.map(h=>[h.key,h.title]));
const heroIcons=new Map(heroCatalog.map(h=>[h.key,h.icon]));
const itemNames=new Map(itemCatalog.map(i=>[i.key,i.title]));
const itemIcons=new Map(itemCatalog.map(i=>[i.key,i.icon]));
const slots=Object.keys(sceneTitles);
const partGroups={background:'Фон лобби',playlist:'Фоны в игре',panels:'Панели лобби',layout:'Расстановка',widgets:'Виджеты',portraits:'Портреты',heroIcons:'Иконки героев',abilities:'Иконки способностей',items:'Иконки предметов',sounds:'Звуки'};
import {presetNames} from './lobby-presets.js';
const panelNames={nav:'Верхняя панель',guild:'Гильдия',play:'Играть',profile:'Профиль',search:'Поиск',navLogo:'Логотип'};
const field=(path,value)=>({path,value});
const sceneIndex='sceneLibraryIndex';
export const playlistId='playlist/menu';
const backgroundFields=(slot,state)=>['media','preset','loop'].map(k=>field(['scenes',slot,k],state[k]));

// Keep the menu and its references together, including disabled rules which the
// recipient might enable later. Unrelated snapshots belong to the full backup.
function playlistPart({features,library=[]}){
  const buttons=backgroundKeys(features.backgroundButtons),rules=normaliseSceneRules(features.sceneRules);
  if(!buttons.length&&!rules.length)return;
  const needed=new Set([...buttons,...rules.map(rule=>rule.target)]);
  const linked=slots.filter(key=>needed.has(key));
  const snapshots=library.filter(row=>needed.has(row.key)&&row.state);
  const settings=pickerSettings(features);
  const durations=Object.entries(settings.backgroundDurations||{}).filter(([id])=>needed.has(id));
  settings.backgroundDurations=durations.length?Object.fromEntries(durations):undefined;
  const names=Object.fromEntries(linked.filter(key=>features.backgroundNames?.[key]).map(key=>[key,features.backgroundNames[key]]));
  const values={sceneRulesLive:features.sceneRulesLive===true,sceneRulesAtBuild:features.sceneRulesAtBuild===true,
    sceneRules:rules,backgroundButtons:buttons,backgroundNames:names};
  const fields=[...Object.entries(values),...pickerFields.map(key=>[key,settings[key]])].map(([key,value])=>field(['features',key],value));
  return {fields,buttons,rules,linked,snapshots,incomplete:linked.length+snapshots.length!==needed.size};
}

function selectedPlaylist(groups,ids){
  return ids.has(playlistId)?groups.find(g=>g.key==='playlist')?.parts[0]:null;
}

function checkedSnapshots(playlist){
  if(playlist?.incomplete)throw Error('Не хватает снимков для подборки. Снимите отметку «Фоны в игре» или проверьте исходную библиотеку.');
  return playlist?.snapshots||[];
}

export function themeParts(data){
  const groups=new Map(),config=widgetConfig(data.features),stock=defaultLobbyScene();
  function add(group,key,label,fields,extra={}){
    if(!groups.has(group))groups.set(group,{key:group,title:partGroups[group],parts:[]});
    groups.get(group).parts.push({id:group+'/'+key,label,fields,...extra});
  }
  for(const slot of slots){
    const state=data.scenes[slot],prefix=['scenes',slot],title=sceneTitles[slot];
    if(state.media||state.preset!=='stock'){
      add('background',slot,title+' · '+(state.media?.name||presetNames[state.preset]),backgroundFields(slot,state));
    }
    for(const [key,skin] of Object.entries(state.panelSkins||{})){
      add('panels',slot+'/'+key,title+' · '+panelNames[key],[field([...prefix,'panelSkins',key],skin)]);
    }
    if(state.mediaWidgets?.length){
      add('widgets','media/'+slot,title+' · Картинки и GIF ('+state.mediaWidgets.length+')',
        [field([...prefix,'mediaWidgets'],state.mediaWidgets)]);
    }
    const cards=currentCards(state.cards);
    const cardsChanged=lobbyCards.some((_,i)=>Object.keys(stock.cards[i]).some(k=>cards[i][k]!==stock.cards[i][k]));
    if(cardsChanged||Object.keys(state.studioLayers||{}).length){
      add('layout',slot,title,[field([...prefix,'cards'],cards),field([...prefix,'studioLayers'],state.studioLayers)]);
    }
  }
  const playlist=playlistPart(data);
  if(playlist)add('playlist','menu','Фонов — '+playlist.buttons.length+' · правил — '+playlist.rules.length,playlist.fields,playlist);
  for(const [key,[title]] of Object.entries(widgetSpecs)){
    if(!config[key])continue;
    const fields=[field(key==='clock'?['features','clock']:['features','widgets',key],true)];
    for(const slot of slots){
      const r=arrangement(config,slot,key);
      const {x,y,scale,colour,visible,card}=r;
      fields.push(field(['features','widgets','layouts',slot,key],{x,y,scale,colour,visible,...(card?{card}:{})}));
      if(key==='signature'||key==='date'){
        const prop=key==='signature'?'text':'longDate';
        fields.push(field(['features','widgets','labels',slot,prop],config.labels?.[slot]?.[prop]??config[prop]));
      }
    }
    add('widgets',key,title,fields);
  }
  // Full project backups can hold legacy HUD frames and scale, but the
  // current editor always uses the stock HUD. Do not offer inactive parts.
  if(data.portrait)add('portraits','common','Общий портрет',[field(['portrait'],data.portrait)],{media:data.portrait.media,loop:data.portrait.loop});
  for(const [key,p] of Object.entries(data.heroPortraits||{}))add('portraits',key,heroNames.get(key)||key,[field(['heroPortraits',key],p)],{media:p.media,loop:p.loop});
  for(const [key,icon] of Object.entries(data.heroIcons||{}))add('heroIcons',key,heroNames.get(key)||key,[field(['heroIcons',key],icon)],{media:icon});
  for(const [key,icon] of Object.entries(data.abilities||{})){
    const a=abilityByKey.get(key);
    add('abilities',key,a.hero+' · '+a.title,[field(['abilityIcons',key],icon),field(['abilityGifs',key],data.abilityGifs?.[key]),field(['abilityGifEdits',key],data.abilityGifEdits?.[key]),field(['abilityAnimations',key],data.abilityAnimations?.[key])],{media:icon});
  }
  for(const [key,icon] of Object.entries(data.items||{}))add('items',key,itemNames.get(key)||key,[field(['itemIcons',key],icon)],{media:icon});
  for(const [key,sound] of Object.entries(data.soundOverrides||{})){
    add('sounds',key,soundEvents[key]+' · '+sound.name,[field(['soundOverrides',key],sound)],{media:sound.media,volume:sound.volume});
  }
  for(const [name,title] of [['backgroundDim','Приглушить фон'],['backgroundMono','Чёрно-белый фон'],['quietLobby','Скрыть афиши']]){
    if(data.features[name])add(name==='quietLobby'?'layout':'background',name,title,[field(['features',name],true),
      ...(name==='backgroundMono'?[field(['features','backgroundDesaturation'],desaturation(data.features))]:[]),
      ...(name==='backgroundDim'?[field(['features','backgroundBrightness'],brightness(data.features))]:[])]);
  }
  return Object.keys(partGroups).map(key=>groups.get(key)).filter(Boolean);
}

export function selectedChanges(parts,ids,data,values,scope){
  const active=parts.flatMap(group=>group.parts).filter(p=>ids.has(p.id));
  const fields=active.flatMap(p=>p.fields);
  for(const slot of selectedPlaylist(parts,ids)?.linked||[]){
    if(!ids.has('background/'+slot))fields.push(...backgroundFields(slot,data.scenes[slot]));
  }
  if(active.some(p=>p.id.startsWith('abilities/'))&&(scope||!Object.keys(values.abilityIcons||{}).length)){
    fields.push(field(['features','personalAbilityIcons'],data.features.personalAbilityIcons===true));
  }
  return fields;
}

export function originalSample(part,values){
  const [group,key]=part.id.split('/');
  if(group==='heroIcons')return {media:values.heroIcons?.[key]||heroIcons.get(key)};
  if(group==='abilities')return {media:values.abilityIcons?.[key]||abilityByKey.get(key)?.icon};
  if(group==='items')return {media:values.itemIcons?.[key]||itemIcons.get(key)};
  if(group==='portraits'){
    const own=values.heroPortraits?.[key],record=own?.enabled?own:values.portrait;
    if(values.features?.includePortrait!==false&&record?.enabled)return {media:record.media,loop:record.loop};
    return {media:heroIcons.get(key==='common'?'invoker':key)};
  }
  if(group==='sounds')return values.soundOverrides?.[key]||{};
  return {};
}

export function projected(values,fields){
  const result=structuredClone(values);
  for(const {path,value} of fields){
    let parent=result;
    for(const key of path.slice(0,-1))parent=parent[key]??={};
    const key=path.at(-1);if(value===undefined)delete parent[key];else parent[key]=value;
  }
  return result;
}

// Portable themes contain appearance components only. A match journal, search filters,
// unrelated snapshots and settings belong to the full project backup.
export function portableTheme(data,groups=themeParts(data),ids=new Set(groups.flatMap(g=>g.parts.map(p=>p.id)))){
  const base={features:{},scenes:Object.fromEntries(slots.map(k=>[k,defaultLobbyScene()]))};
  const next=projected(base,selectedChanges(groups,ids,data,base,true));
  const {abilityIcons:abilities,itemIcons:items,...rest}=next;
  return {...rest,abilities,items,library:checkedSnapshots(selectedPlaylist(groups,ids))};
}

const readPath=(values,path)=>path.reduce((v,k)=>v?.[k],values);
const keysOf=fields=>[...new Set(fields.map(f=>f.path[0]))];
export const themeKeys=['scenes','features','portrait','heroPortraits','heroIcons','abilityIcons','abilityGifs','abilityGifEdits','abilityAnimations','itemIcons','hudOverlay','soundOverrides',sceneIndex];

// Queue all reads in one transaction and schedule its writes before IndexedDB yields.
export async function themeTransaction(storage,mode,keys,mutate){
  let values={},failure;
  try{
    await storage(mode,store=>{
      let pending=keys.length,last;
      for(const key of keys){
        last=store.get(key);const request=last;
        request.onsuccess=()=>{
          if(request.result!==undefined)values[key]=request.result;
          if(--pending===0&&mutate){
            try{mutate(store,values)}catch(e){failure=e;store.transaction.abort()}
          }
        };
      }
      return last;
    });
  }catch(e){throw failure||e}
  return values;
}

// A local gallery entry can point to its own unedited originals. Exported
// themes never carry these references. Files use the verified manifest ID.
export const snapshotSource=row=>row.themeSource||'local/'+row.key;
const sourceVersion=(source,row)=>JSON.stringify([source,row.name,row.time,row.scene||row.origin]);

function installSnapshots(store,existing,features,snapshots){
  const taken=new Set(existing.map(row=>row.key));
  const sources=new Map(existing.map(row=>[sourceVersion(snapshotSource(row),row),row]));
  const remap=new Map(),added=[];
  for(const snapshot of snapshots){
    const {name,time,state,origin:scene,themeSource}=snapshot;
    const local=sources.get(sourceVersion(themeSource,snapshot));
    if(local){
      remap.set(snapshot.key,local.key);
      continue;
    }
    let key=snapshot.key;
    while(taken.has(key))key='scene:'+crypto.randomUUID();
    taken.add(key);remap.set(snapshot.key,key);
    const row={key,name,time,scene,media:state.media?.name||'',themeSource};
    // add() also protects an orphaned record absent from the library index.
    store.add(state,key);added.push(row);
  }
  if(added.length)store.put([...added,...existing],sceneIndex);
  const target=key=>remap.get(key)??key;
  features.backgroundButtons=features.backgroundButtons.map(target);
  features.sceneRules=features.sceneRules.map(r=>({...r,target:target(r.target)}));
  if(features.backgroundDurations)features.backgroundDurations=Object.fromEntries(
    Object.entries(features.backgroundDurations).map(([key,time])=>[target(key),time]));
  return added;
}

export function applyParts(store,stored,fallback,groups,ids,data,scope){
  const values={...fallback,...stored};
  const fields=selectedChanges(groups,ids,data,values,scope);
  if(!fields.length)throw Error('Выберите хотя бы один компонент.');
  const next=projected(values,fields);
  if(Object.values(next.abilityAnimations||{}).filter(Boolean).length>8)throw Error('Вместе с текущим проектом получилось больше восьми анимаций способностей. Снимите часть иконок.');
  const before=[],empty=new Map();
  for(const {path} of fields){
    before.push(field(path,readPath(values,path)));
    for(let i=1;i<path.length;i++){
      const parent=path.slice(0,i);
      if(readPath(values,parent)===undefined)empty.set(JSON.stringify(parent),parent);
    }
  }
  const snapshots=checkedSnapshots(selectedPlaylist(groups,ids));
  const added=snapshots.length?installSnapshots(store,values[sceneIndex]||[],next.features,snapshots):[];
  // Store only overwritten fields and metadata of our additions. An unrelated
  // match, new snapshot or freshly edited hero must survive a later undo.
  store.put({before,empty:[...empty.values()],created:keysOf(fields).filter(k=>!Object.hasOwn(stored,k)).map(key=>[key,values[key]]),
    added,hadIndex:Object.hasOwn(stored,sceneIndex)},themeUndoKey);
  for(const key of keysOf(fields))store.put(next[key],key);
}

export function undoParts(store,values){
  const backup=values[themeUndoKey];
  if(!backup)return;
  const restored=projected(values,backup.before);
  if(backup.added?.length){
    const added=new Map(backup.added.map(row=>[row.key,row]));
    const remaining=(values[sceneIndex]||[]).filter(row=>{
      const prior=added.get(row.key);
      if(!prior||prior.time!==row.time||prior.name!==row.name||prior.themeSource!==row.themeSource)return true;
      store.delete(row.key);return false;
    });
    if(remaining.length||backup.hadIndex)store.put(remaining,sceneIndex);else store.delete(sceneIndex);
  }
  for(const path of backup.empty.sort((a,b)=>b.length-a.length)){
    const obj=readPath(restored,path);
    if(obj&&Object.keys(obj).length===0)delete readPath(restored,path.slice(0,-1))[path.at(-1)];
  }
  for(const [key,base] of backup.created){
    if(restored[key]===undefined||JSON.stringify(restored[key])===JSON.stringify(base))delete restored[key];
  }
  for(const key of keysOf(backup.before)){
    if(restored[key]===undefined)store.delete(key);else store.put(restored[key],key);
  }
  store.delete(themeUndoKey);
}

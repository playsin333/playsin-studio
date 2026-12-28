import {backdropContrast,brightness,saturation} from './backdrop-contrast.js';
import {packMediaWidgets} from './media-widgets.js';
import {backgroundKeys,maximum,pickerSettings,rotationTime} from './background-choices.js';
import {isMoving,normaliseLoop,timelineSource} from './loop-media.js';
import {mediaKey} from './background-media.js';
import {normaliseSceneRules,ruleHeroKey,withSceneWidgets} from './scene-rules.js';
import {widgetEntries,widgetScriptConfig,patchWidgetLayout} from './widgets.js';
import {loadMatchImages} from './match-card.js';
import {studioLayers,studioLayerRect} from './lobby-layers.js';
import {activeCards} from './lobby-cards.js';
import {rewriteBlocks,addImageDependencies} from './resource-dependencies.js';

const encoder=new TextEncoder(),decoder=new TextDecoder();
const selectorForWidget={BOX:'StudioWidget_',TEXT:'StudioWidgetText_',MATCH:'StudioMatchPart_'};
const moduleDir='panorama/scripts';
const sceneTitles={normal:'Обычное лобби',win:'После победы',loss:'После поражения'};
const mib=1024*1024,mediaLimit=512*mib;

// Probe the final WebM so a trimmed video, a converted GIF and a stock
// background all use the same timeline as the player in the game.
async function clipLength(blob,title){
  try{
    const track=await timelineSource(blob);
    try{return Math.max(1,Math.round(track.duration*1000))}finally{track.close()}
  }catch{throw Error('Не удалось определить длительность фона «'+title+'». Проверьте ролик или задайте интервал без ожидания конца.')}
}
export function fadeStyle(id){
  return id+'{transition-property:brightness;transition-duration:0.25s;transition-timing-function:ease-in-out;}'+id+'.PlaysinFadeOut{brightness:0;}';
}

export async function collectLiveScenes(storage,settings,project){
  const rules=normaliseSceneRules(settings.sceneRules), scenes=new Map();
  const library=await storage('readonly',s=>s.get('sceneLibraryIndex'))||[];
  const buttons=backgroundKeys(settings.backgroundButtons);
  const needed=new Set(['normal',...rules.filter(r=>r.enabled).map(r=>r.target),...buttons]);
  for(const target of needed){
    const row=library.find(r=>r.key===target);
    const state=project[target]||(row&&await storage('readonly',s=>s.get(target)));
    const custom=settings.backgroundNames?.[target];
    const title=row?.name||(typeof custom==='string'&&custom.trim().slice(0,60))||sceneTitles[target];
    if(state)scenes.set(target,{key:target,state:structuredClone(state),slot:row?.scene||target,title});
  }
  const keys=[...scenes.keys()];
  return {...pickerSettings(settings),buttons:buttons.filter(key=>scenes.has(key)).map(key=>keys.indexOf(key)),scenes:[...scenes.values()],rules:rules.flatMap((r,i)=>r.enabled&&scenes.has(r.target)?
    [{index:i+1,hero:ruleHeroKey(r.hero),outcome:r.outcome,time:r.time,target:keys.indexOf(r.target)}]:[])};
}

function cardRules(cards,scope,quiet){
  return activeCards(cards).map(c=>{
    return scope+' .DotaStudioCard'+c.slot+'{horizontal-align:left;vertical-align:top;x:'+c.x+'px;y:'+c.y+'px;width:'+c.w+'px;height:'+c.h+'px;visibility:'+(c.visible&&!quiet?'visible':'collapse')+';}';
  }).join('');
}

function socialRules(state,scope){
  const saved=studioLayers(state.studioLayers), selector='.OnHomePage'+scope+' ';
  let css='';
  if(saved.profile)css+=selector+'#FriendMenuContainer{margin-left:'+saved.profile.x+'px;transform:translateY('+(saved.profile.y-100)+'px);}';
  if(saved.party)css+=selector+'#SocialControls{margin-left:'+saved.party.x+'px;margin-bottom:'+(1010-saved.party.y)+'px;}';
  return css;
}

function appendCss(resource,css){
  const bytes=encoder.encode(css);
  return rewriteBlocks(resource,(tag,data)=>{
    if(tag!=='DATA')return data;
    const result=new Uint8Array(data.length+bytes.length);
    result.set(data);result.set(bytes,data.length);return result;
  });
}

async function digest(bytes){
  return new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)).join('.');
}

// A saved scene gets its own cloned Blob. Only read source bytes for possible
// duplicates, in bounded chunks, before spending time on the video encoder.
function movieSources(scenes){
  const counts=new Map();
  const variants=scenes.map(({state:{media,preset,loop}})=>{
    const variant=JSON.stringify([media?[media.type,media.size]:preset,normaliseLoop(loop)]);
    counts.set(variant,(counts.get(variant)||0)+1);
    return variant;
  });
  return async i=>{
    const variant=variants[i],{media}=scenes[i].state;
    if(counts.get(variant)===1)return null;
    if(!media)return variant;
    return variant+':'+await mediaKey({media});
  };
}

function checkSize(size,title){
  if(size>mediaLimit)throw Error('С фоном «'+title+'» размер сборки превышает 512 МиБ минимум на '+Math.ceil((size-mediaLimit)/mib)+' МиБ. Укоротите ролики или уберите часть фонов из меню и правил.');
}

export async function liveLobbyFiles(live,features,read,clearNav){
  const files=[],scenes=[],homeCss=[],socialCss=[];
  const buttons=live.buttons??[];
  if(!Array.isArray(buttons)||buttons.length>maximum||new Set(buttons).size!==buttons.length||
    buttons.some(i=>!Number.isInteger(i)||i<0||i>=live.scenes.length))throw Error('В меню Dota можно выбрать до '+maximum+' разных фонов. Проверьте список.');
  if(live.buttons?.length)homeCss.push(
    '#PlaysinBackgroundPicker{horizontal-align:center;vertical-align:top;margin-top:66px;flow-children:down;z-index:100;}',
    '#PlaysinBackgroundToggle{horizontal-align:center;padding:0px 4px;background-color:#202631f5;background-image:none;border:0px solid transparent;box-shadow:none;}',
    '#PlaysinBackgroundToggle.PlaysinPickerHidden{background-color:#0000;}',
    '#PlaysinBackgroundToggle.PlaysinPickerHidden .PlaysinPickerShort{opacity:0;}',
    '#PlaysinBackgroundToggle.PlaysinPickerHidden.PlaysinPickerOpen{background-color:#202631f5;}',
    '#PlaysinBackgroundToggle.PlaysinPickerHidden.PlaysinPickerOpen .PlaysinPickerShort{opacity:1;}',
    '#PlaysinBackgroundToggle .PlaysinPickerShort{horizontal-align:center;vertical-align:center;width:fit-children;margin:0px;color:#e4e6ef;font-size:17px;text-overflow:ellipsis;}',
    '#PlaysinBackgroundMenu .PlaysinBackgroundOption{border-bottom:1px solid #59616a55;}',
    '#PlaysinBackgroundMenu .PlaysinBackgroundOption.PlaysinSelected{background-color:#394552;}',
    '#PlaysinBackgroundMenu .PlaysinBackgroundOption:hover,#PlaysinBackgroundMenu .PlaysinBackgroundOption:focus{background-color:#505c6a;}'
  );
  let mediaSize=0;
  const lengths=new Map();
  const contrast={profile:'',play:''};
  const sourceFor=movieSources(live.scenes),bySource=new Map(),byDigest=new Map(),references=new Set();
  for(const [i,{state,slot,title,key}] of live.scenes.entries()){
    const settings=withSceneWidgets(features,slot,state.widgetSnapshot);
    if(settings.widgets?.lastRanked)await loadMatchImages();
    const entries=widgetEntries(settings,slot,false,true),scope='.DotaStudioScene'+i;
    const css=cardRules(state.cards,scope,settings.quietLobby);
    homeCss.push(css);
    if(live.buttons?.length){
      const {x,y,w,h}=studioLayerRect(state.studioLayers,'picker');
      const right=x>960-w/2,bottom=y>540-h/2;
      homeCss.push(scope+' #PlaysinBackgroundPicker{horizontal-align:'+(right?'right':'left')+';vertical-align:'+(bottom?'bottom':'top')+';margin:0px;margin-'+(right?'right:'+ (1920-x-w):'left:'+x)+'px;margin-'+(bottom?'bottom:'+(1080-y-h):'top:'+y)+'px;flow-children:'+(bottom?'up':'down')+';}'+scope+' #PlaysinBackgroundToggle{width:'+w+'px;height:'+h+'px;horizontal-align:'+(right?'right':'left')+';}');
    }
    patchWidgetLayout(null,entries,(_,marker,capacity,style)=>{
      const [,type,key]=/^DS_(BOX|TEXT|MATCH)_(\w+)_$/.exec(marker);
      homeCss.push(scope+' #'+selectorForWidget[type]+key+'{'+style+'}');
    });
    for(const entry of entries)for(const part of entry.matchParts||[])if(part.resource)references.add(part.resource);
    socialCss.push(socialRules(state,scope));
    const source=await sourceFor(i);
    let movie=bySource.get(source);
    if(!movie){
      const blob=await live.movie(state,i);
      // Different inputs can produce the same WebM. Only a matching size can
      // still be a duplicate when the remaining budget is too small.
      if(mediaSize+blob.size>mediaLimit&&!files.some(([ext,,,data])=>ext==='webm'&&data.length===blob.size))checkSize(mediaSize+blob.size,title);
      const raw=new Uint8Array(await blob.arrayBuffer()),hash=await digest(raw);
      movie=byDigest.get(hash);
      if(!movie){
        movie=i===0?'lobby':'scene_'+i;
        mediaSize+=raw.byteLength;
        checkSize(mediaSize,title);
        files.push(['webm','panorama/videos/dota_studio',movie,raw]);byDigest.set(hash,movie);
        if(features.dashboardBackground||features.compactRanked){
          const ink=await backdropContrast(blob,'.PlaysinBackdrop_'+movie+' ');
          contrast.profile+=ink.profile;contrast.play+=ink.play;
        }
      }
      if(source!==null)bySource.set(source,movie);
    }
    let clipMs;
    if((live.afterClip||live.finishLoop&&rotationTime(live))&&buttons.includes(i)&&(!state.media||isMoving(state.media))){
      if(!lengths.has(movie)){
        const resource=files.find(([ext,,name])=>ext==='webm'&&name===movie);
        lengths.set(movie,await clipLength(new Blob([resource[3]],{type:'video/webm'}),title));
      }
      clipMs=lengths.get(movie);
    }
    const mediaStart=files.length;
    const media=await packMediaWidgets(state.mediaWidgets,files,i);
    for(let j=mediaStart;j<files.length;j++)mediaSize+=files[j][3].byteLength;
    checkSize(mediaSize,title);
    scenes.push({key:key??slot,movie,title,clipMs,musicPosition:studioLayers(state.studioLayers).music,widgets:{...widgetScriptConfig(entries),media}});
  }
  if(features.backgroundDim||features.backgroundMono)homeCss.push('#DotaStudioLobbyMovie{'+(features.backgroundDim?'brightness:'+brightness(features)/100+';':'')+(features.backgroundMono?'saturation:'+saturation(features)+';':'')+'}');
  if(live.fadeBackground&&!features.dashboardBackground)homeCss.push(fadeStyle('#DotaStudioLobbyMovie'));
  const home=await read(features.dashboardBackground?'assets/layout-live-dashboard.bin':clearNav?'assets/layout-live-clear-nav.bin':'assets/layout-live.bin');
  files.push(['vxml_c','panorama/layout','dashboard_page_home',home]);
  let css=appendCss(await read('modules/live-home.vcss_c'),homeCss.join(''));
  if(references.size)css=addImageDependencies(css,[...references]);
  files.push(['vcss_c','panorama/styles','dashboard_page_home',css]);
  const musicAddress=globalThis.playsinMusicAddress;
  if(musicAddress)socialCss.push('.PlaysinMusicHome #TopBarMainContent{background-color:#0a0c0e;}.PlaysinMusicHome #NavigationControls Button:enabled,.PlaysinMusicHome #DOTASettingsButton,.PlaysinMusicHome #DOTASettingsRebornButton{wash-color:#aab3bc;}.PlaysinMusicHome #NavigationControls Button:enabled:hover,.PlaysinMusicHome #DOTASettingsButton:hover,.PlaysinMusicHome #DOTASettingsRebornButton:hover{wash-color:white;}.PlaysinMusicHome #NavigationControls Button:disabled{wash-color:#535b65;}');
  const config=JSON.stringify({backdropContrast:!!(contrast.profile||contrast.play),dashboardBackground:features.dashboardBackground===true,rules:live.rules,scenes,buttons,...pickerSettings(live),musicAddress:musicAddress||undefined}).replace(/[\u007f-\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
  if(config.length>4*1024*1024)throw Error('Описание сцен превышает 4 МиБ. Сократите количество правил или виджетов.');
  const script=rewriteBlocks(await read('modules/live-scenes.vjs_c'),(tag,data)=>{
    if(tag!=='DATA')return data;
    const source=decoder.decode(data),marker='/*LIVE_CONFIG*/null';
    if(source.split(marker).length!==2)throw Error('Повреждён сценарий смены фона.');
    return encoder.encode(source.replace(marker,()=>config));
  });
  files.push(['vjs_c',moduleDir,'dota_studio_live',script]);
  return {files,socialCss:socialCss.join(''),contrast};
}

export {appendCss};

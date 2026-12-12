import {backdropContrast,saturation} from './backdrop-contrast.js';
import {candyDisplayTotal} from './candy.js';
import {packMediaWidgets} from './media-widgets.js';
import {backgroundKeys,pickerSettings} from './background-choices.js';
import {normaliseSceneRules,ruleHeroKey,withSceneWidgets} from './scene-rules.js';
import {widgetEntries,widgetScriptConfig,patchWidgetLayout} from './widgets.js';
import {loadMatchImages} from './match-card.js';
import {studioLayers,studioLayerRect} from './lobby-layers.js';
import {rewriteBlocks,addImageDependencies} from './resource-dependencies.js';

const encoder=new TextEncoder(),decoder=new TextDecoder();
const selectorForWidget={BOX:'StudioWidget_',TEXT:'StudioWidgetText_',MATCH:'StudioMatchPart_'};
const moduleDir='panorama/scripts';
const sceneTitles={normal:'Обычное лобби',win:'После победы',loss:'После поражения'};

export async function collectLiveScenes(storage,settings,project){
  const rules=normaliseSceneRules(settings.sceneRules), scenes=new Map();
  const library=await storage('readonly',s=>s.get('sceneLibraryIndex'))||[];
  const buttons=backgroundKeys(settings.backgroundButtons);
  const needed=new Set(['normal',...rules.filter(r=>r.enabled).map(r=>r.target),...buttons]);
  for(const target of needed){
    const row=library.find(r=>r.key===target);
    const state=project[target]||(row&&await storage('readonly',s=>s.get(target)));
    if(state)scenes.set(target,{state:structuredClone(state),slot:row?.scene||target,title:row?.name||sceneTitles[target]});
  }
  const keys=[...scenes.keys()];
  return {...pickerSettings(settings),buttons:buttons.filter(key=>scenes.has(key)).map(key=>keys.indexOf(key)),scenes:[...scenes.values()],rules:rules.flatMap((r,i)=>r.enabled&&scenes.has(r.target)?
    [{index:i+1,hero:ruleHeroKey(r.hero),outcome:r.outcome,time:r.time,target:keys.indexOf(r.target)}]:[])};
}

function cardRules(cards,scope,quiet){
  return cards.map((c,i)=>{
    const w=Math.round(c.w*19.2),h=Math.round(w*234/330);
    return scope+' .DotaStudioCard'+i+'{horizontal-align:left;vertical-align:top;x:'+Math.round(c.x*19.2)+'px;y:'+Math.round(c.y*10.8)+'px;width:'+w+'px;height:'+h+'px;visibility:'+(c.visible&&!quiet?'visible':'collapse')+';}';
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

export async function liveLobbyFiles(live,features,read,clearNav){
  const files=[],scenes=[],homeCss=[],socialCss=[];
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
  const contrast={profile:'',play:''};
  const byDigest=new Map(), references=new Set();
  for(const [i,{state,slot,title}] of live.scenes.entries()){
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
    const blob=await live.movie(state,i), raw=new Uint8Array(await blob.arrayBuffer());
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw))).join('.');
    let movie=byDigest.get(hash);
    if(!movie){
      movie=i===0?'lobby':'scene_'+i;
      mediaSize+=raw.byteLength;
      if(mediaSize>512*1024*1024)throw Error('Фоны сцен превышают 512 МиБ. Сократите ролики в редакторе.');
      files.push(['webm','panorama/videos/dota_studio',movie,raw]);byDigest.set(hash,movie);
      if(features.dashboardBackground||features.compactRanked){
        const ink=await backdropContrast(blob,'.PlaysinBackdrop_'+movie+' ');
        contrast.profile+=ink.profile;contrast.play+=ink.play;
      }
    }
    const media=await packMediaWidgets(state.mediaWidgets,files,i);
    scenes.push({movie,title,musicPosition:studioLayers(state.studioLayers).music,widgets:{...widgetScriptConfig(entries),media}});
  }
  if(features.backgroundDim||features.backgroundMono)homeCss.push('#DotaStudioLobbyMovie{'+(features.backgroundDim?'brightness:0.62;':'')+(features.backgroundMono?'saturation:'+saturation(features)+';':'')+'}');
  const home=await read(features.dashboardBackground?'assets/layout-live-dashboard.bin':clearNav?'assets/layout-live-clear-nav.bin':'assets/layout-live.bin');
  files.push(['vxml_c','panorama/layout','dashboard_page_home',home]);
  let css=appendCss(await read('modules/live-home.vcss_c'),homeCss.join(''));
  if(references.size)css=addImageDependencies(css,[...references]);
  files.push(['vcss_c','panorama/styles','dashboard_page_home',css]);
  const musicAddress=globalThis.playsinMusicAddress;
  if(musicAddress)socialCss.push('.PlaysinMusicHome #TopBarMainContent{background-color:#0a0c0e;}.PlaysinMusicHome #NavigationControls Button:enabled,.PlaysinMusicHome #DOTASettingsButton,.PlaysinMusicHome #DOTASettingsRebornButton{wash-color:#aab3bc;}.PlaysinMusicHome #NavigationControls Button:enabled:hover,.PlaysinMusicHome #DOTASettingsButton:hover,.PlaysinMusicHome #DOTASettingsRebornButton:hover{wash-color:white;}.PlaysinMusicHome #NavigationControls Button:disabled{wash-color:#535b65;}');
  const candy=features.candy && scenes.some(scene=>scene.widgets.items.some(item=>item.key==='candies')) ?
    {address:globalThis.playsinCandyAddress,seed:candyDisplayTotal(features,true)}:undefined;
  const config=JSON.stringify({backdropContrast:!!(contrast.profile||contrast.play),dashboardBackground:features.dashboardBackground===true,rules:live.rules,scenes,buttons:live.buttons||[],...pickerSettings(live),musicAddress:musicAddress||undefined,candy}).replace(/[\u007f-\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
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

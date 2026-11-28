import {originalLobbyMovie} from './original-lobby-movie.js';
import {addImageDependencies,rewriteBlocks} from './resource-dependencies.js';
import {loadMatchImages} from './match-card.js';
import {liveLobbyFiles,appendCss} from './live-scenes.js';
import {studioLayers} from './lobby-layers.js';
import {panelResources,transparentHomeNav,homeLogoTexture} from './panel-skins.js';
import {patchLanguage,selectedTranslations} from './english.js';
import {abilityResources} from './abilities-pack.js';
import {itemResources} from './items-pack.js';
import {soundResources} from './sound-pack.js';
import {hudResources} from './hud-pack.js';
import {widgetEntries,patchWidgetLayout,widgetScriptConfig} from './widgets.js';
const encoder = new TextEncoder();
const str = text => encoder.encode(text);
const table = Uint32Array.from({length:256}, (_,i) => {
  for(let bit=0;bit<8;bit++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1;
  return i >>> 0;
});
function crc(bytes) {
  let c=0xffffffff;
  for(const byte of bytes)c=table[(c^byte)&255]^(c>>>8);
  return (c^0xffffffff)>>>0;
}
function ints(...fields) {
  const view=new DataView(new ArrayBuffer(fields.reduce((n,[width])=>n+width,0)));
  let pos=0;
  for(const [width,value] of fields){view[width===4?'setUint32':'setUint16'](pos,value,true);pos+=width}
  return new Uint8Array(view.buffer);
}
async function bytes(url){
  const response=await fetch(url);
  if(!response.ok)throw Error('Файл сборки недоступен');
  return new Uint8Array(await response.arrayBuffer());
}
function writeSlot(resource,marker,capacity,value){
  const view=new TextDecoder('latin1').decode(resource);
  const start=view.indexOf(marker),payload=str(value);
  if(start<0||view.indexOf(marker,start+1)>=0||payload.length>capacity||start+capacity>resource.length)
    throw Error('Некорректный шаблон '+marker);
  resource.fill(32,start,start+capacity);resource.set(payload,start);
}
async function lobbyFiles(cards,movie,features,scene,clearNav){
  if(features.widgets?.lastRanked)await loadMatchImages();
  const entries=widgetEntries(features,scene);
  const showWidgets=entries.length>0;
  const homeMovie=movie&&!features.dashboardBackground;
  const layout=await bytes('assets/layout'+(homeMovie?'-film':'')+(showWidgets?'-clock':'')+(homeMovie&&clearNav?'-clear-nav':'')+'.bin');
  if(homeMovie)writeSlot(layout,'DS_LOBBY_MOVIE_',120,'width:100%;height:100%;'+(features.backgroundDim?'brightness:0.62;':'')+(features.backgroundMono?'saturation:0;':''));
  if(showWidgets)patchWidgetLayout(layout,entries,writeSlot);
  for(const [i,c] of cards.entries()){
    const marker='DS_CARD_'+i+'_';
    const width=Math.round(c.w*1920/100),height=Math.round(width*234/330);
    const style='horizontal-align: left; vertical-align: top; x: '+Math.round(c.x*1920/100)+'px; y: '+Math.round(c.y*1080/100)+'px; width: '+width+'px; height: '+height+'px; visibility: '+(c.visible&&!features.quietLobby?'visible':'collapse')+';';
    writeSlot(layout,marker,marker.length+210,style);
  }
  const files=[['vxml_c','panorama/layout','dashboard_page_home',layout]];
  if(movie)files.push(['webm','panorama/videos/dota_studio','lobby',new Uint8Array(await movie.arrayBuffer())]);
  if(showWidgets){
    const script=await bytes('modules/dota_studio_clock.vjs_c');
    const marker='/*CONFIG_SLOT*/null';
    const config=JSON.stringify(widgetScriptConfig(entries)).replace(/[^\x20-\x7e]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
    writeSlot(script,marker,marker.length+8192,config);
    files.push(['vjs_c','panorama/scripts','dota_studio_clock',script]);
  }
  return files;
}
async function lobbyPositions(overrides,skinRules){
  const positions=studioLayers(overrides),rules=[];
  // The stock panels are bottom-aligned. Preserve their existing size and animations.
  if(positions.profile){
    const {x,y}=positions.profile;
    rules.push('.OnHomePage #FriendMenuContainer{margin-left:'+x+'px;transform:translateY('+(y-100)+'px);}');
  }
  if(positions.party){
    const {x,y}=positions.party;
    rules.push('.OnHomePage #SocialControls{margin-left:'+x+'px;margin-bottom:'+(1080-70-y)+'px;}');
  }
  if(!rules.length&&!skinRules)return null;
  const style=await bytes('modules/'+(skinRules?'panel-home':'lobby-positions')+'.vcss_c');
  writeSlot(style,'/*DS_HOME_PANEL_POSITIONS*/',384,rules.join(''));
  if(skinRules)writeSlot(style,'/*DS_PANEL_SKIN*/',1024,skinRules);
  return ['vcss_c','panorama/styles','dashboard',style];
}
export async function makePack(cards,movie,features={},options={}){
  const clearNav=options.panelSkins?.nav?.transparent===true;
  const live=features.includeLobby!==false&&options.live ? await liveLobbyFiles(options.live,features,bytes,clearNav) : null;
  const files=features.includeLobby===false?[]:live?live.files:await lobbyFiles(cards,movie,features,options.scene||'normal',clearNav);
  if(features.includeLobby!==false){
    const skins=await panelResources(options.panelSkins,features.compactRanked);
    files.push(...skins.files);
    const style=await lobbyPositions(live?{}:options.studioLayers,skins.home);
    const shared=features.dashboardBackground===true&&(live||movie);
    const nav=options.panelSkins?.nav;
    const simpleNav=clearNav||(shared&&!nav?.tone&&!nav?.media);
    let dashboardRules=live?.socialCss||'';
    if(simpleNav)dashboardRules+=transparentHomeNav(shared?'DOTADashboard':'.OnHomePage');
    if(shared){
      files.push(['vxml_c','panorama/layout','dashboard',await bytes('modules/shared-dashboard.vxml_c')]);
      files.push(['vcss_c','panorama/styles','hero_loadout_background_images',await bytes('modules/shared-hero-loadout.vcss_c')]);
      files.push(['vcss_c','panorama/styles','dashboard_page_profile_stats_shared',await bytes('modules/shared-profile-tables.vcss_c')]);
      files.push(['vcss_c','panorama/styles/events/dark_carnival','dark_carnival_shared',await bytes('modules/shared-dark-carnival.vcss_c')]);
      dashboardRules+='#PlaysinDashboardMovie{brightness:'+(features.backgroundDim?'0.62':'0.82')+';saturation:'+(features.backgroundMono?'0':'1')+';}'+
        'DOTADashboard #TopBarSecondaryTabs{background-color:#12192266;}DOTADashboard .TopBarMenuItem Label{color:#e0e5ea;text-shadow:0px 1px 2px 3 #000e;}DOTADashboard .TopBarMenuItem:selected Label{color:white;}'+
        '#DashboardForeground DOTAWatchLivePage .WatchBGDark,#DashboardForeground DOTACollectionPage .ViewerContainer{background-color:#101820ce;}';
      const profileTab='DOTAProfileTabs RadioButton.SecondaryTabButton:enabled';
      dashboardRules+=profileTab+' Label{color:#d9e3e8;text-shadow:0px 0px 2px 3 #101419;}'+
        profileTab+':selected Label,'+profileTab+':hover Label{color:white;}';
      for(const page of ['CrownfallBPHome','OnDarkCarnivalStorePage']){
        const root='DOTADashboard.'+page;
        const tab=root+' DOTADarkCarnivalTabs .SecondaryTabButton';
        dashboardRules+=root+'.DarkCarnivalTabContent #TopBarSecondaryTabs{background-color:#0000;}'+
          tab+' Label{color:#e0e5ea;text-shadow:0px 1px 2px 3 #000e;}'+
          tab+':selected Label,'+tab+':hover Label{color:white;}';
      }
    }
    if(dashboardRules){
      let resource=style?.[3]||await bytes('modules/lobby-positions.vcss_c');
      if(simpleNav)resource=addImageDependencies(resource,[homeLogoTexture]);
      files.push(['vcss_c','panorama/styles','dashboard',appendCss(resource,dashboardRules)]);
    }else if(style)files.push(style);
    if(skins.play){
      const play=await bytes('modules/panel-play.vcss_c');writeSlot(play,'/*DS_PANEL_SKIN*/',1024,skins.play);
      files.push(['vcss_c','panorama/styles','play',play]);
    }
  }
  if(features.compactRanked){
    let dashboard=files.find(f=>f[0]==='vcss_c'&&f[2]==='dashboard');
    if(!dashboard){dashboard=['vcss_c','panorama/styles','dashboard',await bytes('modules/lobby-positions.vcss_c')];files.push(dashboard);}
    dashboard[3]=appendCss(dashboard[3],new TextDecoder().decode(await bytes('modules/ranked-dashboard.css')));
    const path='panorama/scripts',name='playsin_ranked_panel';
    const rankedSource=await bytes('modules/ranked-panel.js');
    const script=rewriteBlocks(await bytes('modules/dota_studio_clock.vjs_c'),(tag,data)=>tag==='DATA'?rankedSource:data);
    files.push(['vjs_c',path,name,script]);
    if(!files.some(f=>f[0]==='vxml_c'&&f[2]==='play'))files.push(['vxml_c','panorama/layout','play',await bytes('modules/ranked-play.vxml_c')]);
    let style=files.find(f=>f[0]==='vcss_c'&&f[2]==='play');
    if(!style){style=['vcss_c','panorama/styles','play',await bytes('modules/panel-play.vcss_c')];files.push(style);}
    style[3]=appendCss(style[3],new TextDecoder().decode(await bytes('modules/ranked-panel.css')));
  }
  for(const [selection,encode] of [[options.items,itemResources],[options.abilities,abilityResources]]){
    if(!selection?.length)continue;
    for(const {path,data} of await encode(selection,features.personalAbilityIcons===true)){
      const slash=path.lastIndexOf('/'),dot=path.lastIndexOf('.');
      files.push([path.slice(dot+1),path.slice(0,slash),path.slice(slash+1,dot),data]);
    }
  }
  files.push(...await soundResources(options.soundOverrides));
  files.push(...await hudResources(features.hud,options.portraitMovie,bytes,options.hudOverlay,options.heroPortraitMovies));
  if(features.historyMmr){
    const validRating=n=>Number.isSafeInteger(n)&&n>=0&&n<=99999;
    const entries=(features.matches||[]).filter(m=>m.ranked===true&&['win','loss'].includes(m.result)&&
      typeof m.hero==='string'&&m.hero.trim()&&Number.isSafeInteger(m.time)&&m.time>0&&validRating(m.mmrBefore)&&validRating(m.mmrAfter))
      .map(m=>[m.time,m.hero.trim(),m.result,m.mmrAfter-m.mmrBefore]);
    const source=new TextDecoder().decode(await bytes('modules/history-mmr.js'));
    const marker='/*HISTORY_DATA*/[]';
    if(source.split(marker).length!==2)throw Error('Повреждён сценарий истории MMR.');
    const data=str(source.replace(marker,()=>JSON.stringify(entries).replace(/[\u2028\u2029]/g,c=>'\\u'+c.charCodeAt(0).toString(16))));
    const script=rewriteBlocks(await bytes('modules/dota_studio_clock.vjs_c'),(tag,old)=>tag==='DATA'?data:old);
    files.push(['vjs_c','panorama/scripts','playsin_history_mmr',script],
      ['vxml_c','panorama/layout','dashboard_page_profile_hero_stats',await bytes('modules/history-mmr.vxml_c')]);
  }
  if(features.english){
    for(const [src,name,tokens] of selectedTranslations(features.englishGroups)){
      if(!tokens.size)continue;
      const gz=await bytes('modules/'+src+'.txt.gz');
      const source=await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      files.push(['txt','resource/localization',name,str('\uFEFF'+patchLanguage(source,tokens))]);
    }
  }
  const manifest=await (await fetch('modules/manifest.json')).json();
  for(const key of ['accept','candy']){
    if(!features[key])continue;
    for(const path of manifest[key]){
      const slash=path.lastIndexOf('/'),dot=path.lastIndexOf('.');
      const data=await bytes('modules/'+path.slice(slash+1));
      if(path.endsWith('ancient_candy_tracker.vjs_c')){
        const marker=str('1234567890'),start=new TextDecoder('latin1').decode(data).indexOf('1234567890');
        if(start<0)throw Error('Не найдено начальное значение счётчика');
        const prior=(features.prior??0)+Object.values(features.sessions||{}).reduce((sum,v)=>sum+v.rolls,0);
        if(!Number.isSafeInteger(prior)||prior<0||prior>999999999)throw Error('Проверь число круток');
        data.set(str(String(prior).padEnd(marker.length)),start);
      }
      files.push([path.slice(dot+1),path.slice(0,slash),path.slice(slash+1,dot),data]);
    }
  }
  if(!files.length)throw Error('Выберите иконку предмета или способности, рамку HUD, портрет, фишку или оформление лобби.');
  const tree=[],body=[],extensions=new Map();let offset=0;
  for(const [ext,dir,name,data] of files){
    if(!extensions.has(ext))extensions.set(ext,new Map());
    const dirs=extensions.get(ext);
    if(!dirs.has(dir))dirs.set(dir,[]);
    dirs.get(dir).push([name,data]);
  }
  for(const [ext,dirs] of extensions){
    tree.push(str(ext+'\0'));
    for(const [dir,entries] of dirs){
      tree.push(str(dir+'\0'));
      for(const [name,data] of entries){
        tree.push(str(name+'\0'),ints([4,crc(data)],[2,0],[2,32767],[4,offset],[4,data.length],[2,65535]));
        body.push(data);offset+=data.length;
      }
      tree.push(new Uint8Array(1));
    }
    tree.push(new Uint8Array(1));
  }
  tree.push(new Uint8Array(1));
  const directory=new Blob(tree);
  const header=ints([4,0x55aa1234],[4,2],[4,directory.size],[4,offset],[4,0],[4,0],[4,0]);
  if(header.length+directory.size+offset>512*1024*1024)throw Error('Размер VPK больше 512 МиБ. Сократите медиа или отключите часть назначений.');
  const vpk=new Uint8Array(await new Blob([header,directory,...body]).arrayBuffer());
  const name=str('game/dota_russian/pak02_dir.vpk'),sum=crc(vpk);
  const info=ints([2,20],[2,0],[2,0],[2,0],[2,33],[4,sum],[4,vpk.length],[4,vpk.length],[2,name.length],[2,0]);
  const local=new Blob([ints([4,0x04034b50]),info,name,vpk]);
  const central=new Blob([ints([4,0x02014b50],[2,20]),info,ints([2,0],[2,0],[2,0],[4,0],[4,0]),name]);
  return new Blob([local,central,ints([4,0x06054b50],[2,0],[2,0],[2,1],[2,1],[4,central.size],[4,local.size],[2,0])],{type:'application/zip'});
}
export async function movieFor(blob,loop=null,progress){
  if(!blob)return (await fetch('assets/torii.webm')).blob();
  if(!loop&&await originalLobbyMovie(blob))return blob;
  const {encodeMovie}=await import('./encode-loop.js');
  return encodeMovie(blob,{width:1920,height:1080,bitrate:5500000,loop},progress);
}

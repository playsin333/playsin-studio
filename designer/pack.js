import {backdropContrast,saturation} from './backdrop-contrast.js';
import {packMediaWidgets} from './media-widgets.js';
import {profileOptions,displayedRank,rankFromOptions} from './profile-options.js';
import {originalLobbyMovie} from './original-lobby-movie.js';
import {addImageDependencies,rewriteBlocks} from './resource-dependencies.js';
import {loadMatchImages} from './match-card.js';
import {liveLobbyFiles,appendCss} from './live-scenes.js';
import {studioLayers} from './lobby-layers.js';
import {activeCards} from './lobby-cards.js';
import {panelResources,transparentHomeNav,homeLogoTexture} from './panel-skins.js';
import {labelTables,tooltipNumbers} from './label-values.js';
import {patchLanguage,selectedTranslations} from './english.js';
import {abilityResources,heroIconResources} from './abilities-pack.js';
import {itemResources,pngTexture} from './items-pack.js';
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
async function lobbyFiles(cards,movie,features,scene,clearNav,mediaRows){
  if(features.widgets?.lastRanked)await loadMatchImages();
  const entries=widgetEntries(features,scene,false,true);
  const textures=[],media=await packMediaWidgets(mediaRows,textures);
  const showWidgets=entries.length>0||media.length>0;
  const homeMovie=movie&&!features.dashboardBackground;
  let layout=await bytes('assets/layout'+(homeMovie?'-film':'')+(showWidgets?'-clock':'')+(homeMovie&&clearNav?'-clear-nav':'')+'.bin');
  if(homeMovie)writeSlot(layout,'DS_LOBBY_MOVIE_',120,'width:100%;height:100%;'+(features.backgroundDim?'brightness:0.62;':'')+(features.backgroundMono?'saturation:'+saturation(features)+';':''));
  if(showWidgets){
    patchWidgetLayout(layout,entries,writeSlot);
    const refs=entries.flatMap(e=>(e.matchParts||[]).map(p=>p.resource).filter(Boolean));
    if(refs.length)layout=addImageDependencies(layout,[...new Set(refs)]);
  }
  for(const c of activeCards(cards)){
    const marker='DS_CARD_'+c.slot+'_';
    const style='horizontal-align: left; vertical-align: top; x: '+c.x+'px; y: '+c.y+'px; width: '+c.w+'px; height: '+c.h+'px; visibility: '+(c.visible&&!features.quietLobby?'visible':'collapse')+';';
    writeSlot(layout,marker,marker.length+210,style);
  }
  const files=[...textures,['vxml_c','panorama/layout','dashboard_page_home',layout]];
  if(movie)files.push(['webm','panorama/videos/dota_studio','lobby',new Uint8Array(await movie.arrayBuffer())]);
  if(showWidgets){
    let script=await bytes('modules/dota_studio_clock.vjs_c');
    const marker='/*CONFIG_SLOT*/null';
    const config=JSON.stringify({...widgetScriptConfig(entries),media}).replace(/[^\x20-\x7e]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
    script=rewriteBlocks(script,(tag,data)=>tag==='DATA'?str(new TextDecoder().decode(data).replace(marker+' '.repeat(8192),()=>config)):data);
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
  const files=features.includeLobby===false?[]:live?live.files:await lobbyFiles(cards,movie,features,options.scene||'normal',clearNav,options.mediaWidgets);
  const contrast=live?live.contrast:features.includeLobby!==false&&(features.dashboardBackground||features.compactRanked)?await backdropContrast(movie):{};
  const shared=features.includeLobby!==false&&features.dashboardBackground===true&&(live||movie);
  if(shared||features.eventMapFix===true){
    const layout=shared?'shared-dashboard':'event-map-dashboard';
    files.push(['vxml_c','panorama/layout','dashboard',await bytes('modules/'+layout+'.vxml_c')]);
  }
  if(features.includeLobby!==false){
    // A clear nav is rendered by transparentHomeNav below. It has no texture.
    const skins=await panelResources(clearNav?{...options.panelSkins,nav:null}:options.panelSkins,features.compactRanked);
    files.push(...skins.files);
    const style=await lobbyPositions(live?{}:options.studioLayers,skins.home);
    const nav=options.panelSkins?.nav;
    const logo=options.panelSkins?.navLogo?.media;
    const logoTexture=logo?'panorama/images/dota_studio/home_logo_png.vtex':homeLogoTexture;
    if(logo)files.push(['vtex_c','panorama/images/dota_studio','home_logo_png',await pngTexture(logo,128,128)]);
    const simpleNav=clearNav||(shared&&!nav?.tone&&!nav?.media);
    let dashboardRules=live?.socialCss||'';
    if(simpleNav||logo)dashboardRules+=transparentHomeNav(shared?'DOTADashboard':'.OnHomePage',logoTexture,simpleNav);
    if(shared){
      files.push(['vcss_c','panorama/styles','hero_loadout_background_images',await bytes('modules/shared-hero-loadout.vcss_c')]);
      const tableStyle=await bytes('modules/shared-profile-tables.vcss_c');
      files.push(['vcss_c','panorama/styles','dashboard_page_profile_stats_shared',contrast.profile?appendCss(tableStyle,contrast.profile):tableStyle]);
      files.push(['vcss_c','panorama/styles/events/dark_carnival','dark_carnival_shared',await bytes('modules/shared-dark-carnival.vcss_c')]);
      dashboardRules+='#PlaysinDashboardMovie{brightness:'+(features.backgroundDim?'0.62':'0.82')+';saturation:'+saturation(features)+';}'+
        'DOTADashboard #TopBarSecondaryContainer,DOTADashboard #TopBarSecondaryContent #TopBarSecondaryTabs{background-color:#0000;background-image:none;box-shadow:none;}DOTADashboard .TopBarMenuItem Label{color:#e0e5ea;text-shadow:0px 1px 2px #151b22aa;}DOTADashboard .TopBarMenuItem:selected Label{color:white;}'+
        '#DashboardForeground DOTAWatchLivePage .WatchBGDark,#DashboardForeground DOTACollectionPage .ViewerContainer{background-color:#101820ce;}';
      const profileTab='DOTADashboard #TopBarSecondaryTabs RadioButton.SecondaryTabButton:enabled';
      dashboardRules+=profileTab+' Label{color:#d9e3e8;text-shadow:0px 1px 2px #151b22aa;}'+
        profileTab+':selected Label,'+profileTab+':hover Label{color:white;}';
      for(const page of ['CrownfallBPHome','OnDarkCarnivalStorePage']){
        const root='DOTADashboard.'+page;
        const tab=root+' DOTADarkCarnivalTabs .SecondaryTabButton';
        dashboardRules+=root+'.DarkCarnivalTabContent #TopBarSecondaryTabs{background-color:#0000;}'+
          tab+' Label{color:#e0e5ea;text-shadow:0px 1px 2px #151b22aa;}'+
          tab+':selected Label,'+tab+':hover Label{color:white;}';
      }
    }
    if(dashboardRules){
      let resource=style?.[3]||await bytes('modules/lobby-positions.vcss_c');
      if(simpleNav||logo)resource=addImageDependencies(resource,[logoTexture]);
      files.push(['vcss_c','panorama/styles','dashboard',appendCss(resource,dashboardRules)]);
    }else if(style)files.push(style);
    if(skins.play){
      const play=await bytes('modules/panel-play.vcss_c');writeSlot(play,'/*DS_PANEL_SKIN*/',1024,skins.play);
      files.push(['vcss_c','panorama/styles','play',play]);
    }
  }
  if(features.compactRanked){
    for(const name of ['lobby','lobby_browser'])files.push(['vcss_c','panorama/styles',name,await bytes('modules/play-'+name+'.vcss_c')]);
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
    style[3]=appendCss(style[3],new TextDecoder().decode(await bytes('modules/ranked-panel.css'))+(contrast.play||''));
  }
  for(const [selection,encode] of [[options.items,itemResources],[options.abilities,abilityResources],[options.heroIcons,heroIconResources]]){
    if(!selection?.length)continue;
    for(const {path,data} of await encode(selection,features.personalAbilityIcons===true)){
      const slash=path.lastIndexOf('/'),dot=path.lastIndexOf('.');
      files.push([path.slice(dot+1),path.slice(0,slash),path.slice(slash+1,dot),data]);
    }
  }
  files.push(...await soundResources(options.soundOverrides));
  files.push(...await hudResources('stock',options.portraitMovie,bytes,null,options.heroPortraitMovies,100));
  const optionsProfile=profileOptions(features);
  async function addScript(name,source){
    const script=rewriteBlocks(await bytes('modules/dota_studio_clock.vjs_c'),(tag,old)=>tag==='DATA'?str(source):old);
    files.push(['vjs_c','panorama/scripts',name,script]);
  }
  if(features.autoAccept){
    const compact=features.accept?'auto-compact':'auto-stock';
    files.push(['vxml_c','panorama/layout/popups','popup_accept_match',await bytes('modules/'+compact+'.vxml_c')]);
    await addScript('playsin_auto_accept',new TextDecoder().decode(await bytes('modules/auto-accept.js')).replace('/*DELAY*/3',String(optionsProfile.acceptDelay)));
  }
  if(features.statSite){
    for(const [file,dir,name] of [['stats-player','panorama/layout/showcase','dashboard_page_showcase'],['stats-match','panorama/layout','dashboard_page_post_game']])
      files.push(['vxml_c',dir,name,await bytes('modules/'+file+'.vxml_c')]);
    await addScript('playsin_stat_site',new TextDecoder().decode(await bytes('modules/stat-site.js')).replace('/*SITE*/"Dotabuff"',JSON.stringify(optionsProfile.site)));
  }
  if(features.ownRank){
    const baseRank=displayedRank(features);
    files.push(['vxml_c','panorama/layout','friend_menu',await bytes('modules/rank-mini.vxml_c')]);
    const placeSource=new TextDecoder().decode(await bytes('modules/rank-place.js'))+'\n';
    const miniSource=new TextDecoder().decode(await bytes('modules/own-medal.js'));
    await addScript('playsin_own_medal',placeSource+miniSource.replace('/*MEDAL*/null',()=>JSON.stringify(baseRank)));
    const editor=new TextDecoder().decode(await bytes('modules/rank-editor.js'));
    const rankSource=placeSource+editor.replace('/*OPTIONS*/null',()=>JSON.stringify(optionsProfile))
      .replace('/*RESOLVE*/null',()=>rankFromOptions.toString());
    const styleName='dashboard_page_profile_stats_shared';
    let style=files.find(f=>f[0]==='vcss_c'&&f[2]===styleName);
    if(!style){style=['vcss_c','panorama/styles',styleName,await bytes('modules/rank-history-stock.vcss_c')];files.push(style)}
    style[3]=appendCss(style[3],new TextDecoder().decode(await bytes('modules/rank-editor.css')));
    await addScript('playsin_rank_editor',rankSource);
    files.push(['vxml_c','panorama/layout','dashboard_page_profile_hero_stats',await bytes('modules/own-rank.vxml_c')]);
  }
  {
    for(const [src,name,tokens] of labelTables(features,selectedTranslations)){
      if(!tokens.size)continue;
      const gz=await bytes('modules/'+src+'.txt.gz');
      const source=await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      files.push(['txt','resource/localization',name,str('\uFEFF'+patchLanguage(source,tokens))]);
    }
  }
  const numbers=tooltipNumbers(features.customLabels);
  if(Object.keys(numbers).length){
    files.push(['vxml_c','panorama/layout','ability_details',await bytes('modules/tooltip-values.vxml_c')]);
    await addScript('playsin_tooltip_values',new TextDecoder().decode(await bytes('modules/tooltip-values.js')).replace('/*NUMBERS*/{}',()=>JSON.stringify(numbers)));
  }
  const manifest=await (await fetch('modules/manifest.json')).json();
  for(const key of ['accept','candy']){
    if(!features[key])continue;
    for(const path of manifest[key]){
      if(features.autoAccept&&path.endsWith('/popup_accept_match.vxml_c'))continue;
      const slash=path.lastIndexOf('/'),dot=path.lastIndexOf('.');
      let data=await bytes('modules/'+path.slice(slash+1));
      if(path.endsWith('ancient_candy_tracker.vjs_c')){
        const sessions=Object.values(features.sessions||{});
        const prior=sessions.reduce((sum,v)=>sum+v.rolls,features.prior||0);
        if(!Number.isSafeInteger(prior)||prior<0||prior>999999999)throw Error('Проверьте число замен.');
        const last=sessions.reduce((latest,row)=>(row.dates||[]).reduce((a,b)=>Math.max(a,b),latest),0);
        const source=new TextDecoder().decode(await bytes('modules/candy-tracker.js')).replace('/*COUNTER_ADDRESS*/null',()=>JSON.stringify(globalThis.playsinCandyAddress||null)).replace('"prior":1234567890','"prior":'+prior).replace('"last":0','"last":'+last);
        data=rewriteBlocks(data,(tag,old)=>tag==='DATA'?str(source):old);
      }
      files.push([path.slice(dot+1),path.slice(0,slash),path.slice(slash+1,dot),data]);
    }
  }
  if(!files.length)throw Error('Выберите иконку предмета или способности, портрет, фишку или оформление лобби.');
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
  if(!blob)return (await fetch('assets/neutral.webm')).blob();
  if(!loop&&await originalLobbyMovie(blob))return blob;
  const {encodeMovie}=await import('./encode-loop.js');
  return encodeMovie(blob,{width:1920,height:1080,bitrate:5500000,loop},progress);
}

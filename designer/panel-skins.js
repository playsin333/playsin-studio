import {pngTexture} from './items-pack.js';

export const homeLogoTexture='panorama/images/control_icons/dota_logo_white_png.vtex';
export function transparentHomeNav(scope,texture=homeLogoTexture,clear=true){
  const button=scope+' #TopBarHome';
  return (clear?scope+' #TopBarBackground{opacity:0;}':'')+
    scope+' #HomeButtonMap,'+button+' #SimpleDotaLogoBackground,'+button+' .RadioBox,'+button+':hover .RadioBox,'+button+':selected:hover .RadioBox{visibility:collapse;background-image:none;}'+
    button+' #SimpleDotaLogo{opacity:1;width:30px;height:30px;pre-transform-scale2d:1;horizontal-align:center;vertical-align:center;transform:none;'+
      'background-image:url("s2r://'+texture+'");background-size:contain;background-position:center;'+
      'wash-color:#c5cdd3;img-shadow:0px 1px 3px #000c;}'+
    button+':selected #SimpleDotaLogo,'+button+':hover #SimpleDotaLogo{wash-color:white;brightness:1.2;}';
}

export const panelSpec={
  nav:{title:'Верхняя навигация',width:1920,height:78,stock:'assets/chrome.webp',colour:'#34444f',note:'Выберите фон под верхней полосой. Названия вкладок, переходы, уведомления и счётчик осколков задаёт Dota.'},
  play:{title:'Играть',width:330,height:49,stock:'assets/play.webp',colour:'#406a48',note:'Фон доступной кнопки. Подпись и действие определяет Dota. Поиск и ограничения используют штатную индикацию.'},
  guild:{title:'Гильдия',width:56,height:60,stock:'assets/guild-neutral.webp',colour:'#3e4a42',note:'Подложка эмблемы справа в группе. В игре остаются эмблема вашей гильдии и переход на её страницу.'}
};
const validTone=s=>typeof s==='string'&&/^#[a-f0-9]{6}$/i.test(s);
export function skinState(s,id){
  if(['nav','play','profile'].includes(id)&&s?.transparent===true)return {transparent:true};
  const media=s?.media;
  if(id==='navLogo')return media?.type==='image/png'?{media}:{};
  return {...(validTone(s?.tone)?{tone:s.tone.toLowerCase()}:{}),...(media instanceof Blob&&(media.type==='image/png'||id==='play'&&media.type==='image/gif')?{media}:{})};
}
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
const png=c=>new Promise((ok,fail)=>c.toBlob(b=>b?ok(b):fail(Error('Не удалось подготовить PNG.')),'image/png'));
export async function preparePanelImage(file,id){
  if(id==='play'&&file.type==='image/gif'){
    const {preparePlayGif}=await import('./panel-motion.js');return preparePlayGif(file);
  }
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||!file.size||file.size>16*1024*1024)throw Error('Выберите PNG, JPG или WebP до 16 МиБ.');
  let pic;try{pic=await createImageBitmap(file)}catch{throw Error('Не удалось прочитать изображение.')}
  try{
    if(pic.width*pic.height>32*1024*1024)throw Error('Выберите изображение до 32 мегапикселей.');
    const {width:w,height:h}=id==='navLogo'?{width:128,height:128}:panelSpec[id],c=canvas(w,h);
    const scale=(id==='navLogo'?Math.min:Math.max)(w/pic.width,h/pic.height);
    c.getContext('2d').drawImage(pic,(w-pic.width*scale)/2,(h-pic.height*scale)/2,pic.width*scale,pic.height*scale);
    return await png(c);
  }finally{pic.close()}
}
async function texture(id,skin){
  const {width:w,height:h}=panelSpec[id],c=canvas(w,h),p=c.getContext('2d');
  if(skin.media){const b=await createImageBitmap(skin.media);try{p.drawImage(b,0,0,w,h)}finally{b.close()}}
  if(skin.tone){p.fillStyle=skin.tone;p.globalAlpha=skin.media ? 0.38 : 1;p.fillRect(0,0,w,h)}
  return pngTexture(await png(c),w,h);
}
export async function panelResources(skins,compactRanked){
  const files=[],home=[],play=[];
  // Panorama rejects a chain of :not() predicates on DOTAPlay. Use the same
  // positive state selectors as Valve's play.css and preserve restricted states.
  const available='#PlayButton:enabled';
  const blocked=['#PlayButton:activationdisabled',...['MatchDenied','FindMsgInFlight','FindingMatch','LobbySelectorVisible','LobbyLeaderStart','MatchDenied_LowPriorityParty'].map(state=>'DOTAPlay.'+state+' #PlayButton')];
  for(const id of Object.keys(panelSpec)){
    const skin=skinState(skins?.[id],id);if(!Object.keys(skin).length)continue;
    if(id==='play'&&skin.media?.type==='image/gif'){
      const {playMotionResources}=await import('./panel-motion.js');
      files.push(...await playMotionResources(skin,compactRanked));
      const layer=' #DotaStudioPlayMotion';
      play.push('#DotaStudioPlayMotion{visibility:collapse;ignore-parent-flow:true;width:100%;height:100%;horizontal-align:center;vertical-align:center;}'+available+layer+'{visibility:visible;}'+blocked.map(selector=>selector+layer).join(',')+'{visibility:collapse;}');
      continue;
    }
    const key='panel_'+id+'_png',url='s2r://panorama/images/dota_studio/'+key+'.vtex';
    files.push(['vtex_c','panorama/images/dota_studio',key,await texture(id,skin)]);
    const bg='background-image:url("'+url+'");background-repeat:no-repeat;background-position:center;';
    if(id==='nav'&&!skin.transparent)home.push('.OnHomePage #TopBarBackground.TopBarHome{'+bg+'background-position:top;background-size:100% 78px;}');
    if(id==='guild')home.push('.OnHomePage #GuildsContainer #GuildButton{'+bg+'background-size:100% 100%;}');
    if(id==='play'&&skin.transparent){
      play.push('#PlayButton{background-image:url("'+url+'");background-color:transparent;box-shadow:none;border-color:transparent;}#PlayButton:hover{box-shadow:none;}');
    }else if(id==='play')play.push(available+'{'+bg+'background-size:100% 100%;}'+blocked.join(',')+'{background-image:none;}');
  }
  const clearProfile=skins?.profile?.transparent===true, flatSearch=skins?.search?.transparent===true;
  if(clearProfile||flatSearch){
    const prefix=clearProfile?(flatSearch?'clear-flat-':'clear-'):'flat-';
    const response=await fetch('modules/'+prefix+'friend_menu.vcss_c');
    if(!response.ok)throw Error('Отсутствует стиль панели друзей.');
    files.push(['vcss_c','panorama/styles','friend_menu',new Uint8Array(await response.arrayBuffer())]);
  }
  if(clearProfile){
    home.push('.OnHomePage #SocialControls #FriendlistBottom{background-image:none;background-color:#0000;border-color:#0000;box-shadow:none;}');
    const response=await fetch('modules/clear-mini_showcase.vcss_c');
    if(!response.ok)throw Error('Отсутствует стиль прозрачного профиля.');
    files.push(['vcss_c','panorama/styles/showcase','mini_showcase',new Uint8Array(await response.arrayBuffer())]);
  }
  return {files,home:home.join(''),play:play.join('')};
}

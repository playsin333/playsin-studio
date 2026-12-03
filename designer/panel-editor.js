import {panelSpec,preparePanelImage,skinState} from './panel-skins.js';
import {studioLayerRect} from './lobby-layers.js';

const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n};
export function placeGuild(node,party){
  Object.assign(node.style,{left:(party.x+302)/19.2+'%',top:(party.y+8)/10.8+'%',width:51/19.2+'%',height:54/10.8+'%'});
}
export function buildPanelSurface(id,tag='button'){
  const s=panelSpec[id],n=el(tag,({nav:'native-bar',play:'play',guild:'guild-surface'})[id]+' skin-surface');
  n.dataset.panelSkin=id;
  if(tag==='button'){n.type='button';n.ariaLabel=s.title;n.title='Оформление · '+s.title}
  if(id!=='guild'){
    const img=el('img','skin-stock');img.alt='';img.draggable=false;img.src=s.stock;n.append(img);
  }
  const art=el('span','skin-art'),tone=el('span','skin-tone'),face=el('img','skin-face');
  face.alt='';face.draggable=false;face.src=id==='guild'?s.stock:'assets/panel-foreground-'+id+'.webp';
  n.append(art,tone,face);return n;
}
// One cache per rendered canvas, including the rule tester. Previous blob URLs are released on replacement.
export function createSkinPainter(){
  const cache=new Map();
  function paint(node,settings,sharedBackground=false){
    const id=node.dataset.panelSkin,skin=skinState(settings?.[id],id),saved=cache.get(id);
    let url=saved?.url;
    if(saved?.media!==skin.media){
      if(url)URL.revokeObjectURL(url);
      url=skin.media?URL.createObjectURL(skin.media):'';
      cache.set(id,{media:skin.media,url});
    }
    if(id==='nav'){
      const logo=settings?.navLogo?.media,old=cache.get('navLogo');
      if(logo!==old?.media){
        if(old?.url)URL.revokeObjectURL(old.url);
        cache.set('navLogo',{media:logo,url:logo?URL.createObjectURL(logo):''});
      }
      node.style.setProperty('--home-logo',logo?'url("'+cache.get('navLogo').url+'")':'url("assets/topbar-home.png")');
    }
    node.classList.toggle('has-home-logo',id==='nav'&&!!settings?.navLogo?.media);
    const simpleNav=id==='nav'&&(skin.transparent||(sharedBackground&&!skin.tone&&!skin.media));
    node.classList.toggle('skin-simple-nav',!!simpleNav);
    node.classList.toggle('skin-custom',!!(simpleNav||skin.transparent||skin.tone||skin.media));
    node.classList.toggle('skin-motion',skin.media?.type==='image/gif');
    node.querySelector('.skin-art').style.backgroundImage=url?'url("'+url+'")':'none';
    const fill=node.querySelector('.skin-tone').style;fill.backgroundColor=skin.tone||'transparent';fill.opacity=skin.media?'0.38':'1';
  }
  return paint;
}
export function bindPanelEditor({board,model,select,apply,status,setSceneTransparency,sharedBackground}){
  const nodes={},paint=createSkinPainter();
  for(const [id,spec] of Object.entries(panelSpec)){
    const n=buildPanelSurface(id);nodes[id]=n;
    if(id==='guild')board.querySelector('.party-layer').after(n);
    else board.querySelector(id==='nav'?'.native-bar':'.play').replaceWith(n);
    n.onclick=()=>select(id);
  }
  function draw(state,selected,editing,reference){
    for(const [id,n] of Object.entries(nodes)){
      n.disabled=!editing||reference;n.setAttribute('aria-pressed',String(!n.disabled&&id===selected));paint(n,state.panelSkins,!reference&&sharedBackground());
    }
    board.classList.toggle('clear-social',state.panelSkins?.profile?.transparent===true);
    board.classList.toggle('flat-search',state.panelSkins?.search?.transparent===true);
    placeGuild(nodes.guild,studioLayerRect(state.studioLayers,'party'));
  }
  function inspect(id,pane,heading){
    const spec=panelSpec[id],scene=model(),skin=skinState(scene.panelSkins?.[id],id);
    heading.textContent=spec.title;pane.append(el('p','layer-scope',spec.note));
    const sample=buildPanelSurface(id,'div');sample.classList.add('panel-inspect-sample');paint(sample,scene.panelSkins,sharedBackground());pane.append(sample);
    const colour=el('label','skin-colour','Тон фона'),picker=el('input');picker.type='color';picker.id='panelTone';picker.value=skin.tone||spec.colour;colour.append(picker);
    const set=tone=>apply(id,{...skin,transparent:false,tone});
    picker.onchange=()=>set(picker.value);
    const palette=el('div','panel-palette');
    for(const [value,title] of [['#343e4a','Графит'],['#3a656b','Туман'],['#654b3a','Бронза'],['#584e66','Сирень']]){
      const b=el('button');b.type='button';b.ariaLabel=title;b.title=title;b.style.backgroundColor=value;b.onclick=()=>set(value);palette.append(b);
    }
    const upload=el('button','',skin.media?'Заменить изображение…':'Выбрать изображение…');upload.type='button';upload.id='choosePanelImage';
    const input=el('input');input.type='file';input.id='panelImage';input.accept='image/png,image/jpeg,image/webp'+(id==='play'?',image/gif':'');input.hidden=true;upload.onclick=()=>input.click();
    input.onchange=async()=>{
      const f=input.files[0];if(!f)return;
      upload.disabled=true;
      try{
        const media=await preparePanelImage(f,id);
        if(scene===model())apply(id,{...skinState(scene.panelSkins?.[id],id),transparent:false,media});
      }catch(e){status(e.message)}finally{upload.disabled=false;input.value=''}
    };
    const size=el('small','panel-format',spec.width+' × '+spec.height+' · PNG, JPG, WebP'+(id==='play'?' или GIF до 12 с и 8 МиБ':''));
    if(skin.media?.type==='image/gif')size.textContent+=' · GIF зациклен';
    const reset=el('button','','Вернуть штатный фон');reset.id='resetPanelSkin';reset.type='button';reset.disabled=!Object.keys(skin).length;reset.onclick=()=>apply(id,{});
    if(id==='play'||id==='nav'){
      const transparent=el('button','',id==='nav'?'Только кнопки и вкладки':'Только надпись «Играть»');transparent.type='button';transparent.id=id==='nav'?'navTextOnly':'playTextOnly';
      transparent.setAttribute('aria-pressed',String(!!skin.transparent));transparent.onclick=()=>id==='play'?setSceneTransparency(id,!skin.transparent):apply(id,{transparent:true});pane.append(transparent);
    }
    pane.append(colour,palette,upload,input,size);
    if(skin.media&&skin.tone){
      const clear=el('button','','Убрать тонирование');clear.type='button';clear.onclick=()=>apply(id,{media:skin.media});pane.append(clear);
    }
    pane.append(reset);
    if(id==='nav'){
      const file=el('input');file.type='file';file.accept='image/png';file.hidden=true;file.id='navLogoFile';
      const load=el('button','','Выбрать PNG эмблемы…');load.onclick=()=>file.click();
      file.onchange=async()=>{
        try{const img=file.files[0];if(!img)return;if(img.type!=='image/png')throw Error('Для эмблемы нужен PNG.');
          const media=await preparePanelImage(img,'navLogo');if(scene===model())apply('navLogo',{media});
        }catch(e){status(e.message)}
      };
      const restore=el('button','','Вернуть эмблему Dota');restore.disabled=!scene.panelSkins?.navLogo?.media;
      restore.onclick=()=>apply('navLogo',{});pane.append(load,file,restore);
    }
  }
  return {draw,inspect,moveParty:r=>placeGuild(nodes.guild,r)};
}

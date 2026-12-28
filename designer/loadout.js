import {loopCanvas} from './loop-media.js';
import {itemCatalog} from './items-pack.js';
import {portraitCrop,readPortrait,readHeroPortraits} from './portrait.js';
import {decodeAbilityGif,drawGifFrame,motionPlan,motionSide} from './ability-media.js';

const shop=itemCatalog.filter(item=>item.pool==='shop'||item.pool==='neutral');
const byItem=new Map(itemCatalog.map(item=>[item.key,item]));
const $=id=>document.getElementById(id);

export function bindLoadout(storage){
  const dialog=$('loadoutDialog'), heroSelect=$('loadoutHero'), picker=$('loadoutSlotPicker');
  const urls=new Map();
  let heroes=[],abilities=new Map(),itemImages={},skillImages={},skillGifs={},commonPortrait=null,heroPortraits={};
  let motion,edits={},animated={};
  const spheres=['invoker_quas','invoker_wex','invoker_exort'];
  const invoked=['',''];
  const spellPicker=$('loadoutSpellPicker');
  let editingSpell=0;
  let bag=['branches','blink','power_treads','magic_wand','black_king_bar','tpscroll'];
  let chosenHero='',slot=-1,original=false,generation=0;

  function url(blob){
    if(!urls.has(blob))urls.set(blob,URL.createObjectURL(blob));
    return urls.get(blob);
  }
  function image(src,title){
    const node=new Image();
    node.src=src;node.alt=title;node.title=title;
    return node;
  }
  function navigate(page,event,key,chooseFile=false){
    dialog.close();
    document.querySelector('.sections [data-page="'+page+'"]').click();
    document.dispatchEvent(new CustomEvent(event,{detail:{key,heroKey:chosenHero,chooseFile}}));
  }
  function tile(resource,edits,action,label){
    const button=document.createElement('button');
    button.type='button';button.setAttribute('aria-label',label);
    button.append(image(!original&&edits[resource.key]?url(edits[resource.key]):resource.icon,resource.title));
    button.onclick=action;
    return button;
  }
  function drawPortrait(hero){
    const host=$('loadoutPortrait');
    host.querySelector('video')?.pause();
    const stock=image(hero.icon,hero.title);
    host.replaceChildren(stock);
    const portrait=heroPortraits[hero.key]?.enabled?heroPortraits[hero.key]:commonPortrait;
    if(original||!portrait?.enabled)return;
    const video=!portrait.loop&&portrait.media.type.startsWith('video/');
    const node=portrait.loop?loopCanvas(portrait.media,portrait.loop):document.createElement(video?'video':'img');
    node.className='local-portrait';
    if(video){node.loop=true;node.muted=true;node.autoplay=true;node.playsInline=true;}
    node.addEventListener(video?'loadedmetadata':'load',()=>{
      const w=video?node.videoWidth:node.naturalWidth||node.width,h=video?node.videoHeight:node.naturalHeight||node.height;
      if(!w||!h)return;
      const crop=portraitCrop(w,h,159,145,portrait);
      Object.assign(node.style,{width:(100*w/crop.sw)+'%',height:(100*h/crop.sh)+'%',left:(-100*crop.sx/crop.sw)+'%',top:(-100*crop.sy/crop.sh)+'%'});
    },{once:true});
    if(!portrait.loop)node.src=url(portrait.media);node.setAttribute('aria-label','Свой портрет героя');
    host.append(node);
  }
  function selectSlot(i){
    slot=i;
    $('loadoutSpellLabel').hidden=true;
    $('loadoutSlotLabel').hidden=false;
    $('loadoutSlotTitle').textContent='Ячейка '+(i+1)+' в примерке';
    picker.value=bag[i];
    [...$('loadoutBag').children].forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
    picker.focus();
  }
  function selectSpell(i,hero){
    editingSpell=i;
    $('loadoutSlotLabel').hidden=true;
    $('loadoutSpellLabel').hidden=false;
    $('loadoutSpellTitle').textContent='Вызванное заклинание · '+(i===0?'D':'F');
    const choices=hero.abilities.filter(k=>!spheres.includes(k)&&k!=='invoker_invoke');
    spellPicker.replaceChildren(new Option('Пустая ячейка',''),...choices.map(k=>new Option(abilities.get(k).title,k)));
    spellPicker.value=invoked[i];spellPicker.focus();
  }
  async function playSkills(list,signal){
    for(const [key,img] of list){
      try{
        const info=await decodeAbilityGif(skillGifs[key],{bank:true,signal});
        if(signal.aborted)return;
        const {indices,interval}=motionPlan(info,edits[key]);
        const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
        canvas.width=canvas.height=motionSide;
        canvas.style.cssText='display:block;width:100%;aspect-ratio:1';
        canvas.title=img.title;
        img.replaceWith(canvas);
        const start=performance.now();
        let timer;
        function tick(){
          const elapsed=performance.now()-start;
          drawGifFrame(ctx,info,indices[Math.floor(elapsed/interval)%indices.length]);
          timer=setTimeout(tick,Math.max(12,interval-elapsed%interval));
        }
        signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
        tick();
      }catch(error){
        if(signal.aborted)return;
        img.title+=' · '+error.message;
      }
    }
  }
  function drawSkills(hero){
    motion?.abort();motion=new AbortController();
    const moving=[];
    const bar=$('loadoutSkills'),isInvoker=hero.key==='invoker';
    const order=isInvoker?[...spheres,...invoked,'invoker_invoke']:(hero.hudSlots||hero.abilities.slice(0,4));
    const nodes=[];
    for(const [i,key] of order.entries()){
      const called=isInvoker&&(i===3||i===4),resource=abilities.get(key);
      if(!resource&&!called)continue;
      const appearance=skillImages;
      const change=()=>navigate('heroes','studio-select-ability',key,true);
      const button=called?document.createElement('button'):tile(resource,appearance,change,'Заменить иконку '+resource.title);
      if(called){
        const hotkey=i===3?'D':'F';
        button.type='button';
        button.setAttribute('aria-label',resource?'Заменить иконку '+resource.title:'Выбрать заклинание '+hotkey);
        button.append(resource?image(!original&&appearance[key]?url(appearance[key]):resource.icon,resource.title):
          image('assets/abilities/invoker_empty'+(i-2)+'.webp','Пустая ячейка '+hotkey));
        button.onclick=resource?change:()=>selectSpell(i-3,hero);
      }
      if(!original&&animated[key]&&skillGifs[key])moving.push([key,button.querySelector('img')]);
      if(isInvoker){
        const hotkey=document.createElement('kbd');hotkey.textContent=['Q','W','E','D','F','R'][i];
        button.append(hotkey);
      }
      nodes.push(button);
    }
    bar.style.setProperty('--skill-count',String(nodes.length||1));bar.replaceChildren(...nodes);
    if(moving.length&&!matchMedia('(prefers-reduced-motion: reduce)').matches)playSkills(moving,motion.signal);
    $('loadoutInvoked').hidden=!isInvoker;
  }
  function draw(){
    const hero=heroes.find(row=>row.key===chosenHero);
    if(!hero)return;
    drawPortrait(hero);
    drawSkills(hero);
    $('loadoutBag').replaceChildren(...bag.map((key,i)=>{
      const item=byItem.get(key);
      const button=tile(item,itemImages,()=>selectSlot(i),'Ячейка '+(i+1)+', '+item.title);
      button.setAttribute('aria-pressed',String(i===slot));return button;
    }));
    $('loadoutCompare').setAttribute('aria-pressed',String(original));
    $('loadoutCompare').textContent=original?'Показать проект':'Показать оригинал';
  }
  function drawChanges(){
    const buttons=[];
    for(const [resources,edits,page,event] of [[byItem,itemImages,'items','studio-select-item'],[abilities,skillImages,'heroes','studio-select-ability']]){
      for(const [key,blob] of Object.entries(edits)){
        const row=resources.get(key);
        if(!row)continue;
        const b=document.createElement('button');b.type='button';
        const arrow=document.createElement('span');arrow.textContent='→';arrow.ariaHidden='true';
        const title=document.createElement('span');title.textContent=row.title;
        b.append(image(row.icon,'Оригинал'),arrow,image(url(blob),'Замена'),title);
        b.onclick=()=>navigate(page,event,key);buttons.push(b);
      }
    }
    $('loadoutChanges').replaceChildren(...buttons);
    $('loadoutStatus').textContent=buttons.length?'Выберите замену, чтобы открыть её редактор.':'В проекте пока используются штатные иконки.';
  }
  async function open(){
    if(dialog.open)return;
    const revision=++generation;
    dialog.showModal();original=false;slot=-1;
    $('loadoutSlotLabel').hidden=true;$('loadoutSpellLabel').hidden=true;
    $('loadoutStatus').textContent='Загружаем проект…';
    try{
      const [catalog,items,skills,current,assigned]=await Promise.all([import('./abilities-pack.js'),storage('readonly',s=>s.get('itemIcons')),import('./heroes.js').then(m=>m.readAbilityMedia(storage)),readPortrait(storage),readHeroPortraits(storage)]);
      if(revision!==generation)return;
      heroes=catalog.heroCatalog;abilities=new Map(catalog.abilityCatalog.map(row=>[row.key,row]));
      itemImages=items||{};skillImages=skills.icons;skillGifs=skills.gifs;edits=skills.edits;animated=skills.animations;
      commonPortrait=current;heroPortraits=assigned;
      chosenHero=heroes.find(h=>h.key===chosenHero)?.key||heroes.find(h=>h.abilities.some(k=>skillImages[k]))?.key||heroes.find(h=>h.title==='Invoker')?.key||heroes[0]?.key;
      const available=shop.concat(itemCatalog.filter(item=>item.pool==='legacy'&&itemImages[item.key])).sort((a,b)=>a.title.localeCompare(b.title,'en'));
      if(!picker.options.length){
        bag=[...new Set([...Object.keys(itemImages).filter(k=>byItem.has(k)),...bag.filter(k=>byItem.has(k)),...shop.map(i=>i.key)])].slice(0,6);
      }
      picker.replaceChildren(...available.map(row=>new Option(row.title,row.key)));
      bag=bag.map(key=>available.some(r=>r.key===key)?key:'branches');
      heroSelect.replaceChildren(...heroes.map(row=>new Option(row.title,row.key)));heroSelect.value=chosenHero;
      draw();drawChanges();
    }catch(err){if(revision===generation)$('loadoutStatus').textContent=err.message||'Не удалось открыть примерку.';}
  }
  picker.onchange=()=>{if(slot>=0){bag[slot]=picker.value;draw();}};
  for(const [i,b] of [...$('loadoutInvoked').querySelectorAll('button')].entries()){
    b.onclick=()=>{const hero=heroes.find(h=>h.key===chosenHero);if(hero?.key==='invoker')selectSpell(i,hero);};
  }
  spellPicker.onchange=()=>{
    const key=spellPicker.value;
    if(key&&invoked[1-editingSpell]===key)invoked[1-editingSpell]=invoked[editingSpell];
    invoked[editingSpell]=key;draw();
  };
  heroSelect.onchange=()=>{chosenHero=heroSelect.value;$('loadoutSpellLabel').hidden=true;draw();};
  $('loadoutCompare').onclick=()=>{original=!original;draw();};
  $('reviewBuild').onclick=$('reviewHome').onclick=open;
  $('closeLoadout').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{
    motion?.abort();motion=null;
    generation++;$('loadoutPortrait').querySelector('video')?.pause();
    for(const id of ['loadoutPortrait','loadoutSkills','loadoutBag','loadoutChanges'])$(id).replaceChildren();
    for(const value of urls.values())URL.revokeObjectURL(value);
    urls.clear();
  });
}

import {matchPartNames,matchPresets,latestCardMatch,loadMatchImages,matchParts,normaliseMatchCard,presetCard,stylePart} from './match-card.js';

export function setupMatchCardEditor({read,rows,sceneTitle,colour,enabled,apply}){
  const dialog=document.createElement('dialog');
  dialog.id='matchCardDialog';dialog.setAttribute('aria-labelledby','matchCardTitle');
  dialog.innerHTML='<form method="dialog" class="mc-form"><div class="mc-head"><div><small id="mcScene"></small><h2 id="matchCardTitle">Последний матч</h2></div><button value="cancel" aria-label="Закрыть">×</button></div>'+
    '<div class="mc-columns"><section><label>Данные <select id="mcSource"><option value="all">Последняя игра</option><option value="ranked">Последняя рейтинговая</option></select></label>'+
    '<div class="mc-stage-wrap"><div id="mcStage" role="group" aria-label="Элементы карточки"></div></div>'+
    '<p id="mcRecord"></p><p class="mc-help">Перетащите элемент или нажмите стрелки. Shift увеличивает шаг до 10 px. Пунктир показывает пустые места в редакторе.</p></section>'+
    '<section><h3>Композиция</h3><div id="mcPresets"></div><div class="mc-fields" id="mcSize"></div>'+
    '<label>Элемент <select id="mcPart"></select></label><div class="mc-fields" id="mcGeometry"></div>'+
    '<button type="button" id="mcReset">Сбросить композицию</button></section></div>'+
    '<div class="mc-foot"><label><input id="mcEnabled" type="checkbox"> Включить виджет в сборку</label><button value="cancel">Отмена</button><button type="button" class="primary" id="mcApply">Сохранить</button></div></form>';
  document.body.append(dialog);
  const $=id=>dialog.querySelector('#'+id),stage=$('mcStage'),partSelect=$('mcPart');
  let model,selected='portrait',drag=null,activeRow=null,imagesReady=true;
  const nodes=new Map();
  for(const [id,title] of Object.entries(matchPartNames)){
    partSelect.add(new Option(title,id));
    const button=document.createElement('button');button.type='button';button.className='match-piece';button.dataset.part=id;button.ariaLabel=title;
    button.onclick=()=>choose(id);stage.append(button);nodes.set(id,button);
  }
  for(const [id,title] of Object.entries(matchPresets)){
    const button=document.createElement('button');button.type='button';button.dataset.preset=id;
    const mini=document.createElement('span');mini.className='mc-mini';mini.ariaHidden='true';
    const c=presetCard(id);
    for(const p of matchParts(c,null,c.width,c.height,true)){
      const shape=document.createElement('i');shape.dataset.part=p.key;stylePart(shape,p,c.width,c.height);mini.append(shape);
    }
    button.append(mini,document.createTextNode(title));button.onclick=()=>{model=presetCard(id,model.source);render()};$('mcPresets').append(button);
  }
  function field(parent,id,title,min,max,fn){
    const label=document.createElement('label'),input=document.createElement('input');
    label.append(title,input);input.id=id;input.type='number';input.min=min;input.max=max;input.step=1;
    input.onchange=()=>{if(Number.isFinite(input.valueAsNumber))fn(Math.max(Number(input.min),Math.min(Number(input.max),Math.round(input.valueAsNumber))));render()};
    $(parent).append(label);return input;
  }
  for(const [id,title,min,max] of [['width','Ширина, px',260,820],['height','Высота, px',140,500]])
    field('mcSize','mc-'+id,title,min,max,n=>{model[id]=n});
  for(const [key,title] of [['x','X, px'],['y','Y, px'],['w','Ширина, px'],['h','Высота, px']])
    field('mcGeometry','mc-'+key,title,key==='x'||key==='y'?0:1,820,n=>{model.parts[selected][key]=n/(['x','w'].includes(key)?model.width:model.height)});
  function choose(id){selected=id;partSelect.value=id;render()}
  function render(){
    model=normaliseMatchCard(model);
    stage.style.aspectRatio=model.width+'/'+model.height;stage.style.color=colour();
    $('mcSource').value=model.source;$('mc-width').value=model.width;$('mc-height').value=model.height;partSelect.value=selected;
    activeRow=latestCardMatch(rows(),model.source);
    $('mcRecord').textContent=(activeRow?activeRow.hero+' · '+new Date(activeRow.time*1000).toLocaleString('ru-RU'):'В журнале нет однозначной подходящей записи.')+(imagesReady?'':' · Каталог изображений недоступен.');
    for(const p of matchParts(model,activeRow,model.width,model.height,true)){
      const node=nodes.get(p.key);stylePart(node,p,model.width,model.height);
      node.setAttribute('aria-pressed',p.key===selected);node.dataset.empty=String(!p.icon&&!p.text);
      if(p.icon){
        let img=node.querySelector('img');
        if(!img){node.replaceChildren();img=document.createElement('img');img.draggable=false;node.append(img)}
        if(img.getAttribute('src')!==p.icon)img.src=p.icon;img.alt=p.title;
      }else{const text=p.text||matchPartNames[p.key];if(node.textContent!==text||node.children.length)node.textContent=text}
      if(p.key===selected){
        for(const k of ['x','y','w','h'])$('mc-'+k).value=p[k];
        $('mc-x').max=model.width-p.w;$('mc-y').max=model.height-p.h;
        $('mc-w').max=model.width-p.x;$('mc-h').max=model.height-p.y;
      }
    }
  }
  function stop(e,revert){
    if(!drag||(e&&e.pointerId!==drag.id))return;
    const old=drag;drag=null;
    window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',end);
    window.removeEventListener('pointercancel',cancel);window.removeEventListener('blur',blur);
    if(revert)model.parts[old.key]=old.start;
    if(old.node.hasPointerCapture(old.id))old.node.releasePointerCapture(old.id);render();
  }
  stage.onpointerdown=e=>{
    const node=e.target.closest('[data-part]');if(!node||e.button!==0||drag)return;
    e.preventDefault();choose(node.dataset.part);node.focus({preventScroll:true});
    drag={id:e.pointerId,key:selected,start:{...model.parts[selected]},node,x:e.clientX,y:e.clientY,rect:stage.getBoundingClientRect()};
    node.setPointerCapture(e.pointerId);
    window.addEventListener('pointermove',move);window.addEventListener('pointerup',end);
    window.addEventListener('pointercancel',cancel);window.addEventListener('blur',blur);
  };
  function move(e){
    if(!drag||drag.id!==e.pointerId)return;
    const p=model.parts[drag.key];p.x=drag.start.x+(e.clientX-drag.x)/drag.rect.width;p.y=drag.start.y+(e.clientY-drag.y)/drag.rect.height;render();
  };
  const end=e=>stop(e,false),cancel=e=>stop(e,true),blur=()=>stop(null,true);
  stage.onkeydown=e=>{
    const node=e.target.closest('[data-part]'),dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!node||!dir)return;e.preventDefault();e.stopPropagation();selected=node.dataset.part;
    const p=model.parts[selected],step=e.shiftKey?10:1;
    p.x+=dir[0]*step/model.width;p.y+=dir[1]*step/model.height;render();
  };
  dialog.addEventListener('close',()=>stop(null,true));
  document.addEventListener('studio-widgets-change',()=>{if(dialog.open&&!drag)render();});
  $('mcReset').onclick=()=>{model=presetCard('strip',model.source);render()};
  $('mcApply').onclick=()=>{apply(normaliseMatchCard(model),$('mcEnabled').checked);dialog.close()};
  partSelect.onchange=()=>choose(partSelect.value);$('mcSource').onchange=e=>{model.source=e.target.value;render()};
  return function open(){
    model=normaliseMatchCard(read());selected='portrait';$('mcScene').textContent=sceneTitle();$('mcEnabled').checked=enabled();
    render();dialog.showModal();
    loadMatchImages().then(()=>imagesReady=true,()=>imagesReady=false).then(()=>{if(dialog.open)render()});
  };
}

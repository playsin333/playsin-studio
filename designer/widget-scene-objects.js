import {lobbyCards} from './lobby-cards.js';
// The widget editor mirrors the same saved lobby scene. Only the drag preview is local.
export function bindWidgetSceneObjects({inspect,rect,commit}){
  const host=document.getElementById('gameWidgets'),stage=host?.querySelector('.we-stage'),mirror=stage?.querySelector('[data-scene-mirror]');
  if(!mirror)return;
  let gesture=null;
  const moveable=new Set(['music',...lobbyCards.map(c=>c.id),'profile','party']);
  const labels={music:'Сейчас играет',...Object.fromEntries(lobbyCards.map(c=>[c.id,c.title])),profile:'Профиль и друзья',party:'Группа',
    nav:'Фон верхней навигации',guild:'Эмблема гильдии',play:'Фон кнопки Играть',chat:'Чат группы',background:'Фон сцены'};
  const help=document.createElement('p');help.className='we-stage-tip';help.textContent='Тяните виджеты, афиши, профиль и группу. Нажмите на другой элемент, чтобы открыть его свойства в Лобби.';host.querySelector('.we-tools').after(help);
  const widgetPane=host.querySelector('.we-inspector'),pane=document.createElement('section');
  pane.className='we-inspector we-object-inspector';pane.id='weObjectInspector';pane.hidden=true;
  pane.innerHTML='<h2></h2><p>Игровой слой лобби. Перетащите его по холсту или задайте координаты.</p><div class="we-grid"><label>X, px<input type="number" id="weObjectX" min="0" step="1"></label><label>Y, px<input type="number" id="weObjectY" min="0" step="1"></label></div><button type="button">Все свойства в Лобби</button>';
  widgetPane.after(pane);
  function describe(id){
    const r=rect(id);
    pane.querySelector('h2').textContent=labels[id];
    for(const [axis,extent] of [['X',1920-r.w],['Y',1080-(id==='profile'?318:r.h)]]){
      const input=pane.querySelector('#weObject'+axis);input.value=Math.round(r[axis.toLowerCase()]);input.max=Math.floor(extent);
    }
    host.dataset.objectSelected=id;pane.hidden=false;widgetPane.hidden=true;document.getElementById('musicSourceTile').hidden=true;
    for(const n of host.querySelectorAll('[data-scene-object]'))n.classList.toggle('we-object-selected',n.dataset.sceneObject===id);
    for(const n of host.querySelectorAll('#weOverlay [data-widget-key]'))n.setAttribute('aria-pressed','false');
  }
  function clearSelection(){
    delete host.dataset.objectSelected;pane.hidden=true;widgetPane.hidden=false;
    for(const n of mirror.querySelectorAll('.we-object-selected'))n.classList.remove('we-object-selected');
  }
  for(const axis of ['X','Y']){
    const input=pane.querySelector('#weObject'+axis);
    input.onchange=()=>{const id=host.dataset.objectSelected;if(!id)return;
      if(input.value!==''&&Number.isFinite(input.valueAsNumber))save(id,{...rect(id),[axis.toLowerCase()]:input.valueAsNumber});
      describe(id)};
  }
  pane.querySelector('button').onclick=()=>settings(host.dataset.objectSelected);
  document.addEventListener('studio-widget-selected',clearSelection);
  document.addEventListener('studio-scene-change',()=>{if(host.dataset.objectSelected&&!gesture)describe(host.dataset.objectSelected)});
  function settings(id){
    document.dispatchEvent(new Event('studio-close-widget-dock'));
    inspect(id);
  }
  function restoreFocus(id){
    requestAnimationFrame(()=>mirror.querySelector('[data-scene-object="'+id+'"]')?.focus({preventScroll:true}));
  }
  function save(id,position){
    const token=commit(id,position);if(!token)return;
    document.dispatchEvent(new CustomEvent('studio-widget-object-change',{detail:{name:labels[id]}}));
    describe(id);restoreFocus(id);
  }
  function end(e,accept){
    if(!gesture||(e?.pointerId!=null&&gesture.pointer!==e.pointerId))return;
    const g=gesture;gesture=null;delete mirror.dataset.editingObject;
    window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',release);
    window.removeEventListener('pointercancel',cancel);window.removeEventListener('blur',cancel);
    if(g.node.hasPointerCapture(g.pointer))g.node.releasePointerCapture(g.pointer);
    if(accept&&g.moved)save(g.id,g.next);
    else if(accept)settings(g.id);
    document.dispatchEvent(new Event('studio-preview-refresh'));
  }
  const release=e=>end(e,true),cancel=e=>end(e,false);
  function move(e){
    const g=gesture;if(!g||e.pointerId!==g.pointer)return;
    const dx=e.clientX-g.x,dy=e.clientY-g.y;
    if(!g.moved&&Math.hypot(dx,dy)<3)return;g.moved=true;
    let x=g.initial.x+dx*1920/g.bounds.width,y=g.initial.y+dy*1080/g.bounds.height;
    if(!e.altKey&&document.getElementById('weSnap').getAttribute('aria-pressed')==='true'){
      const snap=(v,max,width,canvas)=>[0,max/2,max].find(p=>Math.abs(p-v)*width/canvas<6)??v;
      x=snap(x,1920-g.initial.w,g.bounds.width,1920);y=snap(y,1080-g.initial.h,g.bounds.height,1080);
    }
    const maxY=1080-(g.id==='profile'?318:g.initial.h);
    g.next={...g.initial,x:Math.max(0,Math.min(Math.floor(1920-g.initial.w),Math.round(x))),y:Math.max(0,Math.min(Math.floor(maxY),Math.round(y)))};
    g.node.style.left=g.next.x/19.2+'%';g.node.style.top=g.next.y/10.8+'%';
    if(g.id==='party'){
      const guild=mirror.querySelector('[data-scene-object=guild]');
      if(guild){guild.style.left=(g.next.x+302)/19.2+'%';guild.style.top=(g.next.y+8)/10.8+'%'}
    }
  }
  mirror.addEventListener('pointerdown',e=>{
    const node=e.target.closest('[data-scene-object]');if(!node||e.button!==0||gesture)return;
    const id=node.dataset.sceneObject;if(!moveable.has(id))return;
    e.preventDefault();const initial=rect(id),bounds=stage.getBoundingClientRect();
    gesture={id,pointer:e.pointerId,node,initial,next:initial,bounds,x:e.clientX,y:e.clientY,moved:false};
    mirror.dataset.editingObject=id;node.focus({preventScroll:true});node.setPointerCapture(e.pointerId);
    window.addEventListener('pointermove',move);window.addEventListener('pointerup',release);window.addEventListener('pointercancel',cancel);window.addEventListener('blur',cancel);
  });
  mirror.onclick=e=>{
    const id=e.target.closest('[data-scene-object]')?.dataset.sceneObject;
    if(id&&!moveable.has(id))settings(id);
  };
  mirror.onkeydown=e=>{
    if(e.key==='Escape'&&gesture){e.preventDefault();cancel();return}
    const id=e.target.closest('[data-scene-object]')?.dataset.sceneObject;if(!id)return;
    if(e.key==='Enter'||e.key===' '){e.preventDefault();settings(id);return}
    const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!d||!moveable.has(id))return;e.preventDefault();const r=rect(id),step=e.shiftKey?10:1;
    save(id,{...r,x:r.x+d[0]*step,y:r.y+d[1]*step});
  };
  document.addEventListener('studio-mirror-painted',e=>{
    if(e.detail!==mirror)return;
    mirror.removeAttribute('aria-hidden');
    for(const n of mirror.querySelectorAll('[data-scene-object]')){
      const id=n.dataset.sceneObject;n.classList.toggle('we-object-selected',host.dataset.objectSelected===id);n.setAttribute('role','button');n.tabIndex=0;
      n.ariaLabel=labels[id];n.title=labels[id]+(moveable.has(id)?' · перетащить или открыть свойства':' · открыть свойства');
      n.dataset.moveable=String(moveable.has(id));n.draggable=false;
    }
  });
  document.getElementById('scene').addEventListener('change',cancel);document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel()});
  new MutationObserver(()=>{if(!mirror.getClientRects().length)cancel()}).observe(document.body,{attributes:true,attributeFilter:['data-page']});
}

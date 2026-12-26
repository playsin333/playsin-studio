import {musicAvailable,musicEnabled,setMusicSide} from './music-widget.js';
import {canvasHistory,recordCanvasEdit,discardCanvasEdit,undoCanvasEdit} from './canvas-history.js';
import {setupMatchCardEditor} from './match-card-editor.js';
import {loadMatchImages} from './match-card.js';
import {matchFeedStatus,statKeys,visibleMatches} from './match-feed.js';
import {candyStatusText} from './candy.js';
import {arrangement,paintWidgets,palette,resetWidgetLayout,widgetConfig,widgetEntries,widgetSpecs} from './widgets.js';

const scenes={normal:'Обычное лобби',win:'После победы',loss:'После поражения'};
const notes={
  clock:'Местное время компьютера.',utcClock:'Всемирное координированное время (UTC).',
  date:'Текущая дата компьютера.',timer:'Время с первого открытия лобби за этот запуск Dota.',
  signature:'Собственная строка в лобби. Текст попадёт в игровой ZIP.',
  lastFive:'Последние пять исходов в журнале, слева самый новый. В — победа, П — поражение, ? — исход не указан.',
  lastRanked:'Герой, исход, счёт и до шести предметов из журнала. В композиции можно выбрать обычную или рейтинговую историю и расставить элементы. Δ MMR доступна при известном рейтинге до и после.',
  todayBalance:'Завершённые игры сегодняшнего календарного дня. Знак вопроса обозначает записи без известного исхода.',
  todayHero:'Герой с наибольшим числом записей в журнале за сегодня. При одинаковом числе игр виджет показывает ничью.',
  resultStreak:'Последовательность одинаковых исходов начиная с самой свежей игры. Неизвестный исход или неоднозначный порядок прерывает счёт.',
  week:'Матчи за семь календарных дней, включая сегодня. Сумма Δ MMR и её покрытие учитывают рейтинговые игры с известными значениями до и после.',
  candies:'Включите «Лавка конфет» в разделе «Фишки» и примените проект. При замене наград счётчик обновится автоматически.',
  patch:'В игре открывает описание обновления 7.42.',shop:'В игре открывает страницу лавки Dark Carnival при её доступности.'
};
function opt(select,key,title){select.add(new Option(title,key))}
function element(tag,cls,text){
  const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;
}
export function setupWidgetEditor(settings,persist,refresh){
  const host=document.getElementById('gameWidgets');
  if(!host)return;
  settings.widgets??={};
  const currentScene=()=>document.getElementById('scene')?.value||'normal';
  const $=id=>host.querySelector('#'+id);
  host.innerHTML=`
    <div class="we-tools">
      <label>Сцена <select id="weScene"></select></label>
      <div class="we-add"><label>Виджет <select id="weAddType"></select></label><button type="button" id="weAdd" class="accent">Добавить на сцену</button></div>
      <div class="we-tool-actions"><button type="button" id="weSnap" aria-pressed="true" title="Выравнивать при перетаскивании">Привязка к сетке</button><button type="button" id="weUndo" disabled>Отменить</button></div>
    </div>
    <div class="we-stage"><div data-scene-mirror aria-hidden="true"></div>
      <div id="weOverlay"></div><i class="we-guide vertical" hidden></i><i class="we-guide horizontal" hidden></i>
    </div>
    <div class="we-desk">
      <div class="we-library"><h2>Каталог виджетов</h2>
        <div class="we-filter"><label>Вид <select id="weScope"><option value="all">Весь каталог</option><option value="stars">Избранное</option><option value="scene">В этой сцене</option></select></label></div>
        <div id="weCatalog"></div><small id="weNoWidgets" hidden>В этой сцене пока нет виджетов.</small>
      </div>
      <div class="we-inspector">
        <div class="we-ins-head"><h2 id="weTitle"></h2><label class="we-toggle" for="weSelectedEnabled">В сборке <span id="weToggleHolder"></span></label></div>
        <p id="weNote"></p>
        <div id="weSource" hidden><span id="weFeed"></span><button type="button" id="weJournal">К журналу</button><button type="button" id="weCandy">Настроить лавку</button></div>
        <button id="weMatchComposition" type="button" hidden>Настроить композицию матча…</button>
        <label class="we-sign" hidden>Текст подписи<input id="widget-text" type="text" maxlength="40" placeholder="Моё лобби"></label>
        <label class="we-date" hidden>Формат даты<select id="widget-longDate"><option value="false">Числа</option><option value="true">Число и месяц</option></select></label>
        <div class="we-grid">
          <label>X, px<input id="weX" type="number" min="0" max="1920" step="1"></label>
          <label>Y, px<input id="weY" type="number" min="0" max="1080" step="1"></label>
          <label>Масштаб<select id="weSize"></select></label>
          <label>Цвет<select id="widget-colour"></select></label>
        </div>
        <div class="we-ins-actions"><label><input id="weVisible" type="checkbox"> Показывать в этой сцене</label>
          <button id="weCenter" type="button">По центру</button><button type="button" id="weResetWidget">Удалить виджет со сцены</button></div>
        <output id="weStatus" aria-live="polite"></output>
      </div>
    </div>`;
  const sceneSelect=$('weScene'),holder=$('weToggleHolder'),catalog=$('weCatalog'),stage=host.querySelector('.we-stage');
  const overlay=$('weOverlay'),guideX=stage.querySelector('.vertical'),guideY=stage.querySelector('.horizontal');
  let selected='clock',snapping=true,drag=null,statusRevision=0;
  const musicPane=document.getElementById('musicSourceTile');
  musicPane.classList.add('we-inspector');
  const normalPane=host.querySelector('.we-inspector');
  normalPane.after(musicPane);
  const removeMusic=element('button',null,'Убрать из лобби');
  removeMusic.type='button';removeMusic.onclick=()=>setMusicSide('off');musicPane.append(removeMusic);
  const buttons=new Map(),checks=new Map();
  for(const [k,t] of Object.entries(scenes))opt(sceneSelect,k,t);
  for(const pct of [40,50,60,70,85,100,115,130,150,180])opt($('weSize'),String(pct/100),pct+' %');
  for(const [k,[title]] of Object.entries(palette))opt($('widget-colour'),k,title);
  const tell=text=>{$('weStatus').textContent=text};
  $('weJournal').onclick=()=>{
    document.dispatchEvent(new Event('studio-close-widget-dock'));
    document.querySelector('.sections [data-page="widgets"]')?.click();
    document.getElementById('openMatchJournal').click();
  };
  $('weCandy').onclick=()=>{
    const pageElement=id=>document.getElementById(id);
    if(!settings.candy){
      pageElement('candyEnabled').click();
      showSource();
      return;
    }
    document.dispatchEvent(new Event('studio-close-widget-dock'));
    document.querySelector('.sections [data-page=features]').click();
    pageElement('search').value='';pageElement('enabledOnly').checked=false;
    document.querySelector('[data-feature=candy] .feature-pick').click();
    pageElement('previewTitle').scrollIntoView({block:'nearest'});
  };
  function showSource(){
    const stats=statKeys.has(selected),candy=selected==='candies';
    $('weSource').hidden=!stats&&!candy;
    $('weJournal').hidden=!stats;
    $('weCandy').hidden=!candy;
    if(candy)$('weCandy').textContent=settings.candy?'Настроить лавку':'Включить счётчик';
    if(candy)$('weFeed').textContent=candyStatusText(settings);
    if(stats){
      const count=visibleMatches(settings.matches).length;
      const where=globalThis.playsinMusicAddress?'Для обновления в игре оставьте Studio в трее.':'В пакете останутся данные ручного журнала на момент сборки.';
      $('weFeed').textContent=matchFeedStatus()+' · '+count+' в журнале. '+where;
    }
  }
  document.addEventListener('studio-match-status',showSource);
  document.addEventListener('studio-candy-change',()=>{showSource();if(!drag)drawLayer();});
  const shot=()=>({clock:!!settings.clock,widgets:structuredClone(settings.widgets||{})});
  const restore=prev=>{settings.clock=prev.clock;settings.widgets=prev.widgets};
  function saveChange(change,message){
    const before=shot();change();const after=shot();
    if(JSON.stringify(before)===JSON.stringify(after)){draw();return}
    const key=selected,scene=currentScene();
    const entry=recordCanvasEdit({restoreWidget(){
      restore(before);selected=key;const sceneInput=document.getElementById('scene');
      if(sceneInput.value!==scene){sceneInput.value=scene;sceneInput.dispatchEvent(new Event('change'))}
      ++statusRevision;persist();draw();refresh();tell('Изменение отменено.');
    }});
    const version=++statusRevision;
    tell(message);draw();refresh();
    Promise.resolve(persist()).then(ok=>{
      if(ok!==false||version!==statusRevision)return;
      restore(before);discardCanvasEdit(entry);draw();refresh();tell('Изменение не сохранено.');
    });
  }
  function setRect(values){
    const table=settings.widgets.layouts??={};
    const row=table[currentScene()]??={};
    row[selected]={...row[selected],...values};
  }
  function place(values,message='Положение сохранено.'){
    saveChange(()=>setRect(values),message);
  }
  function select(key){
    if(key!=='music'&&!Object.hasOwn(widgetSpecs,key))return;
    document.dispatchEvent(new Event('studio-widget-selected'));selected=key;if($('weScope').value==='scene'&&!(key==='music'?musicEnabled():widgetConfig(settings)[key]))$('weScope').value='all';
    tell('');draw();
  }
  for(const [key,[title,group]] of Object.entries(widgetSpecs)){
    opt($('weAddType'),key,title);
    const b=element('button','we-catalog-card');b.type='button';b.dataset.catalogKey=key;
    b.append(element('b',null,title),element('small',null,group));
    b.onclick=()=>select(key);catalog.append(b);buttons.set(key,b);
    // Keep controls stable for keyboard focus, existing UI automation and labelled inputs.
    const box=element('input');box.id='widget-'+key;box.type='checkbox';box.ariaLabel='Включить '+title;holder.append(box);
    box.onchange=()=>saveChange(()=>{
      if(key==='clock')settings.clock=box.checked;else settings.widgets[key]=box.checked;
      if(box.checked&&widgetConfig(settings).layouts?.[currentScene()]?.[key]?.visible===false){
        settings.widgets.layouts[currentScene()][key].visible=true;
      }
    },box.checked?'Виджет включён в сборку.':'Виджет выключен.');
    checks.set(key,box);
  }
  if(musicAvailable){
    opt($('weAddType'),'music','Сейчас играет');
    const card=element('button','we-catalog-card');card.type='button';card.dataset.catalogKey='music';
    card.append(element('b',null,'Сейчас играет'),element('small',null,'Музыка'));
    card.onclick=()=>select('music');catalog.append(card);buttons.set('music',card);
  }
  const favoriteKey='studio.widgets.favorites';
  let favorites=new Set();
  try{favorites=new Set(JSON.parse(localStorage.getItem(favoriteKey)||'[]'))}catch{}
  const star=element('button','we-star');
  star.type='button';star.id='weStar';
  $('weScope').closest('.we-filter').append(star);
  star.onclick=()=>{
    if(favorites.has(selected))favorites.delete(selected);else favorites.add(selected);
    try{localStorage.setItem(favoriteKey,JSON.stringify([...favorites]))}catch{tell('Не удалось сохранить избранное.')}
    draw();
  };
  $('weAddType').onchange=e=>select(e.target.value);
  $('weAdd').onclick=()=>{
    select($('weAddType').value);
    if(selected==='music'){setMusicSide('right');return}
    const scene=currentScene();
    saveChange(()=>{
      const enabled=widgetConfig(settings)[selected];
      if(selected==='clock')settings.clock=true;else settings.widgets[selected]=true;
      const layouts=settings.widgets.layouts??={};
      for(const key of Object.keys(scenes)){
        if(enabled&&key!==scene)continue;
        const entries=layouts[key]??={};
        entries[selected]={...entries[selected],visible:key===scene};
      }
    },'Виджет добавлен. Перетащите его на нужное место.');
  };
  function drawLayer(){
    const entries=widgetEntries(settings,currentScene(),true);
    if(drag){
      const active=entries.find(e=>e.key===drag.key);
      if(active){active.x=drag.x;active.y=drag.y}
    }
    paintWidgets(overlay,entries,true);
    for(const node of overlay.children)node.setAttribute('aria-pressed',!host.dataset.objectSelected&&node.dataset.widgetKey===selected);
    return entries;
  }
  function draw(){
    const config=widgetConfig(settings),scene=currentScene();
    if(config.labels?.[scene])Object.assign(config,config.labels[scene]);
    sceneSelect.value=scene;
    const entries=drawLayer(),visible=new Set(entries.map(x=>x.key));
    if(musicEnabled())visible.add('music');
    $('weAddType').value=selected;
    $('weAdd').disabled=visible.has(selected);
    $('weAdd').textContent=visible.has(selected)?'Уже на сцене':'Добавить на сцену';
    for(const [key,b] of buttons){
      b.hidden=$('weScope').value==='scene'&&!visible.has(key)||$('weScope').value==='stars'&&!favorites.has(key);
      b.classList.toggle('is-favorite',favorites.has(key));
      b.setAttribute('aria-pressed',key===selected);
      b.dataset.enabled=visible.has(key);
      if(key==='music')continue;
      checks.get(key).checked=!!config[key];checks.get(key).hidden=key!==selected;
    }
    const starred=favorites.has(selected),name=selected==='music'?'Сейчас играет':widgetSpecs[selected][0];
    star.setAttribute('aria-pressed',String(starred));star.textContent=starred?'★ В избранном':'☆ В избранное';
    star.title=(starred?'Убрать из избранного · ':'В избранное · ')+name;star.ariaLabel=star.title;
    $('weNoWidgets').hidden=[...buttons.values()].some(b=>!b.hidden);
    $('weNoWidgets').textContent=$('weScope').value==='stars'?'Выберите виджет и нажмите «В избранное».':'В этой сцене пока нет виджетов.';
    normalPane.hidden=!!host.dataset.objectSelected||selected==='music';
    musicPane.hidden=!!host.dataset.objectSelected||selected!=='music';
    removeMusic.disabled=!musicEnabled();
    $('weUndo').disabled=!canvasHistory.length;
    if(selected==='music')return;
    const r=arrangement(config,scene,selected);
    host.querySelector('.we-toggle').htmlFor='widget-'+selected;
    $('weTitle').textContent=widgetSpecs[selected][0];$('weMatchComposition').hidden=selected!=='lastRanked';
    $('weNote').textContent=notes[selected];showSource();
    $('weX').max=1920-r.w;$('weY').max=1080-r.h;
    $('weX').value=drag?.x??r.x;$('weY').value=drag?.y??r.y;
    $('weVisible').checked=r.visible;$('widget-colour').value=r.colour;
    const size=$('weSize');for(const option of [...size.options])if(option.dataset.custom)option.remove();
    if(![...size.options].some(o=>Number(o.value)===r.scale)){
      const option=new Option(Math.round(100*r.scale)+' %',r.scale);option.dataset.custom='1';size.add(option);
    }
    size.value=r.scale;
    host.querySelector('.we-sign').hidden=selected!=='signature';host.querySelector('.we-date').hidden=selected!=='date';
    if(document.activeElement!==$('widget-text'))$('widget-text').value=config.text;
    $('widget-longDate').value=String(config.longDate);
    $('weUndo').disabled=!canvasHistory.length;
  }
  const matchRect=()=>arrangement(widgetConfig(settings),currentScene(),'lastRanked');
  const openCard=setupMatchCardEditor({
    read:()=>matchRect().card,rows:()=>visibleMatches(settings.matches),sceneTitle:()=>scenes[currentScene()],
    colour:()=>(palette[matchRect().colour]||palette.ivory)[1],enabled:()=>Boolean(settings.widgets.lastRanked&&matchRect().visible),
    apply:(card,on)=>saveChange(()=>{
      selected='lastRanked';setRect({card,visible:on});if(on)settings.widgets.lastRanked=true;
    },'Композиция матча сохранена.')
  });
  $('weMatchComposition').onclick=openCard;
  const shortcut=document.getElementById('lobbyEditMatch');
  if(shortcut)shortcut.onclick=()=>{select('lastRanked');openCard()};
  const allShortcut=document.getElementById('lobbyEditWidgets');
  if(allShortcut){
    const drawer=document.createElement('section');
    drawer.id='lobbyWidgetDock';drawer.hidden=true;
    drawer.innerHTML='<div class="lobby-widgets-head"><h2>Виджеты лобби</h2><button type="button">Готово</button></div><button id="addMediaWidget" type="button">Картинка или GIF…</button>';
    document.getElementById('lobbyPage').append(drawer);
    const anchor=document.createComment('widget editor');host.before(anchor);let wasHidden=false;
    function close(){
      if(drawer.hidden)return;drawer.hidden=true;anchor.after(host);host.hidden=wasHidden;cancelDrag();
    }
    allShortcut.onclick=()=>{
      if(!document.body.classList.contains('editing'))document.getElementById('editMode').click();
      if(drawer.hidden){wasHidden=host.hidden;host.hidden=false;drawer.append(host);drawer.hidden=false}
      draw();$('weAddType').focus();
    };
    drawer.querySelector('button').onclick=close;
    drawer.querySelector('#addMediaWidget').onclick=()=>document.dispatchEvent(new Event('studio-add-media'));
    document.addEventListener('studio-close-widget-dock',close);
    new MutationObserver(()=>{if(document.body.dataset.page!=='lobby')close()}).observe(document.body,{attributes:true,attributeFilter:['data-page']});
  }
  loadMatchImages().then(()=>{draw();document.dispatchEvent(new Event('studio-preview-refresh'))}).catch(()=>{});
  document.addEventListener('studio-scale-widget',e=>{
    select(e.detail.key);place({scale:e.detail.scale},'Масштаб сохранён.');
  });
  $('weVisible').onchange=e=>place({visible:e.target.checked},e.target.checked?'Виджет виден в этой сцене.':'Виджет скрыт в этой сцене.');
  $('weSize').onchange=e=>place({scale:e.target.valueAsNumber||Number(e.target.value)},'Размер сохранён.');
  $('widget-colour').onchange=e=>place({colour:e.target.value},'Цвет сохранён.');
  const sceneLabels=()=>settings.widgets.labels?.[currentScene()]||settings.widgets;
  $('widget-text').onchange=e=>saveChange(()=>{sceneLabels().text=e.target.value},'Подпись сохранена.');
  $('widget-longDate').onchange=e=>saveChange(()=>{sceneLabels().longDate=e.target.value==='true'},'Формат даты сохранён.');
  for(const [id,axis] of [['weX','x'],['weY','y']])$(id).onchange=e=>{
    if(!Number.isFinite(e.target.valueAsNumber)){draw();return}
    place({[axis]:Math.round(Math.max(0,Math.min(Number(e.target.max),e.target.valueAsNumber)))});
  };
  function resetSelectedWidget(){
    saveChange(()=>resetWidgetLayout(settings,currentScene(),selected),'Виджет убран из этой сцены. Его можно вернуть кнопкой «Отменить».');
  }
  $('weResetWidget').title='Удалить только из выбранной сцены. Действие можно отменить.';
  $('weResetWidget').onclick=resetSelectedWidget;
  document.addEventListener('studio-reset-widget',e=>{select(e.detail);resetSelectedWidget()});
  $('weCenter').onclick=()=>{const r=arrangement(widgetConfig(settings),currentScene(),selected);place({x:Math.round((1920-r.w)/2),y:Math.round((1080-r.h)/2)})};
  $('weSnap').onclick=()=>{snapping=!snapping;$('weSnap').setAttribute('aria-pressed',snapping)};
  const sceneInput=document.getElementById('scene');
  sceneSelect.onchange=()=>{sceneInput.value=sceneSelect.value;sceneInput.dispatchEvent(new Event('change'))};
  sceneInput?.addEventListener('change',()=>{cancelDrag();draw();document.dispatchEvent(new Event('studio-preview-refresh'))});
  $('weScope').onchange=draw;
  $('weUndo').onclick=()=>{if(undoCanvasEdit()){draw();tell('Изменение отменено.')}};
  document.addEventListener('studio-canvas-history',()=>{$('weUndo').disabled=!canvasHistory.length});
  function cancelDrag(){
    if(!drag)return;const current=drag;drag=null;
    window.removeEventListener('pointermove',moveWidget);window.removeEventListener('pointerup',releaseWidget);
    window.removeEventListener('pointercancel',cancelWidget);
    if(current.panel.hasPointerCapture(current.pointer))current.panel.releasePointerCapture(current.pointer);
    guideX.hidden=guideY.hidden=true;draw();
  }
  overlay.onpointerdown=e=>{
    const panel=e.target.closest('[data-widget-key]');if(!panel||e.button!==0||drag)return;
    e.preventDefault();select(panel.dataset.widgetKey);
    const bounds=stage.getBoundingClientRect(),r=arrangement(widgetConfig(settings),currentScene(),selected);
    drag={pointer:e.pointerId,key:selected,panel,dx:e.clientX,dy:e.clientY,rect:r,x:r.x,y:r.y,bounds};
    panel.setPointerCapture(e.pointerId);panel.focus({preventScroll:true});
    window.addEventListener('pointermove',moveWidget);window.addEventListener('pointerup',releaseWidget);
    window.addEventListener('pointercancel',cancelWidget);
  };
  function moveWidget(e){
    if(!drag||drag.pointer!==e.pointerId)return;
    const {rect:r,bounds}=drag;
    const axis=(raw,span,length,extent)=>{
      let value=Math.max(0,Math.min(span-length,raw));let guide=null;
      if(snapping&&!e.altKey){
        for(const mark of [0,(span-length)/2,span-length]){
          if(Math.abs(mark-value)*extent/span<=6){value=mark;guide=mark===0?0:mark===span-length?100:50;break}
        }
      }
      return [Math.round(value),guide];
    };
    const [x,gx]=axis(r.x+(e.clientX-drag.dx)*1920/bounds.width,1920,r.w,bounds.width);
    const [y,gy]=axis(r.y+(e.clientY-drag.dy)*1080/bounds.height,1080,r.h,bounds.height);
    drag.x=x;drag.y=y;guideX.hidden=gx===null;guideY.hidden=gy===null;
    if(gx!==null)guideX.style.left=gx+'%';if(gy!==null)guideY.style.top=gy+'%';
    $('weX').value=x;$('weY').value=y;drawLayer();
  };
  function releaseWidget(e){
    if(!drag||drag.pointer!==e.pointerId)return;
    const {x,y,rect}=drag;cancelDrag();if(x!==rect.x||y!==rect.y)place({x,y});
  };
  function cancelWidget(e){if(drag?.pointer===e.pointerId)cancelDrag()}
  stage.addEventListener('keydown',e=>{if(e.key==='Escape'&&drag){e.preventDefault();cancelDrag()}});
  window.addEventListener('blur',cancelDrag);
  overlay.onkeydown=e=>{
    const panel=e.target.closest('[data-widget-key]');if(!panel)return;
    const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    if(e.key==='Enter'||e.key===' '){e.preventDefault();select(panel.dataset.widgetKey);return}
    if(!Object.hasOwn(arrows,e.key))return;
    e.preventDefault();select(panel.dataset.widgetKey);const r=arrangement(widgetConfig(settings),currentScene(),selected);
    const step=e.shiftKey?10:1,[dx,dy]=arrows[e.key];place({x:Math.max(0,Math.min(1920-r.w,r.x+dx*step)),y:Math.max(0,Math.min(1080-r.h,r.y+dy*step))});
  };
  host.onkeydown=e=>{if(e.ctrlKey&&e.key.toLowerCase()==='z'&&!e.target.matches('input,textarea')){e.preventDefault();e.stopPropagation();$('weUndo').click()}};
  document.addEventListener('studio-widget-object-change',e=>{
    draw();tell(e.detail.name+' · положение сохранено.');
  });
  document.addEventListener('studio-select-widget',e=>select(e.detail));
  document.addEventListener('studio-widgets-change',()=>{if(!drag)draw()});
  document.addEventListener('studio-music-change',draw);
  function enter(){
    if(!host.offsetParent){cancelDrag();return}
    draw();document.dispatchEvent(new Event('studio-preview-refresh'));
  }
  new MutationObserver(enter).observe(document.body,{attributes:true,attributeFilter:['data-page']});
  new MutationObserver(enter).observe(host,{attributes:true,attributeFilter:['hidden']});
  setInterval(()=>{if(host.offsetParent&&!drag)drawLayer()},1000);
  draw();document.dispatchEvent(new Event('studio-preview-refresh'));
}

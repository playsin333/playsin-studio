import {csMenu,games,ico,toggle} from './view.js';
import {preferencesMarkup,checkMarkup} from './preferences.js';
import {extendFinder} from '../tool-finder.js';
import {results} from './search.js';
import {applicationOptions,modes,tones} from './workspace-model.js';

const $=s=>document.querySelector(s);
const prefKey='studio.application.v1';
function read(key){
  try{return JSON.parse(localStorage.getItem(key))||{}}catch{return {}}
}
function mountPreferences(){
  const target=$('[data-content=settings]'),dota=target.querySelector('.beta-settings');
  const app=dota.querySelector('.settings-group:last-child');
  const [,windowCard,about]=app.querySelectorAll('section');
  const tone=$('#tone'),motion=$('#lessMotion');
  const common=document.createElement('div');
  common.id='applicationPrefs';common.className='appGrid';common.hidden=true;
  common.innerHTML=`
    <section class="appCard appLook">
      <h2>Интерфейс</h2>
      <div class="appColor">
        <div><strong>Тема Studio</strong><small id="toneLabel"></small></div>
        <div class="appPalette" role="group" aria-label="Тема Studio">
          ${Object.entries(tones).map(([id,[label,color]])=>`<button type="button" title="${label}" aria-label="${label}" data-tint="${id}" style="--chip:${color}">${ico('tick',16)}</button>`).join('')}
        </div>
      </div>
      <label class="appSwitch"><span>Компактное меню<small id="compactHelp">Показывать только значки</small></span><input id="compactUI" type="checkbox" role="switch"></label>
      <label class="appSwitch" id="motionOption"><span>Меньше анимации<small>Отключить переходы в интерфейсе</small></span></label>
    </section>
    <section class="appCard appWindow">
      <h2>Запуск и окно</h2>
      <div class="appStart">
        <strong>Игра при запуске</strong>
        <div class="appSegments" role="group" id="startPage" aria-label="Игра при запуске">
        ${modes.map(([id,label])=>`<button type="button" data-start="${id}">${label}</button>`).join('')}
        </div>
      </div>
      <div class="appTray"><strong>Окно и трей</strong><small>Крестик сворачивает Studio в трей.</small></div>
    </section>
  `;
  // Retain the original controls and event handlers that save the Dota project.
  tone.hidden=true;tone.tabIndex=-1;
  common.querySelector('.appColor').append(tone);
  motion.setAttribute('role','switch');
  common.querySelector('#motionOption').append(motion);
  common.querySelector('.appTray').append(windowCard.querySelector('.panel-actions'));
  about.className='appCard appAbout';
  if(window.playsinPrivate){
    about.querySelector('p').textContent=about.querySelector('p').textContent.replace(' · Windows',' · CS2 Local · Windows');
    about.querySelector('[data-native=updates]').textContent='Об обновлениях';
  }
  common.append(about);
  app.remove();
  for(const heading of dota.querySelectorAll('.settings-group>h2'))heading.remove();
  dota.id='dotaPrefs';dota.hidden=true;
  const reset=$('#localResetTile');
  reset.querySelector('h2').textContent='Сброс проекта Dota 2';
  reset.querySelector('p').textContent='Очистить проект в Studio. Установленное оформление в игре останется на месте.';
  const csOptions=document.createElement('div');csOptions.id='cs2-preferences';csOptions.hidden=true;
  const opts=csOptions.attachShadow({mode:'open'});
  opts.innerHTML=`<link rel="stylesheet" href="cs2/editor.css"><link rel="stylesheet" href="cs2/preferences.css">
    <link rel="stylesheet" href="cs2/controls.css"><div class="studio">${preferencesMarkup(ico,toggle)}${checkMarkup(ico)}</div>`;
  const tabs=document.createElement('div');
  tabs.className='prefsTabs';tabs.role='group';tabs.setAttribute('aria-label','Разделы настроек');
  tabs.innerHTML=`<button type="button" data-prefs-tab="general" aria-controls="applicationPrefs">Общие</button>
    <button type="button" data-prefs-tab="dota" aria-controls="dotaPrefs">Dota 2</button>
    <button type="button" data-prefs-tab="cs2" aria-controls="cs2-preferences">CS2</button>`;
  target.querySelector('.section-intro').append(tabs);
  target.insertBefore(common,dota);target.append(csOptions);
  return {opts,tabs,panes:{general:common,dota,cs2:csOptions}};
}

function bindAppearance(){
  const body=document.body,select=$('#tone'),less=$('#lessMotion'),compact=$('#compactUI');
  const old=read('cs2.interface.r2'),saved=read(prefKey),game=localStorage.getItem('studio.game')||(window.playsinStartCS?'cs2':'dota');
  let prefs=applicationOptions(saved,old,game,body.dataset.tone,less.checked);
  const narrow=matchMedia('(max-width:920px)');
  function layout(){
    body.classList.toggle('icons-only',prefs.compactUI||narrow.matches);
    $('#compactHelp').textContent=narrow.matches&&!prefs.compactUI?'В узком окне включается автоматически':'Показывать только значки';
  }
  narrow.addEventListener('change',layout);
  function paint(){
    const [label,color]=tones[prefs.tone];
    $('#toneLabel').textContent=label;
    body.dataset.tone=prefs.tone;
    body.style.setProperty('--accent',color);
    body.classList.toggle('low-motion',prefs.lessMotion);
    layout();
    compact.checked=prefs.compactUI;
    for(const choice of document.querySelectorAll('[data-tint]'))choice.setAttribute('aria-pressed',String(choice.dataset.tint===prefs.tone));
    for(const choice of document.querySelectorAll('[data-start]'))choice.setAttribute('aria-pressed',String(choice.dataset.start===prefs.startPage));
  }
  function save(changes){
    Object.assign(prefs,changes);paint();localStorage.setItem(prefKey,JSON.stringify(prefs));
  }
  function setDotaTone(key){
    if(select.value!==key){select.value=key;select.dispatchEvent(new Event('change',{bubbles:true}))}
  }
  select.addEventListener('change',()=>{if(Object.hasOwn(tones,select.value))save({tone:select.value})});
  for(const b of document.querySelectorAll('[data-tint]'))b.onclick=()=>setDotaTone(b.dataset.tint);
  for(const b of document.querySelectorAll('[data-start]'))b.onclick=()=>save({startPage:b.dataset.start});
  compact.onchange=()=>save({compactUI:compact.checked});
  less.addEventListener('change',()=>save({lessMotion:less.checked}));
  paint();
  // Dota initialises its IndexedDB-backed preferences asynchronously.
  function ready(){
    prefs=applicationOptions(read(prefKey),old,game,body.dataset.tone,less.checked);
    setDotaTone(prefs.tone);
    if(less.checked!==prefs.lessMotion){
      less.checked=prefs.lessMotion;less.dispatchEvent(new Event('change',{bubbles:true}));
    }
    save({});
  }
  return {ready,start:prefs.startPage==='last'?game:prefs.startPage};
}

export function createShell(host){
  const body=document.body,rail=$('.sections'),pages=rail.querySelector('.rail-pages');
  body.classList.add('studio-unified');
  pages.id='dotaPages';
  rail.querySelector('.rail-brand').insertAdjacentHTML('afterend',games);
  pages.insertAdjacentHTML('afterend',csMenu);
  const csPages=$('#csPages'),drawer=rail.querySelector('button[data-page=settings]'),dota=$('#toDota'),cs=$('#toCs2');
  const {opts,panes,tabs}=mountPreferences(),appearance=bindAppearance();
  const toast=document.createElement('output');
  toast.id='feedback';toast.setAttribute('aria-live','polite');toast.hidden=true;body.append(toast);
  const csButtons=[...csPages.querySelectorAll('button')];
  const find=$('#findTool');
  find.setAttribute('aria-label','Поиск по студии');find.title='Поиск (Ctrl+K)';
  function revealSection(){
    const selected=rail.querySelector('.rail-pages:not([hidden]) [aria-current=page]');
    if(selected)selected.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  new ResizeObserver(revealSection).observe(rail);
  let isCS=appearance.start!=='dota',inSettings=false,section='lobby',lastDota='home',activeTab='general',mounted=false;
  function paint(){
    host.hidden=!isCS||inSettings;
    csPages.hidden=!isCS;pages.hidden=isCS;
    body.classList.toggle('cs-workspace',!host.hidden);
    body.dataset.studioGame=isCS?'cs2':'dota';
    for(const panel of [$('#featurePage'),$('#lobbyPage')])panel.inert=!host.hidden;
    cs.setAttribute('aria-pressed',String(isCS));dota.setAttribute('aria-pressed',String(!isCS));
    for(const b of rail.querySelectorAll('[data-page],[data-section]')){
      const active=inSettings?b===drawer:isCS?b.dataset.section===section:b.dataset.page===lastDota;
      if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
    }
    revealSection();
    localStorage.setItem('studio.game',isCS?'cs2':'dota');
  }
  function mark(name){section=name;paint()}
  function connect({showCS,leave,enter,prefs,check,searchTarget,closeMenus}){
    function tab(name='general',panel){
      closeMenus();
      activeTab=Object.hasOwn(panes,name)?name:'general';
      for(const [key,pane] of Object.entries(panes))pane.hidden=key!==activeTab;
      for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.prefsTab===activeTab));
      $('#featurePage').scrollTop=0;
      if(activeTab==='cs2'){
        opts.querySelector('#prefsPage').hidden=!!panel;
        opts.querySelector('#checkPage').hidden=!panel;
        if(panel)check(panel);else prefs.show();
      }
    }
    function settings(name='general',panel){
      const guide=name==='guide';
      if(!inSettings)drawer.click();
      tab(guide?'cs2':name,panel);
      if(guide){
        const row=opts.querySelector('#tryGuide');
        row.scrollIntoView({block:'nearest'});row.focus({preventScroll:true});
      }
    }
    function choose(csGame,name){
      if(!csGame){
        const target=$('.sections [data-page="'+(name||lastDota)+'"]');
        if(!target)return;
        isCS=false;inSettings=false;leave();paint();
        if(body.dataset.page!==target.dataset.page)target.click();
        else {lastDota=target.dataset.page;paint()}
      }else{
        closeMenus();
        const wasHidden=host.hidden;
        isCS=true;inSettings=false;paint();
        if(name&&name!==section)showCS(name);
        else if(wasHidden)enter(section);
      }
    }
    for(const b of csButtons)b.onclick=()=>choose(true,b.dataset.section);
    cs.onclick=()=>choose(true);
    dota.onclick=()=>choose(false);
    for(const b of tabs.children)b.onclick=()=>tab(b.dataset.prefsTab);
    // Run after the original Dota navigation and installation-status handlers.
    rail.addEventListener('click',e=>{
      // body also carries data-page while Dota is mounted. Only real navigation buttons change games.
      const button=e.target.closest('button[data-page]');
      if(!button)return;
      if(button===drawer){
        leave();inSettings=true;paint();tab();
      }else{
        lastDota=button.dataset.page;
        // The Dota boot sequence opens Home while CS2 can already be visible.
        if(mounted){inSettings=false;isCS=false;leave()}
        paint();
      }
    });
    function ready(){
      mounted=true;appearance.ready();
      if(inSettings&&body.dataset.page!=='settings'){const page=activeTab;drawer.click();tab(page)}
      paint();
    }
    const actions={isCS:()=>isCS,settings,choose,target:searchTarget};
    const query=$('#toolQuery');
    query.placeholder='Раздел, настройка, герой или игрок';
    query.insertAdjacentHTML('beforebegin',ico('search',18));
    $('#toolFinder').insertAdjacentHTML('beforeend',`
      <div class="finderKeys" aria-hidden="true">
        <span><kbd>↑</kbd><kbd>↓</kbd> Выбрать</span>
        <span><kbd>Enter</kbd> Открыть</span>
      </div>`);
    extendFinder((base,term)=>results(base,term,actions));
    if(body.dataset.ready==='true')ready();
    else{
      const watcher=new MutationObserver(()=>{
        if(body.dataset.ready==='true'){watcher.disconnect();ready()}
      });
      watcher.observe(body,{attributes:true,attributeFilter:['data-ready']});
    }
    paint();return {settings,choose};
  }
  paint();return {opts,toast,connect,mark};
}

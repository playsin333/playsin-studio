import {bindSelects} from './selects.js';
import {html,ico,groupNames} from './view.js';
import {legacyBanner,visibleMedia} from './workspace-model.js';
import {createShell} from './studio-shell.js';
import {settings} from './settings.js';
import {preferences} from './preferences.js';

const host=document.createElement('div');
host.id='cs2-root';
document.body.appendChild(host);
const root=host.attachShadow({mode:'open'});
root.innerHTML=html;
const selects=bindSelects(root);
const shell=createShell(host),options=shell.opts;
const prefSelects=bindSelects(options);
const q=s=>s==='#feedback'?shell.toast:root.querySelector(s)||options.querySelector(s);
const all=s=>[...root.querySelectorAll(s),...options.querySelectorAll(s)];
const web=window.chrome.webview;
const pending=new Map();
let serial=0;
function rpc(command,value={},update=null){
  return new Promise((ok,fail)=>{
    const id=++serial;
    pending.set(id,{ok,fail,update});
    web.postMessage('cs2:'+JSON.stringify({id,command,value}));
  });
}
web.addEventListener('message',e=>{
  const msg=e.data;
  if(msg?.type!=='cs2'||!pending.has(msg.id))return;
  const task=pending.get(msg.id);
  if(msg.kind==='progress'){task.update?.(msg.value);return}
  pending.delete(msg.id);
  if(msg.kind==='error')task.fail(Error(msg.value));else task.ok(msg.value);
});

let toastTimer;
function notify(text,bad=false){
  clearTimeout(toastTimer);
  const el=q('#feedback');
  el.classList.toggle('error',bad);el.textContent=text;el.hidden=false;
  toastTimer=setTimeout(()=>el.hidden=true,bad?8800:3400);
}
function paint(el){
  const n=100*(+el.value-Number(el.min))/(Number(el.max)-Number(el.min));
  el.style.setProperty('--at',n+'%');
}
const cfg=settings({q,all,rpc,notify,paint,navigate});
const framing={zoom:100,panX:50,panY:50,mirror:false,caption:'',titleX:50,titleY:78,fontSize:40,fontColor:'#ffffff'};
const frameNumbers=['zoom','panX','panY','titleX','titleY','fontSize'];
const defaults={id:'paris',strength:100,light:0,saturation:100,contrast:100,agent:false,cards:true,linear:false,...framing};
const presets={clear:[100,0,100,100],natural:[0,0,100,100],rich:[100,3,111,105]};
const keys=['strength','light','saturation','contrast'];
const storeKey='cs2.lobby.v4';
function load(){
  const init={...defaults};
  try{
    const user=JSON.parse(localStorage.getItem(storeKey)||'{}');
    if(user.id==='paris'||/^[a-f0-9]{64}$/.test(user.id))init.id=user.id;
    for(const key of [...keys,...frameNumbers]){
      const el=q('#'+key);
      if(Number.isInteger(user[key])&&user[key]>=+el.min&&user[key]<=+el.max)init[key]=user[key];
    }
    for(const k of ['cards','agent','linear','mirror'])if(typeof user[k]==='boolean')init[k]=user[k];
    if(typeof user.caption==='string')init.caption=user.caption.slice(0,24);
    if(/^#[a-f0-9]{6}$/i.test(user.fontColor))init.fontColor=user.fontColor;
  }catch{}
  return init;
}
let state=load(),section='lobby',library=[],available=null,health=null,working='',dirty=false,comparing=false,previewId='';
let statusCheck=null,statusError='',stamp=0,debounce;
const undo=[],redo=[];
const scene=()=>{const {cards,...data}=state;return data};
const sceneToken=()=>JSON.stringify(scene());
const movie=q('#video'),still=q('#photo');
const profiles=new Map();
let playing=true,background=false,slowTick=0;
const prefs=preferences({q,all,rpc,notify,cfg,
  navigate:(name,panel)=>name==='pros'?app.choose(true,name):navigate(name,panel),
  playback:options=>{
  if(options.playRate!==previousRate)playing=options.playRate!=='still';
  previousRate=options.playRate;
  syncPlayback();
}});
let previousRate=prefs.get().playRate;
playing=previousRate!=='still';
const lobbyVisible=()=>section==='lobby'&&!host.hidden&&(!document.hidden||!prefs.get().savePower);

function save(){
  localStorage.setItem(storeKey,JSON.stringify(state));
  q('#undo').disabled=!undo.length||!!working;
  q('#redo').disabled=!redo.length||!!working;
}
function modify(change,coalesce=false){
  if(working)return;
  const old=sceneToken(),next={...state,...change};
  if(JSON.stringify(next)===JSON.stringify(state))return;
  if(!coalesce||!dirty){
    undo.push({...state});if(undo.length>60)undo.shift();
  }
  dirty=coalesce;redo.length=0;state=next;
  paintState(old!==sceneToken());
}
function step(from,to){
  if(working||!from.length)return;
  const old=sceneToken();
  dirty=false;to.push({...state});state=from.pop();paintState(old!==sceneToken())
}
q('#undo').onclick=()=>step(undo,redo);
q('#redo').onclick=()=>step(redo,undo);

function interpolate(points,v){
  for(let i=1;i<points.length;i++){
    const [x,y]=points[i], [prev,a]=points[i-1];
    if(v<=x)return a+(y-a)*(v-prev)/(x-prev);
  }
  return points.at(-1)[1];
}
function curve(points,fn=x=>x){
  return Array.from({length:256},(_,x)=>Math.min(1,Math.max(0,fn(interpolate(points,x),x)/255)).toFixed(5)).join(' ');
}
const transfer=[[0,0],[15,2],[25,6],[36,20],[50,50],[64,77],[90,116],[125,162],[165,208],[195,234],[225,248],[255,255]];
const simulated=curve([[0,27],[7,28],[20,35],[49,49],[77,65],[116,91],[162,127],[208,165],[234,187],[255,200]]);
function color(){
  const [strength,light,sat,contrast]=comparing?presets.natural:keys.map(k=>state[k]);
  const table=curve(transfer,(v,x)=>((x+(v-x)*strength/100-127.5)*contrast/100+127.5)*2**(light/50));
  for(const c of q('#tone').children)c.setAttribute('tableValues',table);
  q('#sat').setAttribute('values',String(sat/100*(1+strength*.0018)));
  const linear=state.linear&&!comparing;
  for(const c of q('#engineTone').children)c.setAttribute('tableValues',linear?'0 1':simulated);
  q('#engineSat').setAttribute('values',linear?'1':'0.84');
  q('#compareTag').hidden=!comparing;
  q('#compare').setAttribute('aria-pressed',String(comparing));
}
function paintState(changed){
  for(const key of frameNumbers){
    const el=q('#'+key);el.value=state[key];paint(el);
    q('#'+key+'Value').textContent=state[key]+(key==='fontSize'?' px':'%');
  }
  q('#mirror').checked=state.mirror;
  for(const key of ['caption','fontColor'])if(q('#'+key).value!==state[key])q('#'+key).value=state[key];
  for(const el of [movie,still]){
    el.style.transformOrigin=(state.mirror?100-state.panX:state.panX)+'% '+state.panY+'%';
    const zoom=state.zoom/100;
    el.style.transform=state.mirror?'translateX('+((state.panX-50)*.02*100)+'%) scale('+(-zoom)+','+zoom+')':'scale('+zoom+')';
  }
  for(const k of ['panX','panY'])q('#'+k).disabled=!!working||state.zoom===100;
  const caption=q('#previewCaption');
  caption.textContent=state.caption;
  caption.style.fontSize=state.fontSize/16+'cqw';
  caption.style.color=state.fontColor;
  caption.style.left=(2.375+.9525*state.titleX)+'%';
  caption.style.top=(3.333+.93334*state.titleY)+'%';
  caption.style.transform='translate(-'+state.titleX+'%,-'+state.titleY+'%)';
  q('#captionConfig').hidden=!state.caption;
  for(const key of keys){
    const el=q('#'+key);el.value=state[key];paint(el);
    q('#'+key+'Value').textContent=key==='light'?((state[key]>0?'+':'')+(state[key]/50).toFixed(2)+' EV'):state[key]+'%';
  }
  for(const btn of all('[data-preset]'))btn.classList.toggle('active',!state.linear&&keys.every((k,i)=>state[k]===presets[btn.dataset.preset][i]));
  q('#linear').checked=state.linear;
  q('#colorHint').textContent=state.linear?'Отдельная сцена с фиксированным светом. Это прогноз, в игре края могут быть темнее.':'Цвет в CS2 показан приблизительно. Игра добавляет своё затемнение по краям.';
  q('#agent').checked=state.agent;
  q('#model').hidden=!state.agent;
  q('#cards').checked=state.cards;
  q('#cardsLayer').hidden=!state.cards;
  if(library.length&&previewId!==state.id)preview();
  for(const b of all('.choice')){
    const yes=b.dataset.media===state.id;b.setAttribute('aria-pressed',String(yes));
    b.querySelector('svg').style.visibility=yes?'visible':'hidden';
  }
  color();save();
  if(changed)probe();
}
for(const k of [...keys,...frameNumbers]){
  const el=q('#'+k);
  el.addEventListener('input',()=>modify({[k]:+el.value},true));
  el.addEventListener('change',()=>dirty=false);
  el.addEventListener('blur',()=>dirty=false);
}
for(const k of ['caption','fontColor']){
  const el=q('#'+k);
  el.oninput=()=>modify({[k]:el.value},true);
  el.onchange=el.onblur=()=>dirty=false;
}
q('#mirror').onchange=e=>modify({mirror:e.target.checked});
q('#resetFrame').onclick=()=>modify(framing);
function preset(name){modify({...Object.fromEntries(keys.map((k,i)=>[k,presets[name][i]])),linear:false})}
q('#linear').onchange=e=>{
  const linear=e.target.checked;
  modify({linear,strength:linear?0:100});
};
for(const b of all('[data-preset]'))b.onclick=()=>preset(b.dataset.preset);
q('#resetColor').onclick=()=>preset('clear');
for(const k of ['agent','cards'])q('#'+k).onchange=e=>modify({[k]:e.target.checked});
const resetCompare=()=>{if(comparing){comparing=false;color()}};
q('#compare').onpointerdown=e=>{
  q('#compare').setPointerCapture(e.pointerId);comparing=true;color();
};
for(const name of ['pointerup','pointercancel','lostpointercapture','blur'])q('#compare').addEventListener(name,resetCompare);
q('#compare').onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();comparing=true;color()}};
q('#compare').onkeyup=resetCompare;
window.addEventListener('blur',resetCompare);

const sourceUrl=m=>(m.id==='paris'?'https://cs2-studio.local/':'https://cs2-media.local/')+encodeURIComponent(m.file);
const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
function timer(){
  if(movie.hidden)return;
  const t=movie.currentTime||0;
  q('#time').textContent=clock(t);
  q('#position').value=Math.round(t*1000);paint(q('#position'));
}
function transport(){
  const moving=playing&&!movie.hidden;
  q('#play').innerHTML=ico(moving?'pause':'play');
  q('#play').title=moving?'Пауза • Пробел':'Смотреть • Пробел';
  q('#play').setAttribute('aria-label',q('#play').title);
}
function syncPlayback(){
  clearInterval(slowTick);slowTick=0;
  transport();
  if(!playing||!lobbyVisible()||movie.hidden||!movie.getAttribute('src')||
      (prefs.get().savePower&&background)){
    movie.pause();return;
  }
  if(prefs.get().playRate==='slow'){
    movie.pause();
    slowTick=setInterval(()=>{
      if(movie.readyState>=1&&movie.duration>0&&!movie.seeking)movie.currentTime=(movie.currentTime+1)%movie.duration;
    },1000);
  }else if(movie.paused)movie.play().catch(e=>{if(e.name!=='AbortError'&&playing)notify('Не удалось воспроизвести ролик.',true)});
}
movie.ontimeupdate=timer;movie.onplay=movie.onpause=transport;
movie.onloadedmetadata=()=>{
  q('#position').max=Math.round((movie.duration||8)*1000);
  q('#duration').textContent=clock(Math.round(movie.duration||8));timer();
};
movie.onerror=()=>{if(!movie.hidden&&movie.getAttribute('src'))notify('Не удалось показать этот ролик в WebView2.',true)};
q('#position').oninput=e=>{movie.currentTime=+e.target.value/1000;timer()};
function playPause(){
  if(movie.hidden)return;
  playing=!playing;syncPlayback();
}
q('#play').onclick=playPause;
function preview(){
  const m=library.find(m=>m.id===state.id);if(!m)return;
  previewId=state.id;
  movie.pause();movie.hidden=m.still;still.hidden=!m.still;
  if(m.still){still.src=sourceUrl(m);movie.removeAttribute('src');movie.load()}
  else{movie.src=sourceUrl(m);movie.muted=true}
  playing=prefs.get().playRate!=='still';syncPlayback();
  for(const id of ['time','position','duration','play'])q('#'+id).hidden=m.still;
  q('.separator').style.marginLeft=m.still?'auto':'0';
  q('#mediaHint').textContent=m.still?'Фото заполняет кадр 16:9. Лишнее обрезается по центру.':'Цикл 8 с · 25 кадров/с · Без звука. Короткие ролики повторяются, длинные обрезаются.';
}
function drawLibrary(){
  const list=q('#library');list.replaceChildren();
  q('#count').textContent=String(library.length);
  for(const m of library){
    const row=document.createElement('button');row.className='choice';row.dataset.media=m.id;row.title=m.name;
    const thumb=document.createElement(m.still?'img':'video');
    if(!m.still){thumb.muted=true;thumb.preload='metadata';thumb.playsInline=true}
    thumb.src=sourceUrl(m)+(m.still?'':'#t=0.1');thumb.setAttribute('aria-hidden','true');
    const words=document.createElement('span'),txt=document.createElement('strong'),meta=document.createElement('small');
    const names={'Paris-Dust-Loop.webm':'Paris Dust Loop','pinterest-reference-720.mp4':'Pinterest 720'};
    txt.textContent=names[m.name]||m.name.replace(/\.[^.]+$/,'');
    meta.textContent=m.name.split('.').at(-1).toUpperCase()+' · '+m.width+' × '+m.height;
    words.append(txt,meta);row.append(thumb,words);row.insertAdjacentHTML('beforeend',ico('tick',16));
    row.onclick=()=>modify({id:m.id});list.append(row);
  }
}
function tab(colors){
  const frame=colors==='frame';
  q('#colors').hidden=colors!==true;q('#sources').hidden=!!colors;
  q('#framing').hidden=!frame;
  q('#frameTab').setAttribute('aria-selected',String(frame));
  q('#colorsTab').setAttribute('aria-selected',String(colors===true));
  q('#sourceTab').setAttribute('aria-selected',String(!colors));
}
q('#frameTab').onclick=()=>tab('frame');
q('#sourceTab').onclick=()=>tab(false);q('#colorsTab').onclick=()=>tab(true);

function stage(){
  const button=q('#build'),remove=q('#removeBackground'),ready=!!available?.ready;
  const installed=!!health?.ours,selected=installed&&!!health.tag&&health.tag===available?.tag;
  const offline=health&&!health.running&&!health.legacy&&!installed&&!health.compatible&&!ready;
  const showHelp=!!health?.reason&&!offline&&!health.running;
  const hint=cfg.map()&&cfg.map()!=='de_ancient'?'Выбери «Ancient · день» в меню CS2.':'В CS2 выбери «Ancient · день».';
  q('#stageTitle').textContent=working||(statusError?'Проверка недоступна':!health||!available?'Проверяю сцену…':selected?'Фон установлен':
    installed?'Выбран другой фон':ready?'Сцена готова':'Фон выбран');
  q('#buildLed').className=health?.reason?'warn':(ready||selected)&&!working?'ok':'';
  q('#stageText').textContent=working?'Настройки сохранены в Studio':statusError||health?.reason||(!health?'Проверяю файлы игры…':
    selected?hint:installed?'Оригинал Ancient сохранён в Studio.':ready?'Ancient · день · '+(available.size/1048576).toFixed(1).replace('.',',')+' МБ':'Studio соберёт сцену при установке.');
  if(!working)q('#progress').hidden=true;
  button.dataset.ready=String(ready);
  button.disabled=!!working||(!statusError&&(!available||!health||health.running||(selected&&!showHelp)));
  button.innerHTML=working?working:statusError?ico('reset')+'Повторить проверку':!available||!health?'Подготовка…':offline?ico('cube')+'Собрать сцену':
    showHelp?ico('check')+'Файлы игры':selected?ico('tick')+'Установлен':installed?ico('reset')+'Заменить фон':ico('download')+'Установить фон';
  button.title=offline?'Сохранить сцену в Studio':health?.reason||hint;
  remove.hidden=!installed;
  remove.disabled=q('#restore').disabled=!health?.restore||!!health?.running||!!working;
  remove.title=health?.running?health.reason:'Вернуть оригинальный Ancient';
}
function busy(value=''){
  working=value;
  for(const el of all('#import,#agent,#cards,.choice,#colors button,#colors input,#framing input,#framing button'))el.disabled=!!working;
  for(const k of ['panX','panY'])q('#'+k).disabled=!!working||state.zoom===100;
  save();stage();
}
function probe(){
  clearTimeout(debounce);
  const token=sceneToken(),n=++stamp;
  if(profiles.has(token)){available=profiles.get(token);stage();return}
  available=null;stage();
  debounce=setTimeout(async()=>{
    try{
      const answer=await rpc('ready',scene());
      profiles.set(token,answer);
      if(n===stamp){available=answer;stage()}
    }catch(e){if(n===stamp){q('#stageTitle').textContent='Ошибка проверки';notify(e.message,true)}}
  },160);
}
function displayStatus(s){
  const text=(key,t)=>q('#'+key).textContent=t;
  text('gameVersion',s.version||'Не найдена');
  const ready=(s.original||s.ours)&&s.compatible&&!s.legacy;
  q('#healthLabel').classList.toggle('blocked',!ready);
  q('.noticeLine').classList.toggle('positive',!s.reason);
  text('healthLabel',ready?(s.ours?'Фон Studio':'Оригинал проверен'):'Нужна проверка');
  q('#restore').innerHTML=ico('reset',17)+(s.legacy?'Восстановить':'Восстановить Ancient');
  text('stock',s.label);text('match',s.compatible?'Версия поддерживается':'Версия не подтверждена');
  text('gameRunning',s.running?'Запущена':'Закрыта');
  text('reason',s.reason||(s.ours?'Фон останется после закрытия игры. Его можно сменить в лобби.':'Можно установить фон в лобби.'));
  text('brief',s.original&&s.compatible?'CS2 · '+s.version:s.label);
  q('#led').className=ready?'ok':'warn';
}
function status(show=false){
  if(!statusCheck)statusCheck=readStatus(show).finally(()=>{statusCheck=null});
  return statusCheck;
}
async function readStatus(show){
  try{
    health=await rpc('status');statusError='';displayStatus(health);
    if(show)notify(health.reason||health.label);
  }catch(e){
    health=null;statusError=e.message;q('#healthLabel').textContent='Нет данных';q('#healthLabel').classList.add('blocked');q('#brief').textContent='Нет данных CS2';q('#reason').textContent=e.message;
    q('#gameVersion').textContent='Нет данных';if(show)notify(e.message,true);
  }finally{
    stage();
  }
}
q('#refresh').onclick=()=>{cfg.read();status(true);prefs.refresh()};
q('#import').onclick=async()=>{
  if(working)return;
  busy('Подготовка фона…');
  try{
    const media=await rpc('import');
    if(media){
      if(media.id===legacyBanner)localStorage.setItem('cs2.userBanner',media.id);
      library=[media,...library.filter(m=>m.id!==media.id)];
      drawLibrary();busy();tab(false);modify({id:media.id});paintState(false);
      notify('Фон добавлен в личную библиотеку.');
    }
  }catch(e){notify(e.message,true)}finally{busy()}
};
q('#build').onclick=async()=>{
  if(statusError&&!working){status(true);return}
  if(working||!available||!health)return;
  const token=sceneToken(),input=scene();
  try{
    busy('Проверяю CS2…');await status();
    if(!health||health.running){notify(health?.reason||'Не удалось проверить файлы CS2.',true);return}
    const offline=!health.compatible&&!health.legacy&&!health.ours&&!available.ready;
    if(health.reason&&!offline){navigate('check');return}
    if(health.ours&&health.tag===available.tag)return;
    const changing=health.ours;
    busy(available.ready?'Установка фона…':'Сборка сцены…');
    const result=await rpc(offline?'build':'install',input,p=>{
      q('#progress').hidden=false;
      q('#stageTitle').textContent=p.title+' · '+p.percent+'%';
      q('#stageText').textContent=p.frame+' / 200 кадров';
      q('#progress').value=p.percent;
    });
    if(!result)return;
    profiles.clear();
    if(offline){
      profiles.set(token,result);available=result;
      notify('Сцена собрана в Studio. Файлы игры остались прежними.');
    }else{
      health=result;displayStatus(health);probe();
      notify((changing?'Фон заменён. ':'Фон установлен. ')+'В меню CS2 выбери «Ancient · день».');
    }
  }catch(e){notify(e.message,true);profiles.clear();probe();await status()}finally{busy()}
};
q('#removeBackground').onclick=q('#restore').onclick=async()=>{
  if(working||!health?.restore||health.running)return;
  try{
    busy('Проверяю оригинал…');
    const result=await rpc('restore');
    if(result){
      health=result;displayStatus(health);
      notify(result.original?'Оригинальный фон Ancient восстановлен.':'Старая примерка завершена.');
    }
  }catch(e){notify(e.message,true);await status()}finally{busy()}
};

function navigate(name,panel){
  if(name==='check'){app.settings('cs2',panel||'health');return}
  if(name==='settings'){app.settings(panel||'general');return}
  if(!Object.hasOwn(groupNames,name))return;
  selects.close();cfg.stop();
  const changed=section!==name;
  section=name;
  const lobby=name==='lobby';
  q('#pageTitle').textContent=groupNames[name];
  q('#lobbyPage').hidden=!lobby;q('#lobbyActions').hidden=name!=='lobby';
  if(lobby&&!working)status();stage();
  q('#configPage').hidden=q('#configActions').hidden=lobby;
  shell.mark(name);q('main').scrollTo(0,0);
  syncPlayback();
  if(!lobby)cfg.render(name);
  if(changed)animateIn(lobby?q('#lobbyPage'):q('#configPage'));
}
function animateIn(el){
  if(document.body.classList.contains('low-motion')||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  el.animate([{opacity:.78,transform:'translateY(3px)'},{opacity:1,transform:'none'}],{duration:145,easing:'ease-out'});
}
q('#safety').onclick=()=>navigate('settings','guide');
const screen=q('#screen');
let quiet;
function move(){
  screen.classList.remove('quiet');clearTimeout(quiet);
  if(document.fullscreenElement)quiet=setTimeout(()=>screen.classList.add('quiet'),2200);
}
screen.addEventListener('pointermove',move);
q('#full').onclick=()=>screen.requestFullscreen().catch(()=>notify('Полноэкранный режим недоступен.',true));
q('#fsClose').onclick=()=>document.exitFullscreen();
q('#fsChrome').onclick=()=>{
  const hidden=screen.classList.toggle('plain');
  q('#fsChrome span').textContent=hidden?'Показать меню':'Скрыть меню';
};
document.addEventListener('fullscreenchange',()=>{
  screen.classList.remove('plain');q('#fsChrome span').textContent='Скрыть меню';move();
});

function closeMenus(){selects.close();prefSelects.close()}
const app=shell.connect({
  prefs,closeMenus,showCS:navigate,
  check(panel){status();prefs.tab(panel)},
  leave(){closeMenus();cfg.stop();resetCompare();movie.pause();clearInterval(slowTick);slowTick=0},
  enter(page){
    if(page==='lobby'){
      if(!working)status();
      syncPlayback();
    }else if(q('#plateMap'))cfg.render(page);
  },
  searchTarget(key,value){
    if(key==='player'){cfg.selectPlayer(value);return}
    if(key==='#colorsTab'||key==='#frameTab'){q(key).click();q(key).focus();return}
    const field=key==='radar'?q('#cl_radar_square_with_scoreboard').disabled?q('#cl_radar_square_always'):q('#cl_radar_square_with_scoreboard'):q(key);
    field?.scrollIntoView({block:'center'});field?.focus({preventScroll:true});
  }
});
window.addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]')){
    if(e.ctrlKey&&e.code==='KeyK')e.preventDefault();
    return;
  }
  if(host.hidden){
    if(!options.host.hidden&&document.body.dataset.page==='settings'&&prefSelects.key(e))e.stopImmediatePropagation();
    return;
  }
  if(e.ctrlKey&&e.code==='KeyK'&&!q('dialog[open]')){
    closeMenus();e.preventDefault();e.stopImmediatePropagation();document.getElementById('findTool').click();return;
  }
  e.stopImmediatePropagation();
  if(selects.key(e))return;
  if(e.code==='Escape'&&section==='hud'&&q('#showBoard')?.getAttribute('aria-pressed')==='true'){
    e.preventDefault();q('#showBoard').click();return;
  }
  if(q('.playerLibrary[open]')){
    if(e.code==='Enter'&&e.composedPath().includes(q('#findPlayer'))&&all('#listResults [data-player]').length===1){
      e.preventDefault();q('#listResults [data-player]').click();
    }
    return;
  }
  if(e.ctrlKey&&section==='lobby'&&['KeyZ','KeyY'].includes(e.code)){
    e.preventDefault();if(e.code==='KeyZ'&&!e.shiftKey)step(undo,redo);else step(redo,undo);
  }
  if(e.ctrlKey||e.altKey||!lobbyVisible()||/INPUT|BUTTON|SELECT/.test(root.activeElement?.tagName))return;
  if(e.code==='Space'){e.preventDefault();playPause()}
  if(e.code==='KeyF')document.fullscreenElement?document.exitFullscreen():q('#full').click();
},true);
window.addEventListener('blur',()=>{background=true;syncPlayback()});
window.addEventListener('focus',()=>{background=false;syncPlayback();if(!host.hidden&&!working&&health)status()});
document.addEventListener('visibilitychange',()=>{background=document.hidden;syncPlayback()});
navigate('lobby');
async function start(){
  const loaded=cfg.read();
  status();
  try{
    library=visibleMedia((await rpc('list')).media,localStorage.getItem('cs2.userBanner'));
    if(!library.some(m=>m.id===state.id))state.id='paris';
    drawLibrary();paintState(true);
    await loaded;
    window.cs2TestReady=true;
  }catch(e){window.testStartupError=e.stack||e.message;notify(e.message,true);q('#stageTitle').textContent='Модуль недоступен'}
}
start();

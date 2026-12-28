import {heroCatalog} from './abilities-pack.js';
import {modsLink} from './mod-links.js';

const styles=['Оригинал','Фернандо','Верити'];
const heroes=[...heroCatalog].sort((a,b)=>a.id-b.id);
const slots=new Map(heroes.map((h,i)=>[h.key,i]));
const blank='0'.repeat(heroes.length);
const draftKey='playsin.heroMixer.v1';
// Numeric IDs have gaps. Only the sorted, playable heroes are sent to the desktop.
export function setHero(selection,key,style){
  const at=slots.get(key);
  if(at===undefined || !['0','1','2'].includes(style))throw Error('Неизвестный герой или стиль.');
  return selection.slice(0,at)+style+selection.slice(at+1);
}
export function summary(s){
  const counts=[0,0,0];
  for(const c of s)counts[c]++;
  return counts;
}
export function fromGame(selection){
  const pick=isValid(selection)?selection:blank;
  const counts=summary(pick);
  return {base:String(counts.indexOf(Math.max(...counts))),pick};
}
const isValid=s=>typeof s==='string' && s.length===heroes.length && !/[^012]/.test(s);
// Keep explicit overrides even if their style temporarily matches the new base.
// The game consumes only the final selection. The editor keeps these hero keys.
function exception(set,i){
  return set.pick[i]!==set.base||!!set.fixed?.includes(heroes[i].key);
}
function withFixed(base,pick,fixed){
  return fixed.length?{base,pick,fixed}:{base,pick};
}
export function changeStyle(set,base,keep=true){
  if(!['0','1','2'].includes(base))throw Error('Неизвестный общий стиль.');
  if(!keep)return {base,pick:base.repeat(heroes.length)};
  const fixed=[];
  const pick=heroes.map(({key},i)=>{
    if(!exception(set,i))return base;
    if(set.pick[i]===base)fixed.push(key);
    return set.pick[i];
  }).join('');
  return withFixed(base,pick,fixed);
}
function editHero(set,key,style){
  const fixed=(set.fixed||[]).filter(k=>k!==key);
  return withFixed(set.base,setHero(set.pick,key,style),fixed);
}
const same=(a,b)=>a.base===b.base&&a.pick===b.pick&&String(a.fixed||'')===String(b.fixed||'');
// Recipes reference stable hero keys. No models or filesystem paths are shared.
const codes=['original','fernando','verity'];
export function recipe(set){
  const overrides={};
  heroes.forEach((hero,i)=>{if(exception(set,i))overrides[hero.key]=codes[set.pick[i]]});
  return {format:'playsin-heroes-1',base:codes[set.base],overrides};
}
export function readRecipe(file){
  if(file?.format!=='playsin-heroes-1'||!codes.includes(file.base)||!file.overrides||
     typeof file.overrides!=='object'||Array.isArray(file.overrides))throw Error('Выберите набор моделей Playsin Studio.');
  const base=String(codes.indexOf(file.base));
  let pick=base.repeat(heroes.length);
  for(const [name,style] of Object.entries(file.overrides))pick=setHero(pick,name,String(codes.indexOf(style)));
  const fixed=heroes.filter(({key})=>file.overrides[key]===file.base).map(({key})=>key);
  return withFixed(base,pick,fixed);
}
const normal=s=>s.toLowerCase().replaceAll('ё','е').replace(/[^a-zа-я0-9]/gu,'');
const aliases={
  wisp:'висп ио йо',chaos_knight:'цк чаос хаос кнайт',ogre_magi:'огр огрмаг огрмаги огра',
  jakiro:'джакиро якиро дракон',tidehunter:'тайд тайт тайдхантер тайтхантер',broodmother:'бруда паук',
  techies:'течис минёр',antimage:'ам антимаг',centaur:'кентавр',axe:'акс',hoodwink:'белка худвинк',
  oracle:'оракл',bane:'бейн',ancient_apparition:'аппарат',batrider:'батрайдер',beastmaster:'бистмастер',
  bounty_hunter:'баунти бх',brewmaster:'брюмастер панда',bristleback:'бристл бб',chen:'чен'
};
export const matches=(hero,q)=>[hero.title,hero.key,...hero.aliases,aliases[hero.key]||'']
  .some(alias=>normal(alias).includes(normal(q)));

export function bindHeroMixer(){
  const $=id=>document.getElementById(id);
  const bridge=window.chrome?.webview,baseButtons=[...$('mixBase').querySelectorAll('button')];
  const roster=$('mixRoster'),search=$('mixSearch'),filter=$('mixFilter');
  const keep=$('mixKeep'),clear=$('mixClear');
  let active=blank,game=null,busy=false,running=false,available=!!bridge,ready=false;
  let current=fromGame(blank),history=[],notification='',failure='',lastHash;
  const rows=[];
  const nav=document.querySelector('[data-page="mixer"]');
  const manage=modsLink($('mixHint'),'pak03');
  function persist(){
    try{
      if(same(current,fromGame(active)))localStorage.removeItem(draftKey);
      else localStorage.setItem(draftKey,JSON.stringify({...current,hash:game?.hash||null}));
    }catch{notification='Черновик доступен до закрытия окна.'}
  }
  function loadDraft(){
    try{
      const cached=JSON.parse(localStorage.getItem(draftKey));
      if(cached && (cached.hash===null || cached.hash===game?.hash)
        && isValid(cached.pick) && ['0','1','2'].includes(cached.base)){
        const fixed=Array.isArray(cached.fixed)?heroes.filter(({key},i)=>cached.pick[i]===cached.base&&cached.fixed.includes(key)).map(h=>h.key):[];
        return withFixed(cached.base,cached.pick,fixed);
      }
    }catch{}
    return fromGame(active);
  }
  function show(){
    let total=0;
    const choice=filter.value;
    for(const {hero,index,row,buttons} of rows){
      const style=current.pick[index],special=exception(current,index);
      const hidden=(choice==='exceptions'?!special:choice!=='all' && choice!==style) || !matches(hero,search.value);
      row.hidden=hidden;
      row.classList.toggle('is-exception',special);
      buttons.forEach((b,i)=>{
        const pressed=String(style===String(i));
        if(b.getAttribute('aria-pressed')!==pressed)b.setAttribute('aria-pressed',pressed);
        b.title=special&&String(i)===current.base?'Вернуть общий стиль и убрать исключение':styles[i];
      });
      if(!hidden)total++;
    }
    $('mixCount').textContent=total+' из '+heroes.length;
    $('mixEmpty').hidden=total>0;
    $('mixEmpty').textContent=choice==='exceptions'&&!search.value?'Все герои используют общий стиль.':'Совпадений нет. Измените поиск или фильтр.';
  }
  function paint(){
    const counts=summary(current.pick);
    const changed=current.pick!==active;
    const update=!changed&&game?.updateAvailable;
    const exceptions=heroes.length-counts[current.base]+(current.fixed?.length||0);
    $('mixExceptions').hidden=!exceptions;
    if(!exceptions)keep.checked=true;
    clear.disabled=keep.disabled=busy||!exceptions;
    const disabled=!!game?.disabled,blocked=disabled||!!game?.occupied;
    manage.hidden=!disabled;
    baseButtons.forEach((b,i)=>{
      const selected=i===Number(current.base);
      b.setAttribute('aria-pressed',String(selected));
      b.title=selected?'Выбранный общий стиль':exceptions&&keep.checked?'Сменить общий стиль и сохранить исключения':'Назначить всем героям';
      b.querySelector('small').textContent=exceptions&&keep.checked?'Кроме исключений':i?'Для всех героев':'Без замены моделей';
    });
    $('mixTotals').textContent='Фернандо '+counts[1]+'   ·   Верити '+counts[2]+'   ·   Оригинал '+counts[0]+'   ·   Исключений '+exceptions;
    $('mixUndo').disabled=!history.length;
    $('mixReset').disabled=same(current,fromGame(active))||blocked;
    $('mixRestore').hidden=!game?.rollback || blocked;
    $('mixRestore').disabled=busy || running || blocked;
    $('mixApply').disabled=busy || !available || running || blocked || (!!game&&!changed&&!update);
    $('mixApply').textContent=!game&&available?'Указать папку Dota':current.pick===blank?'Убрать моды героев':update?'Обновить модели':'Применить в Dota';
    $('mixRefresh').disabled=busy || !bridge;
    const note=disabled?'Пакет моделей pak03 отключён.':
      !available?'Для установки нужна полная версия Playsin Studio с моделями.':
      game?.occupied?'Слот pak03 занят другим модом. Его файл останется на месте.':
      running?'Закройте Dota 2 и обновите статус.':
      !game?'Укажите папку dota 2 beta, чтобы проверить установленные модели.':
      update?'Доступны обновлённые модели. Выбор героев сохранится.':
      changed?'Есть неприменённые изменения':'Установлено в Dota · '+(new Set(active).size===1?styles[Number(active[0])]:'Свой набор');
    $('mixStatus').textContent=busy?notification:failure||notification||note;
    $('mixStatus').classList.toggle('mix-warning',!!failure || blocked);
    $('mixHint').textContent=disabled?'Включите pak03, чтобы применить модели или вернуть прежний набор.':
      (running||game?.occupied||!available)?'Проверка слота доступна по кнопке «Обновить статус».':
      exceptions&&!keep.checked?'При смене стиля все герои получат одну модель. Доступна отмена.':
      exceptions?'Чтобы убрать исключение, нажмите на общий стиль в строке героя.':'Пакет моделей pak03 устанавливается отдельно от лобби и иконок.';
    for(const b of $('heroMixer').querySelectorAll('[data-style], #mixSave, #mixLoad'))if(b.disabled!==busy)b.disabled=busy;
    if(busy)$('mixUndo').disabled=$('mixReset').disabled=true;
    show();
  }
  function change(next,save=true){
    if(busy||same(current,next))return;
    if(save){history.push(current);if(history.length>60)history.shift()}
    current=next;notification=failure='';persist();paint();
  }
  function send(command,text){
    if(busy||!bridge)return;
    busy=true;notification=text;failure='';paint();
    try{bridge.postMessage('heroMixer:'+command)}
    catch{busy=false;notification='';failure='Не удалось связаться с приложением. Обновите статус.';paint()}
  }
  function init(){
    if(ready)return;
    for(const hero of [...heroes].sort((a,b)=>a.title.localeCompare(b.title,'en'))){
      const row=document.createElement('div'),image=document.createElement('img'),label=document.createElement('strong');
      row.className='mix-row';row.dataset.hero=hero.key;
      image.src=hero.icon;image.alt='';image.loading='lazy';label.textContent=hero.title;label.title=hero.title;
      row.append(image,label);
      const group=document.createElement('div');group.setAttribute('role','group');group.setAttribute('aria-label',hero.title);
      const buttons=styles.map((name,i)=>{
        const b=document.createElement('button');b.type='button';b.dataset.style=String(i);
        b.textContent=name;b.setAttribute('aria-label',hero.title+' · '+name);
        b.onclick=()=>change(editHero(current,hero.key,String(i)));
        group.append(b);return b;
      });
      row.append(group);roster.append(row);rows.push({hero,index:slots.get(hero.key),row,buttons});
    }
    ready=true;current=loadDraft();paint();
  }
  baseButtons.forEach((b,i)=>b.onclick=()=>{
    if(String(i)!==current.base)change(changeStyle(current,String(i),keep.checked));
  });
  keep.onchange=paint;
  clear.onclick=()=>change(changeStyle(current,current.base,false));
  $('mixSave').onclick=()=>{
    const blob=new Blob([JSON.stringify(recipe(current),null,2)],{type:'application/json'});
    const a=document.createElement('a');
    a.download='Playsin-Heroes-'+codes[current.base]+'.json';a.href=URL.createObjectURL(blob);
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
  $('mixLoad').onclick=()=>$('mixFile').click();
  $('mixFile').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file || busy)return;
    try{
      if(file.size>32768)throw Error('Размер файла набора превышает 32 КиБ.');
      const next=readRecipe(JSON.parse(await file.text()));
      if(busy)return;
      search.value='';filter.value='all';change(next);
      notification=game&&!game.disabled&&next.pick===active&&!game.updateAvailable?'Этот набор уже установлен.':'Набор открыт в редакторе. Установка в игру выполняется отдельно.';
      failure='';
    }catch(error){failure=error instanceof SyntaxError?'В файле нет корректного набора моделей.':error.message}
    paint();
  };
  search.oninput=filter.onchange=show;
  $('mixUndo').onclick=()=>{if(history.length)change(history.pop(),false)};
  $('mixReset').onclick=()=>change(fromGame(active));
  $('mixRestore').onclick=()=>{
    if(!game?.rollback||game.disabled||game.occupied||running)return;
    send('undo:'+game.hash+':','Проверяю резервную копию…');
  };
  $('mixApply').onclick=()=>{
    if($('mixApply').disabled||game?.disabled||game?.occupied||running)return;
    if(game)send('apply:'+game.hash+':'+current.pick,'Проверяю моды и собираю модели…');
    else send('locate','Выберите папку игры…');
  };
  $('mixRefresh').onclick=()=>send('status','Проверяю установленный набор…');
  bridge?.addEventListener('message',({data:reply})=>{
    if(reply?.type!=='heroMixer')return;
    busy=false;available=reply.available;running=reply.running;
    failure=reply.error||'';notification=reply.message||'';
    const oldGame=game;
    game=reply.state;
    if(!failure || game){
      active=game?.selection||blank;
      if(reply.success || lastHash===undefined || lastHash!==game?.hash){
        history=[];
        if(reply.success){if(current.pick!==active)current=fromGame(active)}
        else if(lastHash===undefined || oldGame)current=loadDraft();
        lastHash=game?.hash??null;
        persist();
      }
    }
    paint();
  });
  nav.addEventListener('click',()=>{init();send('status','Проверяю установленный набор…')});
}

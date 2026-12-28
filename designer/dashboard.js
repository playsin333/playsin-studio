import { readReplay } from './replay-info.js';
import {menuSlot,menuBlock,modsLink} from './mod-links.js';
import {bindMatchFeed,isAutomatic,visibleMatches} from './match-feed.js';
const $=id=>document.getElementById(id);
function element(tag,text,cls){
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  if(cls)node.className=cls;
  return node;
}
const dateLabel=time=>new Date(time*1000).toLocaleString('ru-RU',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
const delta=m=>m.ranked&&Number.isSafeInteger(m.mmrBefore)&&Number.isSafeInteger(m.mmrAfter)?m.mmrAfter-m.mmrBefore:null;
const signed=n=>n>0?'+'+n:String(n);
const resultLabel={win:'Победа',loss:'Поражение'};
export function dayKey(date){
  return [String(date.getFullYear()).padStart(4,'0'),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
export function shiftDay(date,days){return new Date(date.getFullYear(),date.getMonth(),date.getDate()+days)}
export function weekStart(date){return shiftDay(date,-((date.getDay()+6)%7))}
export function summariseWeek(rows,start){
  const end=shiftDay(start,7),week={rows:[],counts:Array(7).fill(0),total:0,wins:0,losses:0,knownResults:0,knownRatings:0,rating:0};
  for(const row of rows){
    const instant=new Date(row.time*1000);
    if(instant<start||instant>=end)continue;
    week.rows.push(row);week.total++;week.counts[(instant.getDay()+6)%7]++;
    if(row.result==='win'||row.result==='loss'){week.knownResults++;if(row.result==='win')week.wins++;else week.losses++}
    const change=delta(row);
    if(change!==null){week.rating+=change;week.knownRatings++}
  }
  return week;
}
function recordingLabel(seconds){return Math.floor(seconds/60)+' мин '+seconds%60+' с'}
export function normaliseMatch(m){
  if(!m||!Number.isSafeInteger(m.time)||m.time<=0||m.time>253402300799||typeof m.ranked!=='boolean'||typeof m.hero!=='string'||!m.hero.trim()||m.hero.length>70||typeof m.score!=='string'||m.score.length>40||!Array.isArray(m.items)||m.items.length>20||m.items.some(i=>typeof i!=='string'||i.length>100))throw Error('Запись матча не соответствует формату из README.');
  const row={time:m.time,hero:m.hero.trim(),items:m.items.map(i=>i.trim()).filter(Boolean),score:m.score.trim(),ranked:m.ranked};
  if(m.result==='win'||m.result==='loss')row.result=m.result;
  for(const k of ['mmrBefore','mmrAfter']){
    if(m[k]==null)continue;
    if(!Number.isSafeInteger(m[k])||m[k]<0||m[k]>99999)throw Error('Недопустимое значение MMR.');
    row[k]=m[k];
  }
  if(typeof m.matchId==='string'&&/^[1-9][0-9]{0,19}$/.test(m.matchId))row.matchId=m.matchId;
  if(Number.isSafeInteger(m.recordingSeconds)&&m.recordingSeconds>=0&&m.recordingSeconds<604800)row.recordingSeconds=m.recordingSeconds;
  return row;
}
const identity=m=>m.matchId?'id:'+m.matchId:JSON.stringify([m.time,m.hero.toLocaleLowerCase('ru-RU'),m.ranked]);
export function bindDashboard(settings,persist,status,heroes=[]){
  const heroNames=new Map(),heroSearch=new Map();
  for(const hero of heroes){
    const labels=[hero.title,hero.key,...hero.aliases].join(' ').toLocaleLowerCase('ru-RU');
    heroNames.set(hero.key,hero.title);
    for(const label of [hero.key,hero.title])heroSearch.set(label.toLocaleLowerCase('ru-RU'),labels);
  }
  const modes=Array.from($('tone').options,option=>option.value);
  function paint(){
    const mode=modes.includes(settings.tone)?settings.tone:'graphite';
    document.body.dataset.tone=mode;
    $('tone').value=mode;
    document.body.classList.toggle('low-motion',!!settings.lessMotion);
    $('lessMotion').checked=!!settings.lessMotion;
  }
  paint();
  $('tone').onchange=()=>{settings.tone=$('tone').value;paint();persist()};
  $('lessMotion').onchange=()=>{settings.lessMotion=$('lessMotion').checked;paint();persist()};
  const states={installed:'Сборка студии установлена',disabled:'Пакет pak02 отключён',occupied:'Слот занят другим или изменённым пакетом',available:'Слот pak02 свободен',unknown:'Dota 2 не найдена. Редактор и экспорт ZIP доступны.',running:'Dota 2 открыта. Для изменений закройте игру'};
  const install=document.querySelector('[data-native=install]'),manage=modsLink(install);
  window.chrome?.webview?.addEventListener('message',e=>{
    if(e.data?.type!=='installStatus')return;
    const state=e.data.state;
    const installed=menuSlot(e.data);
    const label=e.data.packageName&&installed==='installed'?'Установлено: '+e.data.packageName:states[installed]||states.unknown;
    $('slotState').textContent=label+(state==='running'?' · Игра открыта':'');
    $('installPath').textContent=e.data.game||'Папку можно выбрать при применении оформления';
    $('homeInstallState').textContent=$('slotState').textContent;
    $('slotState').dataset.state=state;
    $('slotState').dataset.slot=installed;
    const reason=menuBlock(state,installed);
    install.disabled=!!reason;
    install.title=reason;
    manage.hidden=installed!=='disabled';
  });
  const checkSlot=()=>window.chrome?.webview?.postMessage('statusInstall');
  document.querySelector('[data-page=settings]').addEventListener('click',checkSlot);
  document.querySelector('[data-page=home]').addEventListener('click',checkSlot);
  window.addEventListener('focus',()=>{if(['home','settings'].includes(document.body.dataset.page))checkSlot()});
  checkSlot();
  let rows=Array.isArray(settings.matches)?settings.matches:[];
  let editing=null;
  function note(text){$('journalStatus').textContent=text}
  const widgetSubtitle=document.querySelector('[data-content=widgets] .section-intro p');
  const originalSubtitle=widgetSubtitle?.textContent;
  function tab(journal){
    if(widgetSubtitle)widgetSubtitle.textContent=journal?'Матчи, результаты и записи повторов на этом компьютере.':originalSubtitle;
    $('gameWidgets').hidden=journal;$('matchJournal').hidden=!journal;
    $('openGameWidgets').setAttribute('aria-pressed',!journal);$('openMatchJournal').setAttribute('aria-pressed',journal);
  }
  $('openMatchJournal').onclick=()=>tab(true);
  $('openGameWidgets').onclick=()=>tab(false);
  let focusedRow=null, replay=null, draftReplay=null, dayFilter='', weekFilter=false, limit=25;
  let start=weekStart(new Date());
  const localDate=(date,options)=>date.toLocaleDateString('ru-RU',options);
  const longDay=d=>localDate(d,{weekday:'long',day:'numeric',month:'long'});
  const kind=row=>row.ranked?'Рейтинговый':'Обычный';
  function metric(label,value) {
    const card=element('div',null,'metric');card.append(element('small',label),element('strong',value));return card;
  }
  function detail(row) {
    focusedRow=row;
    const fields=$('detailFields');
    fields.replaceChildren();
    function field(label,value) { fields.append(element('dt',label),element('dd',value)); }
    $('detailHero').textContent=row.hero;
    $('editMatchDetail').hidden=isAutomatic(row);
    if(isAutomatic(row))field('Источник','Последний матч из Dota');
    field('Дата и время',dateLabel(row.time));field('Режим',kind(row));
    field('Исход',resultLabel[row.result]||'Не указан');
    field('Убийства / смерти / помощи',row.score||'Не указаны');
    field('Предметы',row.items.length?row.items.join(' · '):'Не указаны');
    if(row.mmrBefore!=null)field('MMR до матча',row.mmrBefore);
    if(row.mmrAfter!=null)field('MMR после матча',row.mmrAfter);
    if(delta(row)!==null)field('Изменение MMR',signed(delta(row)));
    if(row.matchId)field('ID матча',row.matchId);
    if(row.recordingSeconds!=null)field('Длительность записи',recordingLabel(row.recordingSeconds));
    $('journalDetail').showModal();
  }
  $('closeMatchDetail').onclick=()=>$('journalDetail').close();
  $('editMatchDetail').onclick=()=>{$('journalDetail').close();openEditor(focusedRow)};
  function calendar(week) {
    const end=shiftDay(start,6),today=dayKey(new Date()),grid=$('weekGrid');
    $('weekRange').textContent=localDate(start,{day:'numeric',month:'short',year:start.getFullYear()!==end.getFullYear()?'numeric':undefined})+' — '+localDate(end,{day:'numeric',month:'short',year:'numeric'});
    // Imported records can also be dated in the future.
    const latest=visibleMatches(rows).reduce((time,row)=>Math.max(time,row.time),Date.now()/1000);
    $('weekNext').disabled=start>=weekStart(new Date(latest*1000));
    grid.replaceChildren();
    for(let i=0;i<7;i++){
      const date=shiftDay(start,i),key=dayKey(date),count=week.counts[i];
      const button=element('button',null,'journal-day');
      button.type='button';button.dataset.day=key;button.dataset.played=String(count>0);
      button.setAttribute('aria-pressed',String(dayFilter===key));
      if(key===today)button.setAttribute('aria-current','date');
      button.setAttribute('aria-label',longDay(date)+', матчей: '+count);
      button.append(element('small',localDate(date,{weekday:'short'})),element('strong',String(date.getDate())),element('span',count?String(count):'—'));
      button.onclick=()=>{dayFilter=dayFilter===key?'':key;weekFilter=false;limit=25;draw();$('weekGrid').querySelector('[data-day="'+key+'"]')?.focus()};
      grid.append(button);
    }
    $('matchStats').replaceChildren(metric('Матчей за неделю',week.total),metric('Побед / поражений',week.knownResults?week.wins+' / '+week.losses:'—'),metric('Известные Δ MMR',week.knownRatings?signed(week.rating):'—'));
  }
  function draw(){
    const filter=$('matchFilter').value,needle=$('journalHero').value.trim().toLocaleLowerCase('ru-RU');
    const all=visibleMatches(rows);
    const selected=all.filter(m=>{
      const name=m.hero.toLocaleLowerCase('ru-RU');
      return (filter==='all'||m.ranked)&&(heroSearch.get(name)||name).includes(needle);
    }).sort((a,b)=>b.time-a.time);
    const week=summariseWeek(selected,start);
    calendar(week);
    const visible=dayFilter?selected.filter(row=>dayKey(new Date(row.time*1000))===dayFilter):weekFilter?week.rows:selected;
    const m=visible[0],recent=$('recentMatch'),list=$('matchList');
    recent.replaceChildren();list.replaceChildren();
    $('journalClearDay').hidden=!dayFilter&&!weekFilter;
    $('journalScope').textContent=(dayFilter?longDay(new Date(dayFilter+'T12:00:00')):weekFilter?$('weekRange').textContent:'Все даты')+' · Матчей: '+visible.length;
    if(m){
      const meta=element('div',null,'match-meta');meta.append(element('span','Последний матч в выборке'),element('time',dateLabel(m.time)));
      const button=element('button','Карточка матча');button.onclick=()=>detail(m);
      recent.append(meta,element('h3',m.hero),element('div',[kind(m),resultLabel[m.result],m.score,delta(m)!==null?signed(delta(m))+' MMR':null].filter(Boolean).join(' · '),'match-score'),button);
      const items=element('div',null,'item-line');
      for(const item of m.items)items.append(element('span',item));
      recent.insertBefore(items,button);
    }else{
      recent.append(element('h3',all.length?'Матчей в выборке нет':'Первый матч'),element('p',all.length?'Измените дату, имя героя или тип матчей.':'Запишите игру, откройте повтор .dem или импортируйте журнал JSON.'));
    }
    for(const row of visible.slice(0,limit)){
      const line=element('div',null,'log-row');
      const open=element('button',null,'journal-row-link');open.type='button';open.ariaLabel='Карточка матча '+row.hero+', '+dateLabel(row.time);open.onclick=()=>detail(row);
      open.append(element('b',row.hero),element('small',dateLabel(row.time)));
      line.append(open,element('span',row.score||'—'),element('span',resultLabel[row.result]||'—',row.result||''),element('span',delta(row)===null?'—':signed(delta(row))+' MMR'));
      if(isAutomatic(row))line.append(element('small','Из Dota','journal-source'));
      else {
        const edit=element('button','Изменить','edit-match');edit.type='button';edit.ariaLabel='Изменить запись: '+row.hero;edit.onclick=()=>openEditor(row);line.append(edit);
      }
      list.append(line);
    }
    if(visible.length>limit){const more=element('button','Ещё матчи');more.onclick=()=>{limit+=25;draw()};list.append(more)}
    $('exportMatches').disabled=!all.length;
  }
  function refreshHeroOptions(){
    const names=Array.from(new Set(visibleMatches(rows).map(row=>row.hero))).sort((a,b)=>a.localeCompare(b,'ru'));
    $('journalHeroes').replaceChildren(...names.slice(0,500).map(name=>{const option=element('option');option.value=name;return option}));
  }
  function moveWeek(jump){start=jump===0?weekStart(new Date()):shiftDay(start,7*jump);weekFilter=true;dayFilter='';limit=25;draw()}
  $('weekPrev').onclick=()=>moveWeek(-1);$('weekNext').onclick=()=>moveWeek(1);$('weekToday').onclick=()=>moveWeek(0);
  $('journalClearDay').onclick=()=>{dayFilter='';weekFilter=false;limit=25;draw()};
  $('journalHero').oninput=()=>{limit=25;draw()};
  $('matchFilter').onchange=()=>{limit=25;settings.matchFilter=$('matchFilter').value;persist();draw()};
  $('matchFilter').value=settings.matchFilter==='ranked'?'ranked':'all';
  async function commit(next){
    const previous=settings.matches;settings.matches=next;
    if(!await persist()){
      settings.matches=previous;throw Error('Не удалось сохранить журнал на этом компьютере.');
    }
    rows=next;refreshHeroOptions();draw();document.dispatchEvent(new Event('studio-widgets-change'));
  }
  async function merge(incoming,base=rows){
    const all=new Map(base.map(m=>[identity(m),m]));
    for(const m of incoming){const key=identity(m);all.set(key,{...all.get(key),...m})}
    await commit([...all.values()]);
  }
  const form=$('matchForm'),dialog=$('matchDialog');
  const removeButton=$('removeMatch');
  function openEditor(row){
    editing=row;draftReplay=null;form.reset();const f=form.elements,when=row?new Date(row.time*1000):new Date();
    f.when.value=new Date(when-when.getTimezoneOffset()*60000).toISOString().slice(0,16);
    if(row){
      f.hero.value=row.hero;f.result.value=row.result||'';f.ranked.value=row.ranked?'yes':'no';
      f.score.value=row.score;f.items.value=row.items.join(', ');
      f.before.value=row.mmrBefore??'';f.after.value=row.mmrAfter??'';
    }
    $('entryTitle').textContent=row?'Изменить запись':'Записать матч';
    removeButton.hidden=!row;dialog.showModal();f.hero.focus();
  }
  $('openMatchEntry').onclick=()=>openEditor(null);
  $('cancelMatch').onclick=()=>dialog.close();
  removeButton.onclick=async()=>{
    const removed=editing;if(!removed)return;
    try{await commit(rows.filter(m=>identity(m)!==identity(removed)))}catch(err){status(err.message);return}
    dialog.close();note('Запись удалена. ');
    const undo=element('button','Вернуть');undo.onclick=async()=>{await merge([removed]);note('Запись восстановлена')};
    $('journalStatus').append(undo);
  };
  form.onsubmit=async e=>{
    e.preventDefault();const f=form.elements;
    const m={hero:f.hero.value,time:Math.floor(new Date(f.when.value).getTime()/1000),result:f.result.value,ranked:f.ranked.value==='yes',score:f.score.value.trim(),items:f.items.value.split(',').map(x=>x.trim()).filter(Boolean)};
    const source=editing||draftReplay;
    if(source?.matchId)m.matchId=source.matchId;
    if(source?.recordingSeconds!=null)m.recordingSeconds=source.recordingSeconds;
    if(f.before.value!=='')m.mmrBefore=f.before.valueAsNumber;
    if(f.after.value!=='')m.mmrAfter=f.after.valueAsNumber;
    try{
      const valid=normaliseMatch(m);
      if(editing){
        // A datetime-local editor displays minutes. Keep the original seconds on a metadata edit.
        if(Math.floor(editing.time/60)===Math.floor(valid.time/60))valid.time=editing.time;
        if(identity(valid)!==identity(editing)&&rows.some(row=>identity(row)===identity(valid)))throw Error('Матч с таким героем и временем уже есть');
      }
      await merge([valid],editing?rows.filter(row=>identity(row)!==identity(editing)):rows);dialog.close();note('Матч сохранён');
    }catch(err){status(err.message)}
  };
  $('openReplayFile').onclick=()=>$('replayFile').click();
  $('closeReplay').onclick=()=>$('replayDialog').close();
  $('replayFile').onchange=async e=>{
    const file=e.target.files[0];if(!file)return;
    try{
      replay=await readReplay(file);
      const existing=replay.matchId&&visibleMatches(rows).find(row=>row.matchId===replay.matchId);
      if(existing){note('Этот повтор уже есть в журнале');detail(existing);return}
      $('replayMeta').textContent=[replay.matchId?'ID '+replay.matchId:'',replay.recordingSeconds!=null?'Длительность записи '+recordingLabel(replay.recordingSeconds):''].filter(Boolean).join(' · ');
      const select=$('replayHero'),placeholder=element('option','Выберите героя');placeholder.value='';
      select.replaceChildren(placeholder);
      for(const team of [2,3]){
        const group=element('optgroup');group.label=team===2?'Силы Света':'Силы Тьмы';
        replay.players.forEach((player,index)=>{if(player.team===team){const option=element('option',player.hero.replaceAll('_',' '));option.value=String(index);group.append(option)}});
        if(group.children.length)select.append(group);
      }
      $('useReplay').disabled=true;$('replayDialog').showModal();
    }catch(error){note(error.message||'Не удалось прочитать повтор')}
    finally{e.target.value=''}
  };
  $('replayHero').onchange=()=>{$('useReplay').disabled=$('replayHero').value===''};
  $('useReplay').onclick=()=>{
    const selection=$('replayHero').value;if(!replay||selection==='')return;
    const player=replay.players[Number(selection)];if(!player)return;
    $('replayDialog').close();openEditor(null);draftReplay=replay;
    const f=form.elements;const name=player.hero.replaceAll('_',' ');
    f.hero.value=heroNames.get(player.hero)||name.charAt(0).toUpperCase()+name.slice(1);
    f.result.value=replay.winner?(replay.winner===player.team?'win':'loss'):'';
    f.when.value='';f.ranked.value='';f.when.focus();$('entryTitle').textContent='Матч из повтора';
  };
  $('importMatches').onclick=()=>$('matches').click();
  $('matches').onchange=async e=>{
    try{
      const file=e.target.files[0];if(!file)return;
      if(file.size>8*1024*1024)throw Error('Максимальный размер журнала — 8 МБ');
      const imported=JSON.parse(await file.text());
      if(!Array.isArray(imported)||imported.length>25000)throw Error('Ожидается массив до 25 000 матчей');
      const before=rows.length;await merge(imported.map(normaliseMatch));note('Журнал сверён. Новых матчей: '+(rows.length-before));
    }catch(err){note(err instanceof SyntaxError?'Файл не содержит корректный JSON':err.message)}
    finally{e.target.value=''}
  };
  $('exportMatches').onclick=()=>{
    const blob=new Blob([JSON.stringify(visibleMatches(rows),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob);
    const link=element('a');link.href=url;link.download='Dota-Studio-matches.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
  };
  bindMatchFeed(settings,()=>{
    if($('journalDetail').open&&focusedRow&&!visibleMatches(rows).includes(focusedRow))$('journalDetail').close();
    refreshHeroOptions();draw();
  });
  refreshHeroOptions();draw();
}

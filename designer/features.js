import {bindTransparency,transparencySearch} from './transparent-lobby.js';
import {desaturation} from './backdrop-contrast.js';
import {bindPreviews,openPage,openGameWidget,viewGameImage} from './feature-preview.js';
import {candySessions,candyTotal,maxRolls,readCandyLog,watchCandy} from './candy.js';
import {normaliseEnglish} from './english.js';
import {bindDashboard} from './dashboard.js';
import {heroCatalog} from './abilities-pack.js';
import {bindGameWidgets,widgetEntries} from './widgets.js';
const catalog = [
  ['ownRank','Свои ПТС и ранг','Личный профиль · история','Сохраните постоянные значения здесь. В своей истории Dota нажмите на число или подпись MMR, чтобы поменять ПТС до выхода из игры.'],
  ['statSite','Сайт статистики','Профиль игрока и матч','Открывает профиль игрока или конкретный матч на Dotabuff, STRATZ или OpenDota. Данные и ранг показывает выбранный сайт. Своя медаль настраивается в «Свои ПТС и ранг».'],
  ['autoAccept','Автопринятие','Задержка подтверждения','Подтверждает готовность после заданной задержки, пока приглашение активно.'],
  ['accept','Принятие матча','Поиск и подтверждение','Компактное окно Dota Plus использует штатные действия игры. Повторный поиск появляется, когда он доступен.'],
  ['confirmationMeme','Фикс бесконечного подтверждения','Шуточный статус поиска','Масик, это мем. Пока Dota подтверждает игру, последнее слово за Габеном. Переключатель меняет только надпись.'],
  ['candy','Лавка конфет','Замены и история аркан','Счётчик прибавляет замену после изменения наград. После применения небольшой фоновый счётчик сохраняет крутки для вашего аккаунта Steam, даже когда Studio закрыта. При удалении сборки он отключается.'],
  ['english','Точечный английский','Язык отдельных подписей','Отметьте группы надписей для русского клиента.'],
  ['carnivalTranslation','Русский перевод Балагана безумия','Тёмный карнавал · перевод BattlePass','Studio дополнит русский текст вашей версии Dota подсказками и субтитрами из ZIP BattlePass для сборки 7026. Новые строки могут остаться на английском. Перед установкой закройте Dota. Выберите русский интерфейс и русскую озвучку.'],
  ['eventMapFix','Исправление карты события','Dark Carnival · второй акт','Восстанавливает разметку главного меню для карты Dark Carnival. Совместимо с вашим фоном. Для пакета только с исправлением отключите оформление лобби и остальные фишки.'],
  ['transparentLobby','Прозрачное лобби','Фон на вкладках, панель «Играть» и друзья',''],
  ['backgroundDim','Приглушить фон','Яркость фона лобби','Снижает яркость фона до 62%. Профиль, кнопки и виджеты сохраняют яркость.'],
  ['backgroundMono','Чёрно-белый фон','Цвет фона лобби','Обесцвечивает фон всех трёх сцен. Цветные иконки, карточки и собственные панели сохраняют цвет.'],
  ['portrait','Портрет героя','GIF, видео и изображения в HUD','Выберите медиа, настройте кадр и добавьте его на нижнюю панель игры.']
];
const lobbyEffects=new Set(['quietLobby','backgroundDim','backgroundMono','dashboardBackground']);
const icons = {
  ownRank:'M5 3h14v8a7 7 0 0 1-14 0z M9 9l2 2 4-4 M8 17l-1 5 5-3 5 3-1-5',statSite:'M4 18h16M6 15V9m5 6V5m5 10v-4',autoAccept:'M3 12l5 5L21 5',
  confirmationMeme:'M3 12c0-5 5-6 9 0s9 5 9 0-5-6-9 0-9 5-9 0z',
  labels:'M3 5h18 M12 5v15 M8 20h8',sounds:'M3 9h4l5-4v14l-5-4H3z M16 8c3 2 3 6 0 8 M19 5c5 4 5 10 0 14',
  widget:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  eventMapFix:'M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3z M9 2v17 M15 5v17',
  transparentLobby:'M2 4h20v16H2z M2 9h20 M8 4v5',
  compactRanked:'M12 2l8 3v6c0 4-5 9-8 11-3-2-8-7-8-11V5z',
  quietLobby:'M3 6h18v12H3z M4 20 20 4',
  backgroundDim:'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z M12 4v16',
  backgroundMono:'M12 3c4 5 7 8 7 12a7 7 0 0 1-14 0c0-4 3-7 7-12z M12 6v13',
  heroes:'M3 3l5 2 10 10-3 3L5 8z M12 18l6-6 M18 18l3 3 M4 19l5-5',
  items:'M4 5h16v14H4z M4 10h16 M11 5v14',
  hud:'M3 4h18v16H3z M6 15v2h12v-3',
  portrait:'M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5 M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M7 18q5-7 10 0',
  accept:'M4 10V5h5m6 0h5v5m0 4v5h-5m-6 0H4v-5m4-2 3 3 5-6',
  candy:'m8 7 3-2 6 3 1 5-4 5-6-2-2-5zm-1 2L2 7l1 6 4-1m10 2 5 2-1-6-3 1',
  english:'M2 6h12m-6-3v3m-4 4c2 5 5 7 9 9M12 6c-1 6-4 10-9 13m11 1 4-11 4 11m-7-3h6',
  clock:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v5l4 2',
  search:'M15.5 15.5 21 21M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14z',
  lobby:'M3 4h18v13H3zm4 17h10m-5-4v4'
};
function icon(key){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  const path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d',icons[key]);svg.append(path);return svg;
}
function element(tag,style,content){
  const node=document.createElement(tag);
  if(style)node.className=style;
  if(content!=null)node.textContent=content;
  return node;
}
export function bindFeatures(settings,persist,status,storage,lobbyScene){
  const $=id=>document.getElementById(id);
  const page=$('featureList').closest('article');
  page.querySelector('h1 + p')?.remove();
  page.querySelector('.detail > small')?.remove();
  $('search').before(icon('search'));
  const preview=$('preview');
  let active=null,portraitIncluded=false,itemCount=0,heroIconCount=0,abilityCount=0,animatedCount=0,soundCount=0;
  document.addEventListener('studio-sounds-change',e=>{soundCount=e.detail.count;render()});
  document.addEventListener('studio-abilities-change',e=>{heroIconCount=e.detail.heroIcons||0;abilityCount=e.detail.count;animatedCount=e.detail.animated||0;render()});
  document.addEventListener('studio-items-change',e=>{itemCount=e.detail.count;render()});
  const idle=element('div','feature-idle feature-workbench');
  const photograph=element('img');photograph.src='assets/ground-menu.webp';photograph.alt='';
  const shortcuts=element('div','feature-shortcuts');shortcuts.append(element('h2','','Оформление лобби'));
  for(const [title,section] of [['Открыть конструктор','lobby'],['Расставить виджеты','widgets']]){
    const link=element('button','',title);link.type='button';link.onclick=()=>openPage(section);shortcuts.append(link);
  }
  idle.append(photograph,shortcuts);page.querySelector('.detail').after(idle);
  document.querySelector('.sections [data-page=features]').addEventListener('click',()=>{active=null;render()});
  settings.includeLobby??=true;
  settings.englishGroups=normaliseEnglish(settings.englishGroups);
  document.addEventListener('studio-hud-change',render);
  document.addEventListener('studio-labels-change',render);
  settings.prior??=0;
  const composition=page.querySelector('.composition'),lobbyLabel=element('label','compose-lobby');
  const lobbyToggle=element('input');lobbyToggle.type='checkbox';lobbyToggle.id='composeLobby';lobbyToggle.checked=settings.includeLobby;
  lobbyLabel.append(lobbyToggle,'Включить оформление лобби');
  $('composition').before(lobbyLabel);
  const dependency=element('p');dependency.id='dependencyNote';composition.append(dependency);
  const transparency=bindTransparency(preview,settings,persist,lobbyScene,render);
  const translation=element('section','carnival-translation');
  const message=element('p');message.setAttribute('role','status');
  const install=element('button','','Установить перевод'),remove=element('button','','Удалить перевод');
  const check=element('button','','Проверить состояние'),source=element('a','','Перевод BattlePass');
  source.href='https://battlepass.ru/dota2/temnyy-karnaval/russkiy-perevod';source.target='_blank';source.rel='noopener';
  translation.append(message,install,remove,check,source);preview.after(translation);
  let translationState='unknown',busy=false,translationOpened=false;
  function showTranslation(error){
    const owned=['installed','stale','partial'].includes(translationState);
    const descriptions={unknown:'Папку Dota можно выбрать при установке.',absent:'Перевод можно установить отдельно от оформления.',installed:'Перевод установлен.',stale:'Игра или состав перевода изменились. Пересоберите перевод.',occupied:'Пакет pak90 или пакет события pak01 занят. Studio сохранит его без изменений.',partial:'Другой пакет мешает обновлению. Можно удалить только файлы перевода Studio.'};
    message.textContent=error||descriptions[translationState];
    install.textContent=owned?'Пересобрать перевод':'Установить перевод';
    install.disabled=busy||['occupied','partial'].includes(translationState);remove.hidden=!owned;remove.disabled=check.disabled=busy;
  }
  function translationAction(action){
    if(busy)return;
    const host=window.chrome?.webview;
    if(!host){showTranslation('Откройте редактор в Playsin Studio для Windows.');return}
    busy=true;showTranslation(action==='install'?'Проверяем ZIP BattlePass и собираем перевод для вашей Dota…':action==='remove'?'Удаляем перевод Studio…':'Проверяем файлы…');
    host.postMessage('carnival:'+action);
  }
  install.onclick=()=>translationAction('install');remove.onclick=()=>translationAction('remove');check.onclick=()=>translationAction('status');
  window.chrome?.webview?.addEventListener('message',({data})=>{
    if(data?.type!=='carnivalTranslation')return;
    busy=false;if(data.state)translationState=data.state;showTranslation(data.error);render();
  });
  const included=key=>key==='carnivalTranslation'?['installed','stale'].includes(translationState):key==='transparentLobby'?transparency.activeKeys().length>0:key==='portrait'?portraitIncluded:!!settings[key];
  lobbyToggle.onchange=async()=>{
    const before=settings.includeLobby;settings.includeLobby=lobbyToggle.checked;render();lobbyToggle.disabled=true;
    try{if(!await persist()){settings.includeLobby=before;lobbyToggle.checked=before;render()}}
    finally{lobbyToggle.disabled=false}
  };
  document.addEventListener('studio-portrait-change',e=>{portraitIncluded=e.detail.present&&e.detail.enabled;render()});
  settings.sessions??={};
  const historyPanel=element('details','candy-history');historyPanel.id='candyHistory';
  const historySummary=element('summary','','История замен');
  const historyBody=element('div','history-body');
  historyPanel.append(historySummary,historyBody);
  $('history').replaceWith(historyPanel);
  $('openCandyImage').onclick=()=>viewGameImage('candy-shop.webp','Карнавальная лавка конфет. Баланс и запас конфет скрыты.');
  function candyNote(message){$('candyNotice').textContent=message}

  let historyLimit=8;
  function openHistory(){
    historyPanel.open=true;historySummary.focus({preventScroll:true});historyPanel.scrollIntoView({block:'nearest'});
  }
  function renderHistory(){
    const sessions=candySessions(settings);
    historySummary.textContent=sessions.length?'История замен · '+sessions.length:'История замен';
    if(!sessions.length){historyBody.replaceChildren(element('p','','Пока нет сеансов. Импортируйте журнал игры ниже.'));return}
    const table=element('table','candy-log-table'),head=table.createTHead().insertRow();
    for(const title of ['Сеанс','Замен','Арканы'])head.append(element('th','',title));
    const body=table.createTBody();
    for(const entry of sessions.slice(0,historyLimit)){
      const row=body.insertRow();
      row.insertCell().textContent=new Date(entry.start).toLocaleString('ru-RU',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
      row.insertCell().textContent=entry.rolls.toLocaleString('ru-RU');const datesCell=row.insertCell();
      for(const date of entry.dates){
        const moment=new Date(date).toLocaleString('ru-RU',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
        datesCell.append(element('div','arcana-record',[moment,...(entry.names[date]||[])].join(' · ')));
      }
      if(!entry.dates.length)datesCell.textContent='—';
    }
    historyBody.replaceChildren(table);
    if(sessions.length>historyLimit){
      const more=element('button','','Ещё сеансы');more.onclick=()=>{historyLimit+=16;renderHistory()};historyBody.append(more);
    }
  }
  async function englishChange(key,enabled){
    const oldGroups=settings.englishGroups,oldMaster=settings.english;
    const next={...oldGroups,[key]:enabled};settings.englishGroups=next;
    if(enabled)settings.english=true;
    else if(!Object.values(next).some(Boolean))settings.english=false;
    render();
    if(!await persist()&&settings.englishGroups===next){
      settings.englishGroups=oldGroups;settings.english=oldMaster;render();
    }
  }
  const drawPreview=bindPreviews(preview,settings,{storage,persist,changeEnglish:englishChange,openHistory,refreshFeatures:render});
  document.addEventListener('studio-candy-change',()=>{if(active==='candy')drawPreview(active)});
  watchCandy(settings);
  const featureRows=new Map();
  for(const [key,title,sub] of catalog){
    const row=element('div','feature-row');row.dataset.feature=key;
    const button=element('button','feature-pick');button.type='button';
    const glyph=element('span','feature-icon');glyph.append(icon(key==='carnivalTranslation'?'english':key));
    const name=element('span','feature-label');
    name.append(element('b','',title),element('small','',sub));button.append(glyph,name);
    button.setAttribute('aria-controls','preview');
    button.onclick=()=>{active=key;render()};
    if(key==='transparentLobby'){
      const count=element('span','transparency-count');
      button.setAttribute('aria-controls','lobbyTransparency');
      button.append(count);row.append(button);$('featureList').append(row);
      featureRows.set(key,{row,button,count});continue;
    }
    if(key==='carnivalTranslation'){
      button.dataset.carnivalTranslation='';
      row.append(button);$('featureList').append(row);featureRows.set(key,{row,button});continue;
    }
    if(key==='portrait'){
      const jump=element('button','feature-arrow','›');jump.type='button';jump.ariaLabel='Открыть редактор портрета';jump.title=jump.ariaLabel;jump.onclick=()=>document.querySelector('[data-page=portrait]').click();
      row.append(button,jump);$('featureList').append(row);featureRows.set(key,{row,button,input:null});continue;
    }
    const input=element('input');input.type='checkbox';input.id=key+'Enabled';
    input.setAttribute('role','switch');input.ariaLabel='Включить в сборку: '+title;
    input.onchange=async()=>{
      const oldValue=settings[key],oldGroups=settings.englishGroups,checked=input.checked;
      if(key==='english'&&checked&&!Object.values(settings.englishGroups).some(Boolean))
        settings.englishGroups=normaliseEnglish();
      if(['ownRank','accept','autoAccept'].includes(key)&&checked)active=key;
      settings[key]=checked;render();
      if(row.hidden)($('featureList').querySelector('.feature-row:not([hidden]) :is(input,button)')||$('enabledOnly')).focus();
      if(!await persist()&&settings[key]===checked){
        settings[key]=oldValue;if(key==='english')settings.englishGroups=oldGroups;render();
      }
    };
    row.append(button,input);$('featureList').append(row);featureRows.set(key,{row,button,input});
  }
  document.addEventListener('studio-rank-options-change',()=>render());
  const empty=element('div','feature-empty');
  const reset=element('button','','Сбросить фильтры');
  reset.onclick=()=>{$('search').value='';$('enabledOnly').checked=false;render();$('search').focus()};
  empty.append(element('strong','','Фишки не найдены'),reset);$('featureList').append(empty);

  function render(){
    const navChanged=document.body.classList.contains('dashboardBackground')!==!!settings.dashboardBackground;
    document.body.style.setProperty("--studio-gray",desaturation(settings)/100);
    for(const key of lobbyEffects)document.body.classList.toggle(key,!!settings[key]);
    const query=$('search').value.trim().toLowerCase();
    const rows=catalog.filter(([key,title,sub])=>(title+' '+sub+(key==='transparentLobby'?' '+transparencySearch:'')).toLowerCase().includes(query)&&(!$('enabledOnly').checked||included(key)));
    if(!rows.some(r=>r[0]===active))active=null;
    for(const [key,{row,button,input,count}] of featureRows){
      if(count)count.textContent=transparency.activeKeys().length+' / 5';
      row.hidden=!rows.some(r=>r[0]===key);button.setAttribute('aria-pressed',key===active);if(input)input.checked=!!settings[key];
    }
    empty.hidden=rows.length>0;
    const detail=rows.find(r=>r[0]===active);
    page.querySelector('.detail').hidden=!detail;idle.hidden=!!detail||!rows.length;
    $('previewTitle').textContent=detail?.[1]||'';
    $('detailText').textContent=detail?.[3]||'';
    $('detailText').hidden=!detail?.[3];
    $('rankApply').hidden=active!=='ownRank';
    transparency.sync(active==='transparentLobby');preview.hidden=active==='transparentLobby'||active==='carnivalTranslation';
    translation.hidden=active!=='carnivalTranslation';
    if(!translation.hidden&&!translationOpened){translationOpened=true;translationAction('status')}
    if(translation.hidden)translationOpened=false;
    drawPreview(active);$('candyOptions').hidden=active!=='candy';if(active==='candy')renderHistory();
    const sceneName=$('scene')?.value||'normal';
    const extra=widgetEntries(settings,sceneName).map(entry=>[entry.key,entry.title]);
    const useLobby=settings.includeLobby!==false;
    const autoScene=useLobby&&(settings.sceneRulesLive===true||settings.sceneRulesAtBuild===true);
    const rowsInPack=[...(useLobby?[['lobby',settings.sceneRulesLive?'Лобби · автосмена в Dota':autoScene?'Лобби · правило при сборке':'Лобби']]:[]),...catalog.filter(([k])=>k!=='carnivalTranslation'&&included(k)&&(useLobby||(k==='transparentLobby'?settings.compactRanked:!lobbyEffects.has(k)))),...(abilityCount?[['heroes','Способности · '+abilityCount+(animatedCount?' · анимаций '+animatedCount:'')]]:[]),...(itemCount?[['items','Предметы · '+itemCount]]:[]),...(useLobby&&!autoScene?extra:[])];
    const labelCount=Object.values(settings.customLabels||{}).reduce((n,rows)=>n+Object.keys(rows).length,0);
    if(heroIconCount)rowsInPack.push(['heroes','Иконки героев · '+heroIconCount]);
    if(labelCount)rowsInPack.push(['labels','Надписи · '+labelCount]);
    if(soundCount)rowsInPack.push(['sounds','Звуки · '+soundCount]);
    const needsLobby=[...extra,...catalog.filter(([k])=>lobbyEffects.has(k)&&included(k))].map(([,title])=>title);
    if(transparency.activeKeys().some(key=>key!=='compactRanked'))needsLobby.push('Прозрачное лобби');
    dependency.hidden=useLobby||!needsLobby.length;
    dependency.textContent=dependency.hidden?'':'Требуется оформление лобби: '+needsLobby.join(', ')+'.';
    const chips=rowsInPack.map(([key,title])=>{
      const chip=element('button','composition-item');chip.type='button';chip.dataset.module=key;
      chip.append(icon(icons[key]?key:'widget'),document.createTextNode(title));
      chip.title='Открыть: '+title;
      chip.onclick=()=>{
        if(key==='lobby'&&autoScene){openPage('lobby');$('sceneRules').click();return}
        if(key==='lobby'||key==='portrait'||key==='items'||key==='heroes'||key==='labels'||key==='sounds'){openPage(key);return}
        if(extra.some(([widget])=>widget===key)){openGameWidget(key);return}
        $('search').value='';$('enabledOnly').checked=false;active=key;render();
        featureRows.get(key)?.button.focus({preventScroll:true});
        preview.scrollIntoView({block:'nearest'});
      };
      return chip;
    });
    $('composition').replaceChildren(...(chips.length?chips:[element('small','','Пока ничего не выбрано')]));
    if(navChanged)document.dispatchEvent(new Event('studio-dashboard-background-change'));
  }

  $('priorRolls').value=settings.prior;
  $('priorRolls').oninput=async e=>{
    const input=e.target,previous=settings.prior;
    input.setCustomValidity('');
    if(!input.value||!input.validity.valid)return;
    const value=input.valueAsNumber;
    if(candyTotal(value,settings.sessions)>maxRolls){input.setCustomValidity('Сумма с импортированными заменами слишком велика.');candyNote(input.validationMessage);return}
    settings.prior=value;render();candyNote('');
    if(!await persist()&&settings.prior===value){settings.prior=previous;input.value=previous;render();candyNote('Не удалось сохранить начальное число.')}
  };
  $('priorRolls').onblur=e=>{const input=e.target;if(!input.value||!input.validity.valid){input.setCustomValidity('');input.value=settings.prior}};
  $('candyLog').onchange=async e=>{
    const input=e.target,file=input.files[0];if(!file||$('candyLog').disabled)return;
    $('candyLog').disabled=true;candyNote('Читаем журнал…');
    try{
      const previous=settings.sessions;
      const {sessions,changed,found}=await readCandyLog(file,previous);
      if(!changed){candyNote(found?'Этот журнал уже учтён.':'В файле нет записей лавки AncientCandyV1.');return}
      if(candyTotal(settings.prior,sessions)>maxRolls)throw Error('Сумма начального значения и записей превышает допустимый предел.');
      settings.sessions=sessions;
      if(!await persist()){if(settings.sessions===sessions)settings.sessions=previous;throw Error('Не удалось сохранить историю лавки.')}
      historyLimit=8;render();candyNote('История обновлена. Новых замен: '+(candyTotal(0,sessions)-candyTotal(0,previous))+'.');
    }catch(err){candyNote(err.message)}finally{input.value='';$('candyLog').disabled=false}
  };
  $('search').oninput=$('enabledOnly').onchange=render;
  for(const b of document.querySelectorAll('[data-native]'))b.onclick=()=>window.chrome.webview.postMessage(b.dataset.native);
  const openWidgets=element('button','widget-jump','Настроить виджеты');
  openWidgets.onclick=()=>document.querySelector('[data-page=widgets]')?.click();page.querySelector('.composition').append(openWidgets);
  let sceneSignature='';
  document.addEventListener('studio-scene-change',()=>{
    const signature=JSON.stringify([$('scene').value,...transparency.activeKeys()]);
    if(signature!==sceneSignature){sceneSignature=signature;render()}
  });
  $('scene')?.addEventListener('change',render);
  bindGameWidgets(settings,persist,()=>{render();document.dispatchEvent(new Event('studio-widgets-change'))});
  bindDashboard(settings,persist,status,heroCatalog);render();
}

import {trackFeatureStates,featurePlan} from './feature-state.js';
import {transparencyOptions} from './transparent-lobby.js';

const $=id=>document.getElementById(id);
const make=(tag,text)=>{
  const el=document.createElement(tag);
  if(text)el.textContent=text;
  return el;
};
const groups=[
  ['Игра и профиль',['ownRank','statSite','accept','autoAccept','confirmationMeme','english','eventMapFix','portrait']],
  ['Главное меню',['includeLobby','quietLobby','backgroundDim','backgroundMono']],
  ['Прозрачное лобби',transparencyOptions.map(([key])=>key)]
];
const panelKeys=new Set(['profile','search','play']);
const scenes={normal:'Обычное лобби',win:'После победы',loss:'После поражения'};
export function bindModFeatures(features,catalog,reveal){
  const {settings,transparency}=features,rows=new Map();
  const titles=new Map([...features.catalog,...transparencyOptions,['includeLobby','Оформление лобби']].map(([key,title])=>[key,title]));
  const packs=$('modsPackages'),panel=$('modsFeatures'),apply=$('mfApply'),subtitle=$('modsSubtitle');
  const packageHint=subtitle.textContent;
  const saved=trackFeatureStates(features.storage,refresh);
  let saving=false;
  const sceneNote=make('p');
  for(const [name,keys] of groups){
    const group=make('section'),grid=make('div');
    group.append(make('h2',name));
    if(keys.includes('profile'))group.append(sceneNote);
    for(const key of keys){
      const row=make('div'),open=make('button'),label=make('span'),status=make('small'),toggle=make('input');
      row.className='mf-row';row.dataset.key=key;
      open.type='button';open.title='Настроить · '+titles.get(key);
      open.onclick=()=>features.open(key);
      const symbol=key==='includeLobby'?'lobby':key==='dashboardBackground'||key==='compactRanked'||panelKeys.has(key)?'transparentLobby':key;
      label.append(make('strong',titles.get(key)),status);open.append(features.icon(symbol),label);
      toggle.type='checkbox';toggle.setAttribute('role','switch');toggle.id='mf-'+key;
      toggle.setAttribute('aria-label','В проекте · '+titles.get(key));
      status.id='mf-info-'+key;toggle.setAttribute('aria-describedby',status.id);
      toggle.onchange=async()=>{
        if(saving)return;
        saving=true;const next=toggle.checked;
        const output=panel.querySelector('output');
        output.textContent='';
        try{
          const change=features.set(key,next);refresh();
          if(!await change)output.textContent='Не удалось сохранить изменение в проекте.';
        }catch(error){output.textContent=error.message}
        finally{saving=false;refresh()}
      };
      row.append(open,toggle);grid.append(row);rows.set(key,{row,toggle,status});
    }
    group.append(grid);$('mfGroups').append(group);
  }
  function show(controls){
    panel.hidden=!controls;packs.hidden=controls;
    $('modsFeaturesTab').setAttribute('aria-pressed',String(controls));
    $('modsPackagesTab').setAttribute('aria-pressed',String(!controls));
    subtitle.textContent=controls?'Переключатели меняют проект. «Применить в Dota» пересобирает весь пакет pak02.':packageHint;
    refresh();
    if(controls&&window.chrome?.webview)features.translationAction('status');
  }
  $('modsFeaturesTab').onclick=()=>show(true);
  $('modsPackagesTab').onclick=()=>show(false);
  $('mfSlot').onclick=()=>{show(false);reveal()};
  $('mfTranslationOpen').onclick=()=>features.open('carnivalTranslation');
  $('mfTranslationAction').onclick=()=>{
    const {owned,state}=features.translation();
    features.translationAction(owned?'remove':state==='absent'?'install':'status');
  };
  function refresh(){
    const {state,busy}=catalog();
    $('modsInstall').hidden=$('modsFolder').hidden=!state.folder||!panel.hidden;
    if(panel.hidden)return;
    const slot=state.mods.find(m=>m.name.toLowerCase()==='pak02_dir.vpk');
    const foreign=slot&&slot.owner!=='studio';
    const flags=saved(slot);
    const enabled=[],disabled=[],unresolved=[],omitted=[],included=[],conditional=[];
    const compare=slot&&!foreign&&!slot.blocked;
    const live=settings.sceneRulesLive,auto=settings.sceneRulesAtBuild;
    sceneNote.textContent=live?'Последние три настройки берутся из обычного лобби для всех сцен.':
      'Последние три настройки относятся к сцене «'+scenes[transparency.scene()]+'».'+(auto?' При сборке сцену выберут правила.':'');
    for(const [key,{row,toggle,status}] of rows){
      const selected=features.included(key);
      const unavailable=key==='portrait'&&!features.portraitReady();
      const {pending,implicit,conditional:byScene,inBuild,known,different}=featurePlan(key,selected,settings,flags);
      const title=titles.get(key);
      if(byScene)conditional.push(title);
      else if(inBuild)included.push(title);
      if(different)(inBuild?enabled:disabled).push(title);
      else if(selected&&pending)omitted.push(title);
      else if(compare&&!known&&!implicit&&!byScene)unresolved.push(title);
      toggle.checked=selected;toggle.disabled=saving||unavailable||implicit;
      row.dataset.changed=String(different);
      status.textContent=different&&!inBuild?'В pak02 включено · отключится':
        unavailable?'Выбрать портрет →':implicit?'Входит в фон на вкладках':
        byScene?'Зависит от выбранной правилом сцены':
        pending?'Нужно оформление лобби':!compare?(inBuild?'В проекте':'Выключено'):
        !known?'В pak02 неизвестно':(flags[key]?'В pak02 включено':'В pak02 выключено')+
          (different?(inBuild?' · включится':' · отключится'):'');
    }
    const changed=enabled.length+disabled.length;
    $('mfSummary').textContent='Фишек в сборке — '+included.length+(conditional.length?' · По правилам — '+conditional.length:'')+(changed?' · Отличий от pak02 — '+changed:'');
    const empty=!$('composition').querySelector('[data-module]');
    const changes=$('mfChanges'),lines=[];
    const add=(name,items)=>{
      if(!items.length)return;
      const line=make('div');line.append(make('strong',name),make('span',items.join(' · ')));
      lines.push(line);
    };
    if(compare){
      add('Включатся',enabled);
      add('Отключатся',disabled);
      add('Не распознаны в pak02',unresolved);
    }else add('Выбраны',included);
    add('По правилам сцен',conditional);
    add('Нужно лобби',omitted);
    changes.hidden=busy||!lines.length||!!foreign||!!slot?.blocked;
    changes.querySelector('summary').textContent=compare?'Сравнить фишки с pak02':'Какие фишки выбраны';
    changes.querySelector('div').replaceChildren(...lines);
    $('mfPackage').textContent=busy?'Проверяем пакеты…':slot?.blocked?slot.blocked:
      foreign?'В pak02 находится другой пакет. Studio сохранит его без изменений.':
      slot&&!slot.enabled?'Пакет отключён. Включите его перед применением изменений.':
      empty?(slot?'Сборка пуста. Чтобы отключить её целиком, откройте pak02.':'Выберите хотя бы одну фишку или добавьте оформление.'):
      !state.folder?'Папку Dota 2 можно выбрать при применении.':
      !slot?'Пакет pak02 пока не установлен.':slot.legacyCounter?'В пакете остался старый счётчик. Примените проект, чтобы убрать его.':
      'Под названиями показано состояние в установленном pak02. Нажмите на название для настройки.';
    $('mfSlot').hidden=!slot;
    const blocked=!!(saving||busy||empty||state.running||foreign||slot?.blocked||(slot&&!slot.enabled));
    if(apply.dataset.unavailable!==String(blocked)){
      apply.dataset.unavailable=String(blocked);
      document.dispatchEvent(new Event('studio-build-availability'));
    }
    const t=features.translation(),action=$('mfTranslationAction');
    $('mfTranslationStatus').textContent=t.message||'Устанавливается отдельно от проекта.';
    $('mfTranslationOpen').textContent=t.panelIssue?'Проверить выбор сложности':'Подробнее';
    action.textContent=t.owned?'Удалить перевод':t.state==='absent'?'Установить перевод':'Проверить состояние';
    action.disabled=t.busy||busy||!window.chrome?.webview||!!(state.running&&(t.owned||t.state==='absent'));
  }
  document.addEventListener('studio-feature-state',refresh);
  document.querySelector('.sections [data-page=mods]').addEventListener('click',()=>{if(!panel.hidden)show(true)});
  return {show,refresh};
}

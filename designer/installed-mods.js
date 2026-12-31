import {bindModFeatures} from './mod-features.js';
import {panelSearch,panelWarning} from './carnival-translation.js';
const $=id=>document.getElementById(id);
const owners={studio:'Playsin Studio',known:'Известная сборка',external:'Сторонний пакет'};
const numbers=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1});
const formatSize=n=>{
  if(!n)return '0 Б';
  const unit=Math.max(0,Math.min(3,Math.floor(Math.log(n)/Math.log(1024))));
  return numbers.format(n/1024**unit)+' '+['Б','КиБ','МиБ','ГиБ'][unit];
};
const fileName=mod=>mod.name+(mod.enabled?'':'.playsin-off');
const conflict=mod=>mod.overlaps.some(other=>other.changed>0);
const filters={all:()=>true,on:m=>m.enabled,off:m=>!m.enabled,issues:m=>m.blocked||m.playIssue||conflict(m)};
const normalise=s=>s.toLowerCase().replaceAll('ё','е').trim();
export function filterMods(mods,filter,query){
  const term=normalise(query);
  if(filter==='trash')return mods.filter(m=>normalise([m.title,m.name,m.blocked,m.hash].join(' ')).includes(term));
  return mods.filter(m=>filters[filter](m)&&normalise([m.title,fileName(m),m.summary,owners[m.owner],m.blocked,
    m.playIssue?panelWarning(m.playIssue)+' '+panelSearch:'',
    ...m.overlaps.map(o=>o.name)].join(' ')).includes(term));
}
export function outsideProfile(profile,mods){
  if(!profile?.files)return [];
  const included=new Set(profile.files.map(file=>file.toLowerCase()));
  return mods.filter(m=>m.enabled&&!included.has(m.name.toLowerCase())).map(m=>m.name);
}
const node=(tag,cls,text)=>{
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  if(text!=null)el.textContent=text;
  return el;
};
function button(text,run,cls){
  const el=node('button',cls,text);
  el.type='button';el.onclick=()=>{if(!el.disabled)run()};
  return el;
}
const runningHint='Закройте Dota 2 и обновите список';
function lock(action,busy,reason){
  action.disabled=busy||!!reason;
  action.title=reason||action.getAttribute('aria-label')||'';
}
function cover(mod){
  const box=node('div','mod-cover');
  box.setAttribute('aria-hidden','true');
  const picture={'Фернандо':'io','Верити':'verity','Фернандо и Верити':'verity'}[mod.title];
  if(picture){
    for(const src of mod.title==='Фернандо и Верити'?['io','verity']:[picture]){
      const img=node('img');img.src='assets/hero-mixer/'+src+'.webp';img.alt='';box.append(img);
    }
    return box;
  }
  const type=/озвучка|звук/i.test(mod.title)?'sound':/лобби|интерфейс|hud/i.test(mod.title)?'lobby':'pack';
  const paths={
    sound:'M3 10v4m3.6-8v12m3.6-15v18m3.6-14v10m3.6-12v14M21 10v4',
    lobby:'M3 5h18v14H3z M3 9h18 M9 9v10 M12.5 12.5h5m-5 3h3',
    pack:'m3 7 9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5M12 12v10M8 4.5l9 5'
  };
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');path.setAttribute('d',paths[type]);svg.append(path);
  box.dataset.icon=type;box.append(svg);return box;
}
function describe(mod,details){
  const head=node('div','mod-source');
  head.append(node('b',null,owners[mod.owner]),node('span',null,mod.summary));
  details.append(head);
  for(const other of mod.overlaps){
    const comparison=node('div','mod-match'),counts=[];
    if(other.changed)counts.push('различий — '+other.changed);
    if(other.duplicates)counts.push('совпадений — '+other.duplicates);
    comparison.append(node('strong',other.changed?'mod-alert':'',other.name+' · '+counts.join(', ')));
    for(const path of other.paths)comparison.append(node('code',null,path));
    details.append(comparison);
  }
  if(mod.samples.length){
    const sample=node('details','mod-sample');
    sample.append(node('summary',null,mod.samples.length<mod.count?'Примеры файлов в пакете':'Файлы в пакете'));
    for(const path of mod.samples)sample.append(node('code',null,path));
    details.append(sample);
  }
  if(mod.hash)details.append(node('code','mod-digest','SHA-256  '+mod.hash));
  if(mod.name.toLowerCase()==='pak03_dir.vpk'&&mod.owner!=='external'&&!mod.blocked){
    details.append(button('Открыть модели героев',()=>document.querySelector('.sections [data-page="mixer"]').click()));
  }
}
function makeRow(mod,index,busy,running,send,openPanel){
  const row=node('div','mod-row');
  row.dataset.enabled=String(mod.enabled);
  const main=node('div','mod-main'),info=node('div','mod-info');
  const heading=node('div','mod-title');
  heading.append(node('strong',null,mod.title),node('span','mod-state',mod.enabled?'Включён':'Отключён'));
  const line=node('div','mod-meta');
  line.append(node('span',null,fileName(mod)));
  if(mod.bytes)line.append(node('span',null,formatSize(mod.bytes)));
  if(mod.count)line.append(node('span',null,'Файлов — '+numbers.format(mod.count)));
  info.append(heading,line);
  const flags=[];
  if(mod.blocked)flags.push(mod.blocked);
  if(conflict(mod)){
    const names=mod.overlaps.filter(o=>o.changed).map(o=>o.name);
    flags.push((mod.enabled?'Конфликт с ':'При включении возникнет конфликт с ')+names.slice(0,3).join(', ')+(names.length>3?' и ещё '+(names.length-3):''));
  }
  if(flags.length)info.append(node('div','mod-alert',flags.join(' ')));
  else if(mod.overlaps.length)info.append(node('div','mod-copy',mod.enabled?'Есть дубли ресурсов':'При включении появятся дубли ресурсов'));
  if(mod.playIssue){
    info.append(node('div',mod.enabled&&mod.playIssue!=='unknown'?'mod-alert':'mod-copy',panelWarning(mod.playIssue)));
    if(mod.enabled){
      const link=button('Проверить выбор сложности',openPanel,'mod-carnival');
      link.disabled=busy;
      info.append(link);
    }
  }
  const controls=node('div','mods-actions');
  const details=node('div','mod-details');
  details.hidden=true;details.id='modDetail'+index;
  const more=button('Подробнее',()=>{
    if(!details.hasChildNodes())describe(mod,details);
    details.hidden=!details.hidden;
    more.setAttribute('aria-expanded',String(!details.hidden));more.textContent=details.hidden?'Подробнее':'Свернуть';
  },'mod-expand');
  more.setAttribute('aria-expanded','false');more.setAttribute('aria-controls',details.id);
  const target=mod.name+':'+(mod.enabled?'1':'0')+':'+mod.hash;
  const action=button(mod.enabled?'Отключить':'Включить',()=>send('toggle:'+target),'mod-toggle');
  action.setAttribute('aria-label',action.textContent+' · '+mod.title+' · '+mod.name);
  const remove=button('',()=>send('remove:'+target),'mod-icon mod-remove');
  remove.append($('modsProfileDelete').querySelector('svg').cloneNode(true));
  remove.setAttribute('aria-label','Переместить в корзину · '+mod.title+' · '+mod.name);
  const blocked=mod.blocked||(!mod.hash?'Контрольная сумма недоступна':running&&runningHint);
  lock(action,busy,blocked);lock(remove,busy,blocked);
  controls.append(more,action,remove);main.append(cover(mod),info,controls);
  row.append(main,details);return row;
}

function trashRow(mod,busy,running,send){
  const row=node('div','mod-row mod-trash-row'),main=node('div','mod-main'),info=node('div','mod-info');
  const heading=node('div','mod-title');
  heading.append(node('strong',null,mod.title||mod.name),node('span','mod-former',mod.enabled?'Был включён':'Был отключён'));
  const line=node('div','mod-meta');
  line.append(node('span',null,mod.name),node('span',null,formatSize(mod.bytes)));
  if(mod.hash){
    const digest=node('span','mod-short-hash',mod.hash.slice(0,10));
    digest.title='SHA-256  '+mod.hash;line.append(digest);
  }
  info.append(heading,line);
  if(mod.blocked)info.append(node('div','mod-alert',mod.blocked));
  const target=mod.id+':'+mod.hash,controls=node('div','mods-actions');
  const blocked=running?runningHint:(!mod.id||!mod.hash)&&'Не удалось проверить файл';
  if(mod.canPurge){
    const purge=button('Удалить навсегда',()=>send('purge:'+target),'mod-purge');
    purge.setAttribute('aria-label','Удалить навсегда · '+mod.name);
    lock(purge,busy,blocked);controls.append(purge);
  }
  const restore=button('Восстановить',()=>send('restore:'+target),'mod-restore');
  restore.setAttribute('aria-label','Восстановить · '+mod.name);
  lock(restore,busy,mod.blocked||blocked);controls.append(restore);
  main.append(cover(mod),info,controls);row.append(main);return row;
}

const progress={
  install:'Выберите отдельный файл VPK. Studio проверит его перед установкой.',
  toggle:'Проверяю пакет и пересечения…',locate:'Выберите папку игры…',
  remove:'Проверяю пакет перед перемещением в корзину…',
  restore:'Проверяю исходный слот и пересечения…',
  purge:'Проверяю файл перед удалением…',
  profileSave:'Проверяю состав профиля…',profileApply:'Проверяю изменения в пакетах…',
  profileDelete:'Проверяю профиль…',profileMenu:'Проверяю новое оформление Studio…'
};

export function bindInstalledMods(features){
  const bridge=window.chrome?.webview,root=$('installedMods'),list=$('modsList'),search=$('modsSearch');
  const tabs=[...$('modsFilters').querySelectorAll('button')],notice=$('modsNotice');
  const refresh=$('modsRefresh'),folder=$('modsFolder'),install=$('modsInstall');
  const profile=$('modsProfile'),profileForm=$('modsProfileForm'),profileName=$('modsProfileName');
  const create=$('modsProfileNew'),save=$('modsProfileSave'),cancel=$('modsProfileCancel');
  const apply=$('modsProfileApply'),removeProfile=$('modsProfileDelete');
  const update=$('modsProfileUpdate'),more=$('modsProfileMore'),choices=$('modsProfileChoices');
  let state={mods:[],profiles:[],trash:[]},busy=false,filter='all',pending='';
  const project=bindModFeatures(features,()=>({state,busy}),()=>{search.value='pak02';changeFilter('all')});
  function selectedProfile(id=profile.value){return state.profiles.find(p=>String(p.id)===id)}
  function updateCount(){
    const count=1+choices.querySelectorAll('input:checked').length;
    update.textContent=count===1?'Обновить оформление':'Обновить в профилях ('+count+')';
  }
  function drawProfileChanges(selected){
    const outside=outsideProfile(selected,state.mods),extra=$('modsProfileExtra');
    extra.hidden=!outside.length;extra.open=false;
    extra.querySelector('summary').textContent='Включены вне профиля — '+outside.length+'. Останутся включёнными';
    extra.querySelector('p').textContent=outside.join(', ');
    $('modsProfileMenu').hidden=!selected?.menuUpdate;
    choices.replaceChildren();more.open=false;update.disabled=busy;
    if(!selected?.menuUpdate)return;
    for(const other of state.profiles){
      if(other.id===selected.id||!other.menuUpdate)continue;
      const box=node('input'),label=node('label');
      box.type='checkbox';box.value=other.id;box.onchange=updateCount;
      label.append(box,other.name);choices.append(label);
    }
    more.hidden=!choices.childElementCount;
    updateCount();
  }
  function drawProfile(){
    const selected=selectedProfile(),editing=!profileForm.hidden;
    const canSave=state.mods.some(mod=>!mod.blocked&&mod.hash);
    $('modsProfiles').hidden=!state.folder||(!selected&&!canSave);
    $('modsProfileControls').hidden=editing;
    profile.hidden=apply.hidden=removeProfile.hidden=!selected;
    profile.disabled=removeProfile.disabled=busy;
    create.disabled=busy||!canSave;
    create.title=canSave?'Сохранить текущие состояния модов':'Нет доступных для переключения модов';
    const name=profileName.value.trim();
    const overwrite=state.profiles.some(p=>p.name.toLowerCase()===name.toLowerCase());
    save.disabled=busy||!canSave||!name;
    save.textContent=overwrite?'Обновить профиль':'Сохранить';
    profileName.disabled=cancel.disabled=busy;
    const info=$('modsProfileInfo'),warning=$('modsProfileWarning');
    warning.hidden=editing||!selected?.blocked;warning.textContent=selected?.blocked||'';
    if(editing)info.textContent=overwrite?'Текущая настройка заменит сохранённую.':'Придумайте название для текущего набора.';
    else if(selected)info.textContent='Включено '+selected.enabled+' · отключено '+selected.disabled;
    else info.textContent='Сохраните, какие моды включены и отключены.';
    lock(apply,busy,selected?.blocked||(state.running&&runningHint));
    profile.title=selected?.name||'';
    if(busy)update.disabled=true;
    else drawProfileChanges(editing?null:selected);
  }
  function loadProfiles(chosen){
    const current=profile.value;
    profile.replaceChildren(...state.profiles.map(p=>{
      const option=node('option',null,p.name);
      option.value=p.id;return option;
    }));
    const next=chosen?state.profiles.find(p=>p.name.toLowerCase()===chosen.toLowerCase()):selectedProfile(current);
    if(next)profile.value=next.id;
    if(!state.mods.some(mod=>!mod.blocked&&mod.hash))profileForm.hidden=true;
    drawProfile();
  }
  function editProfile(open){
    profileForm.hidden=!open;
    if(open)profileName.value=selectedProfile()?.name||'';
    drawProfile();
    if(open){profileName.focus();profileName.select()}
    else create.focus();
  }
  function empty(title,description,action){
    const box=node('div','mods-empty');
    box.append(node('strong',null,title),node('div',null,description));
    if(action)box.append(action);
    list.replaceChildren(box);
  }
  function display(){
    const {mods,trash,folder:path,running,error}=state;
    const bin=filter==='trash',source=bin?trash:mods;
    for(const tab of tabs){
      const key=tab.dataset.filter;
      tab.setAttribute('aria-pressed',String(key===filter));
      tab.querySelector('span').textContent=key==='trash'?trash.length:mods.filter(filters[key]).length;
    }
    project.refresh();
    lock(install,busy||!bridge,running&&runningHint);
    root.querySelector('.mods-bar').hidden=!path||(!mods.length&&!trash.length&&filter==='all');
    root.querySelector('.mods-foot').hidden=!path;
    $('modsRunning').hidden=!running;
    $('modsPath').textContent=path||'';
    $('modsSize').textContent=source.length?(bin?'В корзине ':'Установлено ')+formatSize(source.reduce((sum,m)=>sum+m.bytes,0)):'';
    if(!path){
      if(error){list.replaceChildren();return}
      empty('Укажите папку Dota 2','Выберите папку dota 2 beta, чтобы увидеть установленные пакеты.',
        bridge?button('Выбрать папку',()=>send('locate')):null);return;
    }
    if(!source.length){
      if(error)list.replaceChildren();
      else if(bin)empty('Корзина пуста','Здесь можно восстановить удалённые моды в исходные слоты.',
        button('К списку модов',()=>changeFilter('all')));
      else if(trash.length)empty('Модов пока нет','Установите VPK или верните файлы из корзины.',
        button('Открыть корзину',()=>changeFilter('trash')));
      else empty('Модов пока нет','Здесь появятся дополнительные VPK из game/dota_russian. Штатный pak01 скрыт.',
        button('Открыть модели героев',()=>document.querySelector('.sections [data-page="mixer"]').click()));
      return;
    }
    const term=normalise(search.value);
    const matches=filterMods(source,filter,term);
    if(!matches.length){
      const clear=button('Показать все',()=>{search.value='';changeFilter(bin?'trash':'all')});
      if(!term&&filter==='issues')empty('Проблем не найдено','В проверенных пакетах нет конфликтов и блокировок.',clear);
      else empty('Нет подходящих модов','Измените запрос или выберите другой фильтр.',clear);
      return;
    }
    const openPanel=()=>features.open('carnivalTranslation');
    list.replaceChildren(...matches.map((m,i)=>bin?trashRow(m,busy,running,send):makeRow(m,i,busy,running,send,openPanel)));
  }
  function changeFilter(next){
    if(next==='trash'||filter==='trash')search.value='';
    filter=next;display();
  }
  function setBusy(value,text,error=false){
    busy=value;root.setAttribute('aria-busy',String(value));
    project.refresh();
    folder.disabled=refresh.disabled=value||!bridge;notice.textContent=text||'';notice.classList.toggle('mod-alert',error);
    search.disabled=value;
    for(const tab of tabs)tab.disabled=value;
    if(value){
      install.disabled=true;drawProfile();
      list.querySelectorAll('button').forEach(b=>b.disabled=true);
    }
  }
  function send(request){
    if(busy)return;
    if(!bridge){setBusy(false,'Управление модами доступно в приложении Playsin Studio.',true);return}
    pending=request.split(':',1)[0];
    setBusy(true,progress[pending]||'Проверяю файлы модов…');
    bridge.postMessage('installedMods:'+request);
  }
  for(const tab of tabs)tab.onclick=()=>changeFilter(tab.dataset.filter);
  search.oninput=display;
  refresh.onclick=()=>{
    send('status');bridge?.postMessage('statusInstall');
    if(!$('modsFeatures').hidden)features.translationAction('status');
  };
  folder.onclick=()=>send('folder');
  install.onclick=()=>{if(!install.disabled)send('install')};
  profile.onchange=drawProfile;
  create.onclick=()=>editProfile(true);
  cancel.onclick=()=>editProfile(false);
  profileName.oninput=drawProfile;
  profileForm.onkeydown=e=>{
    if(!busy&&e.key==='Escape'){e.preventDefault();editProfile(false)}
  };
  profileForm.onsubmit=e=>{
    e.preventDefault();
    if(!save.disabled&&!profileForm.hidden)send('profileSave:'+profileName.value.trim());
  };
  apply.onclick=()=>{if(!apply.disabled&&selectedProfile())send('profileApply:'+profile.value)};
  update.onclick=()=>{
    if(busy||update.disabled||!selectedProfile()?.menuUpdate)return;
    const menu=state.mods.find(m=>m.owner==='studio'&&!m.blocked&&m.name.toLowerCase()==='pak02_dir.vpk');
    if(!menu?.hash)return;
    const ids=[profile.value,...[...choices.querySelectorAll('input:checked')].map(box=>box.value)];
    send('profileMenu:'+menu.hash+':'+ids.join(','));
  };
  removeProfile.onclick=()=>{if(!removeProfile.disabled&&selectedProfile())send('profileDelete:'+profile.value)};
  // A link from a blocked editor should always reveal its package, even when
  // the user left a different search or filter active on the previous visit.
  document.addEventListener('click',event=>{
    const jump=event.target.closest?.('[data-mods-link]');
    if(jump){search.value=jump.dataset.modsLink;filter='all';project.show(false)}
  },true);
  document.querySelector('.sections [data-page="mods"]').addEventListener('click',()=>send('status'));
  let rescan=false;
  bridge?.addEventListener('message',({data})=>{
    const changedTranslation=data?.type==='carnivalTranslation'&&['install','remove','repair'].includes(data.action);
    if((changedTranslation||['projectInstall','projectRollback','itemInstall'].includes(data?.type))&&document.body.dataset.page==='mods'){
      if(busy)rescan=true;else send('status');
    }
    if(data?.type!=='installedMods')return;
    const updated=data.success&&pending==='profileMenu'?selectedProfile()?.name:null;
    state={...data,mods:data.mods||[],profiles:data.profiles||[],trash:data.trash||[]};
    const saved=data.success&&pending==='profileSave';
    if(saved)profileForm.hidden=true;
    if(data.success&&['install','restore','profileApply'].includes(pending)){
      search.value='';filter='all';
    }
    if(!state.mods.length&&filter!=='trash')filter='all';
    pending='';
    setBusy(false,data.error||data.message,!!data.error);
    loadProfiles(saved?profileName.value.trim():updated);display();
    root.dataset.loaded='true';
    if(rescan){rescan=false;send('status')}
  });
}

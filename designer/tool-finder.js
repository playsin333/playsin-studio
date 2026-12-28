import {widgetSpecs} from './widgets.js';
import {heroCatalog} from './abilities-pack.js';
const $=id=>document.getElementById(id);
const normalise=text=>text.trim().toLowerCase().replace(/ё/g,'е');
// Optional extra workspaces can reuse the same dialog, focus and key handling.
let extend;
export function extendFinder(provider){extend=provider}
export function bindFinder(open){
  const dialog=$('toolFinder'),query=$('toolQuery'),list=$('toolResults');
  let selected=0;
  const entries=[...document.querySelectorAll('.sections [data-page]')].map(button=>[
    button.textContent,'Раздел',()=>button.click(),button.dataset.page==='mixer'?
      'mixer фернандо верити миксер наборы внешность модели стили verity fernando моды':button.dataset.page==='mods'?
      'mods моды установленные моды пакеты управление отключить включить конфликты пересечения vpk pak02 pak03 pak45 озвучка установка установить vpk сторонний мод удалить мод восстановить корзина профили модов сохранить профиль':button.dataset.page
  ]);
  entries.push(['Фишки сборки','Мои моды',()=>{open('mods');$('modsFeaturesTab').click()},'отключить фишки проверить установленные фишки состав pak02']);
  entries.push(['Фоны в игре','Лобби',async()=>{
    open('lobby');await $('sceneRules').onclick('backgrounds');$('rotationMinutes').focus();
  },'смена фона автосмена таймер интервал время переходы монтаж f8 фоны и сцены']);
  for(const row of document.querySelectorAll('#featureList .feature-row')){
    const name=row.querySelector('b').textContent;
    entries.push([name,'Фишки',()=>{
      open('features');$('search').value='';$('enabledOnly').checked=false;
      row.querySelector('button').click();row.scrollIntoView({block:'nearest'});
      $('previewTitle').scrollIntoView({block:'nearest'});
    },row.textContent]);
  }
  for(const [key,[name]] of Object.entries(widgetSpecs)){
    entries.push([name,'Виджеты',()=>{
      open('widgets');$('openGameWidgets').click();
      document.dispatchEvent(new CustomEvent('studio-select-widget',{detail:key}));
      document.querySelector('[data-catalog-key="'+key+'"]')?.scrollIntoView({block:'center'});
    },key]);
  }

  entries.push(['Сейчас играет','Виджеты',()=>{
    open('widgets');$('openGameWidgets').click();
    if(!$('weAddType').querySelector('option[value=music]')){
      $('musicServiceWarning')?.scrollIntoView({block:'center'});
      return;
    }
    document.dispatchEvent(new CustomEvent('studio-select-widget',{detail:'music'}));
    $('musicSource')?.focus();
  },'музыка плеер'],
    ['Журнал матчей','Виджеты',()=>{open('widgets');$('openMatchJournal').click()},'повтор результаты'],
    ['Состав сборки','Фишки',()=>{open('features');$('export').focus();$('composition').scrollIntoView({block:'center'})},'экспорт zip']);
  const heroes=heroCatalog.map(hero=>[hero.title,'Герои и иконки',()=>{
    open('heroes');
    $('changedHeroes').checked=false;
    $('heroSearch').value=hero.title;
    $('heroSearch').dispatchEvent(new Event('input'));
    $('heroSearch').focus();
  },[hero.key,...hero.aliases].join(' ')]);
  function highlight(index){
    const rows=list.querySelectorAll('button');
    if(!rows.length)return;
    selected=(index+rows.length)%rows.length;
    rows.forEach((b,i)=>{
      b.classList.toggle('picked',i===selected);
      b.setAttribute('aria-selected',String(i===selected));
    });
    query.setAttribute('aria-activedescendant',rows[selected].id);
    rows[selected].scrollIntoView({block:'nearest'});
  }
  function filter(){
    const term=normalise(query.value),terms=term.split(/\s+/);
    list.replaceChildren();query.removeAttribute('aria-activedescendant');
    const base=term.length>1?entries.concat(heroes):entries;
    const source=extend?extend(base,term):base;
    for(const [title,group,go,keywords] of source){
      const text=normalise(title+' '+group+' '+keywords);
      if(!terms.every(term=>text.includes(term)))continue;
      const button=document.createElement('button'),small=document.createElement('small');
      small.textContent=group;button.append(title,small);button.type='button';
      button.id='tool-option-'+list.childElementCount;
      button.setAttribute('role','option');button.tabIndex=-1;
      button.onclick=()=>{dialog.close();go()};list.append(button);
    }
    if(!list.children.length)list.textContent='Совпадений нет. Попробуйте другое название.';
    highlight(0);
  }
  list.setAttribute('role','listbox');list.setAttribute('aria-label','Результаты поиска');
  query.setAttribute('role','combobox');query.setAttribute('aria-autocomplete','list');
  query.setAttribute('aria-controls',list.id);query.setAttribute('aria-expanded','false');
  dialog.addEventListener('close',()=>{query.setAttribute('aria-expanded','false');query.removeAttribute('aria-activedescendant')});
  $('findTool').onclick=()=>{if(dialog.open)return;query.value='';dialog.showModal();query.setAttribute('aria-expanded','true');filter();query.focus()};
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
  });
  $('closeFinder').onclick=()=>dialog.close();
  query.oninput=filter;
  query.onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==='Escape'){e.preventDefault();dialog.close();return}
    if(e.key==='Enter'){e.preventDefault();list.querySelector('.picked')?.click()}
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();highlight(selected+(e.key==='ArrowDown'?1:-1))}
  };
  document.addEventListener('keydown',e=>{
    if(e.ctrlKey&&e.code==='KeyK'&&(!document.querySelector('dialog[open]')||dialog.open)){
      e.preventDefault();if(dialog.open)query.focus();else $('findTool').click();
    }
  });
}

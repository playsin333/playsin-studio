import {widgetSpecs} from './widgets.js';
import {heroCatalog} from './abilities-pack.js';
const $=id=>document.getElementById(id);
const normalise=text=>text.trim().toLowerCase().replace(/ё/g,'е');
export function bindFinder(open){
  const dialog=$('toolFinder'),query=$('toolQuery'),list=$('toolResults');
  let selected=0;
  const entries=[...document.querySelectorAll('.sections [data-page]')].map(button=>[
    button.textContent,'Раздел',()=>button.click(),button.dataset.page
  ]);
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
    rows.forEach((b,i)=>b.classList.toggle('picked',i===selected));
    rows[selected].scrollIntoView({block:'nearest'});
  }
  function filter(){
    const terms=normalise(query.value).split(/\s+/);
    list.replaceChildren();
    for(const [title,group,go,keywords] of query.value.trim().length>1?entries.concat(heroes):entries){
      const text=normalise(title+' '+group+' '+keywords);
      if(!terms.every(term=>text.includes(term)))continue;
      const button=document.createElement('button'),small=document.createElement('small');
      small.textContent=group;button.append(title,small);button.type='button';
      button.onclick=()=>{dialog.close();go()};list.append(button);
    }
    if(!list.children.length)list.textContent='Совпадений нет. Попробуйте другое название.';
    highlight(0);
  }
  $('findTool').onclick=()=>{query.value='';dialog.showModal();filter();query.focus()};
  $('closeFinder').onclick=()=>dialog.close();
  query.oninput=filter;
  query.onkeydown=e=>{
    if(e.key==='Enter'){e.preventDefault();list.querySelector('.picked')?.click()}
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();highlight(selected+(e.key==='ArrowDown'?1:-1))}
  };
  document.addEventListener('keydown',e=>{
    if(e.ctrlKey&&e.code==='KeyK'&&!document.querySelector('dialog[open]')){
      e.preventDefault();$('findTool').click();
    }
  });
}

import {modsLink} from './mod-links.js';

const descriptions={
  unknown:'Папку Dota можно выбрать при установке.',
  absent:'Перевод можно установить отдельно от оформления.',
  installed:'Перевод установлен.',
  stale:'Игра или состав перевода изменились. Пересоберите перевод.',
  occupied:'Пакет pak90 или пакет события pak01 занят. Studio сохранит его без изменений.',
  partial:'Другой пакет мешает обновлению. Можно удалить только файлы перевода Studio.'
};
const progress={
  status:'Проверяем перевод и панель «Играть»…',
  install:'Проверяем ZIP BattlePass и собираем перевод для вашей Dota…',
  remove:'Удаляем перевод Studio…',
  repair:'Проверяем оформление для восстановления панели «Играть»…'
};
export const panelSearch='Балаган безумия выбор сложности сложность уровень Безумие панель Играть';
export function panelWarning(issue){
  if(issue==='old')return 'Старая панель «Играть» может скрыть все кнопки сложности в «Балагане безумия».';
  if(issue==='levels')return 'В панели «Играть» нет выбора уровня «Безумия».';
  return 'Мод меняет панель «Играть». Совместимость с «Балаганом безумия» неизвестна.';
}

function make(tag,text){
  const el=document.createElement(tag);
  if(tag==='button')el.type='button';
  if(text)el.textContent=text;
  return el;
}

export function bindCarnivalTranslation(preview,render){
  const host=window.chrome?.webview;
  const section=make('section'),message=make('p'),source=make('a','Перевод BattlePass');
  section.className='carnival-translation';section.id='carnivalTranslation';
  message.setAttribute('role','status');
  source.href='https://battlepass.ru/dota2/temnyy-karnaval/russkiy-perevod';source.target='_blank';source.rel='noopener';
  const install=make('button','Установить перевод'),remove=make('button','Удалить перевод'),check=make('button','Проверить состояние');
  const warning=make('div'),list=make('ul'),repair=make('button','Восстановить выбор сложности');
  const help=make('p','Закройте Dota. Studio сохранит копию pak02 и вернёт стандартную панель «Играть» без вашего цвета, картинки, GIF и прозрачности. Остальное оформление, проект и перевод сохранятся.');
  const external=make('p');
  warning.className='carnival-panel';warning.hidden=true;
  warning.append(make('strong','Выбор сложности'),list,help,repair,external);
  section.append(message,install,remove,check,warning,source);preview.after(section);
  let state='unknown',busy=false,opened=false;
  const owned=()=>['installed','stale','partial'].includes(state);
  function showIssues(issues){
    const fixable=issue=>issue.repairable===true&&issue.name.toLowerCase()==='pak02_dir.vpk'&&['old','levels'].includes(issue.issue);
    warning.hidden=!issues.length;
    help.hidden=repair.hidden=!issues.some(fixable);
    external.hidden=issues.every(fixable);
    external.textContent=repair.hidden?'Для проверки закройте Dota и отключайте указанные пакеты по одному в «Моих модах». Перевод можно оставить включённым.':
      'Другие пакеты Studio не изменит. Если проблема останется, проверьте их по одному в «Моих модах».';
    list.replaceChildren(...issues.map(issue=>{
      const line=make('li'),text=make('span',panelWarning(issue.issue));
      line.append(make('code',issue.name),text);
      if(!fixable(issue)){
        const link=modsLink(text,issue.name);link.hidden=false;
        link.setAttribute('aria-label','Открыть в «Моих модах» · '+issue.name);
      }
      return line;
    }));
  }
  function update(text){
    message.textContent=text||descriptions[state];
    install.textContent=owned()?'Пересобрать перевод':'Установить перевод';
    install.disabled=busy||['occupied','partial'].includes(state);
    remove.hidden=!owned();remove.disabled=check.disabled=repair.disabled=busy;
    for(const link of list.querySelectorAll('button'))link.disabled=busy;
    document.dispatchEvent(new Event('studio-feature-state'));
  }
  function action(key){
    if(busy||key==='repair'&&repair.hidden)return;
    if(!host){update('Откройте редактор в Playsin Studio для Windows.');return}
    busy=true;update(progress[key]);host.postMessage('carnival:'+key);
  }
  install.onclick=()=>action('install');remove.onclick=()=>action('remove');
  check.onclick=()=>action('status');repair.onclick=()=>action('repair');
  host?.addEventListener('message',({data})=>{
    if(data?.type!=='carnivalTranslation')return;
    busy=false;
    if(data.state)state=data.state;
    showIssues(Array.isArray(data.playIssues)?data.playIssues:[]);
    update([data.notice,data.error].filter(Boolean).join(' '));render();
  });
  showIssues([]);
  return {
    action,
    status:()=>({state,busy,owned:owned(),message:message.textContent,panelIssue:!warning.hidden}),
    show(visible){
      section.hidden=!visible;
      const refresh=visible&&!opened;opened=visible;
      if(refresh)action('status');
    }
  };
}

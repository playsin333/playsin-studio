const output=document.getElementById('inspectionResult');
function element(tag,text,cls){
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  if(cls)node.className=cls;
  return node;
}
function draw(result){
  output.hidden=false;output.className='pack-report';output.dataset.state=result.state;output.replaceChildren();
  if(result.state!=='busy')requestAnimationFrame(()=>{if(output.offsetParent)output.scrollIntoView({block:'nearest'})});
  if(result.state==='busy'){output.append(element('p','Сверяем контрольные суммы и каталоги пакетов…'));return}
  if(result.state==='error'){output.append(element('h3','Проверка не пройдена'),element('p',result.detail));return}
  const heading=element('div',null,'pack-report-heading');
  const title=result.problem?'ZIP не прошёл проверку Studio':result.readOnly?'Прочитан каталог VPK':'Пакет прошёл проверку CRC';
  heading.append(element('h3',title),element('small',result.file));
  const summary=element('dl',null,'pack-report-meta');
  const source=result.readOnly?['Файлы VPK',result.packages.join(' · ')]:['Фон',result.theme];
  for(const [label,value] of [['Путей ресурсов',result.count],source,['Состав',result.modules.join(' · ')]]){
    summary.append(element('dt',label),element('dd',value));
  }
  output.append(heading,summary);
  if(result.problem){
    output.dataset.state='error';
    output.append(element('p',result.problem,'pack-warning'));
  }
  if(result.readOnly)output.append(element('p','Только просмотр каталога. Содержимое ресурсов не проверено. Установить этот файл через «Применить ZIP» нельзя.'));
  for(const warning of result.warnings)output.append(element('p',warning,'pack-warning'));
  if(!result.compared){output.append(element('p','Папка игры не выбрана. Сравнение недоступно.'));return}
  const target={
    occupied:'Пакет pak02 установлен вручную или изменён. Studio не будет его заменять.',
    disabled:'Пакет pak02 отключён. Перед установкой включите его в разделе «Мои моды».',
    available:'Слот pak02 свободен.',
    installed:'Установка заменит весь прежний pak02 студии. Его копия сохранится в настройках.',
    unknown:'Состояние pak02 неизвестно.'
  }[result.target];
  if(target)output.append(element('p',target,['occupied','disabled'].includes(result.target)?'pack-warning':''));
  if(result.target==='disabled'){
    const manage=element('button','Мои моды');
    manage.type='button';manage.dataset.modsLink='pak02';
    manage.onclick=()=>document.querySelector('.sections [data-page="mods"]')?.click();
    output.append(manage);
  }else if(result.replacement)output.append(element('p',result.replacement,'pack-warning'));
  output.append(element('h4','Другие пакеты в dota_russian'));
  const changed=result.slots.reduce((n,slot)=>n+slot.changed,0);
  const duplicates=result.slots.reduce((n,slot)=>n+slot.duplicates,0);
  const summaryText=changed?'Общих путей с разным содержимым — '+changed+'. Результат зависит от порядка загрузки в Dota.':
    result.scanned?'В прочитанных каталогах конфликтов нет.':'Других доступных для сравнения пакетов нет.';
  output.append(element('p','Проверено пакетов — '+result.scanned+'. '+summaryText+(duplicates?' Совпадают по CRC и размеру — '+duplicates+'.':''),changed?'pack-warning':''));
  for(const slot of result.slots){
    const group=element('details',null,'pack-slot');
    group.dataset.conflict=String(slot.changed>0);
    group.append(element('summary',slot.name+' · различаются '+slot.changed+' · совпадают '+slot.duplicates));
    const list=element('ul');
    for(const item of slot.paths){
      const row=element('li');row.append(element('code',item.path),element('small',item.sameCrc?'Те же CRC и размер':'Другая CRC или размер',item.sameCrc?'':'pack-warning'));list.append(row);
    }
    const remaining=slot.changed+slot.duplicates-slot.paths.length;
    if(remaining>0)list.append(element('li','Остальные совпадения — '+remaining+'.'));
    group.append(list);output.append(group);
  }
}
if(output)window.chrome?.webview?.addEventListener('message',e=>{
  if(e.data?.type==='packInspection')draw(e.data);
});

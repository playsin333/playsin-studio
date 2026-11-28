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
  heading.append(element('h3','Целостность подтверждена'),element('small',result.file));
  const summary=element('dl',null,'pack-report-meta');
  for(const [label,value] of [['Ресурсов в VPK',result.count],['Фон',result.theme],['Состав',result.modules.join(' · ')]]){
    summary.append(element('dt',label),element('dd',value));
  }
  output.append(heading,summary);
  if(!result.compared){output.append(element('p','Папка игры не выбрана. Выполнена проверка архива.'));return}
  output.append(element('h4','Сравнение с установленными пакетами'));
  const count=result.slots.reduce((n,slot)=>n+slot.paths.length,0);
  const summaryText=count?'Совпадающих путей: '+count+'. Порядок загрузки в Dota влияет на результат.':'В прочитанных каталогах совпадающих путей нет.';
  output.append(element('p','Проверено пакетов: '+result.scanned+'. '+summaryText));
  for(const slot of result.slots){
    const group=element('details',null,'pack-slot');
    group.append(element('summary',slot.name+' · '+slot.paths.length));
    const list=element('ul');
    for(const item of slot.paths){
      const row=element('li');row.append(element('code',item.path),element('small',item.sameCrc?'Та же CRC':'Другая CRC'));list.append(row);
    }
    group.append(list);output.append(group);
  }
  for(const warning of result.warnings)output.append(element('p',warning,'pack-warning'));
}
if(output)window.chrome?.webview?.addEventListener('message',e=>{
  if(e.data?.type==='packInspection')draw(e.data);
});

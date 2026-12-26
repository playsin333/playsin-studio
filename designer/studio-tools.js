// Dota-only builds keep the application settings column.
export function bindStudioTools(){
  const bridge=globalThis.chrome?.webview;
  if(!bridge)return;
  const settings=document.querySelector('[data-content=settings]');
  function panel(title,description,label,id){
    const box=document.createElement('section'),h=document.createElement('h2'),note=document.createElement('small');
    const actions=document.createElement('div'),button=document.createElement('button'),status=document.createElement('output');
    box.className='appCard settings-tile';
    h.textContent=title;note.textContent=description;
    actions.className='panel-actions';actions.style.marginTop='14px';
    button.id=id;button.type='button';button.textContent=label;
    status.setAttribute('role','status');
    status.style.cssText='display:block;overflow-wrap:anywhere;margin-top:8px;line-height:1.45;font-size:13px';
    actions.append(button);box.append(h,note,actions,status);
    return {box,button,status};
  }
  const report=panel('Диагностика','Версии Studio и игр, состояние пакета Dota 2, Workshop Tools и файлов CS2. Без путей, имён, Steam ID и журналов. Файл остаётся на компьютере.','Сохранить отчёт','studioDiagnostics');
  function place(){
    const common=document.getElementById('applicationPrefs');
    const group=common||settings.querySelector('.settings-group:last-child');
    if(group){report.box.style.gridColumn='1 / -1';group.append(report.box)}
    return !!common;
  }
  if(!place()&&document.querySelector('script[src="cs2/editor.js"]')){
    const observer=new MutationObserver(()=>{if(document.getElementById('applicationPrefs')){observer.disconnect();place()}});
    observer.observe(settings,{childList:true});
  }
  report.button.onclick=()=>{
    report.button.disabled=true;report.status.textContent='Подготовка отчёта…';
    bridge.postMessage('studioDiagnostics');
  };
  bridge.addEventListener('message',({data})=>{
    if(data?.type==='studioDiagnostics'){
      report.button.disabled=false;
      report.status.textContent=data.result==='saved'?'Отчёт сохранён.':data.result==='cancel'?'Сохранение отменено.':'Не удалось сохранить отчёт. Выберите другую папку.';
    }
  });
}

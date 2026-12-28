// The native bridge sends state="running" together with the underlying slot.
export function menuSlot(reply){
  return reply.state==='disabled'?'disabled':reply.slot||reply.state||'unknown';
}

export function menuBlock(state,slot){
  if(slot==='disabled')return 'Пакет pak02 отключён. Включите его в разделе «Мои моды».';
  if(state==='running')return 'Закройте Dota 2 перед установкой.';
  if(slot==='occupied')return 'Слот pak02 занят другим или изменённым файлом.';
  return '';
}

export function modsLink(anchor,slot='pak02'){
  const button=document.createElement('button');
  button.type='button';
  button.textContent='Мои моды';
  button.dataset.modsLink=slot;
  button.title='Открыть управление пакетом '+slot;
  button.hidden=true;
  button.onclick=()=>document.querySelector('.sections [data-page="mods"]')?.click();
  anchor.after(button);
  return button;
}

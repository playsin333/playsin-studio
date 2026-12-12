export const musicAvailable=Boolean(globalThis.playsinMusicAddress);
let side=globalThis.playsinMusicSide||'off';
const bridge=globalThis.chrome?.webview;
export const musicSide=()=>side;
export const musicEnabled=()=>musicAvailable&&side!=='off';
export function setMusicSide(value){
  if(musicAvailable&&['right','left','off'].includes(value))bridge?.postMessage('musicSide:'+value);
}
let nextProbe=0;
function probe(){
  const tile=document.getElementById('musicSourceTile');
  if(document.hidden||Date.now()<nextProbe||!tile?.getClientRects().length)return;
  nextProbe=Date.now()+2500;
  bridge.postMessage('musicStatus');
}
function showStatus(data){
  if(data.state==='busy')return;
  const tile=document.getElementById('musicSourceTile');
  if(!tile)return;
  let message=document.getElementById('musicPlayback');
  if(!message){
    message=document.createElement('output');
    message.id='musicPlayback';
    message.style.overflowWrap='anywhere';
    tile.querySelector('h2')?.after(message);
  }
  const name=[data.title,data.artist].filter(Boolean).join(' · ');
  const text=data.state==='error'?'Windows не передаёт данные плеера.':
    name?(data.state==='paused'?'Пауза · ':'Сейчас играет · ')+name:
    'Нет активного трека. Включите музыку или выберите другой источник.';
  if(message.textContent!==text)message.textContent=text;
}
bridge?.addEventListener('message',({data})=>{
  if(data?.type==='musicStatus'){showStatus(data);return;}
  if(data?.type==='musicSources'&&musicAvailable){nextProbe=0;probe();return;}
  if(data?.type!=='musicPlacement'||side===data.side)return;
  side=data.side;
  document.dispatchEvent(new Event('studio-music-change'));
});
if(musicAvailable&&bridge){
  bridge.postMessage('musicPlacement');
  setInterval(probe,1500);
  document.addEventListener('visibilitychange',probe);
}else if(bridge&&globalThis.document){
  const warning=document.createElement('p');
  warning.id='musicServiceWarning';
  warning.setAttribute('role','alert');
  warning.textContent='Музыка и обновление статистики в игре недоступны. Если открыта другая версия Studio, выберите «Выход» в её меню в трее. Затем перезапустите эту версию и соберите проект заново.';
  document.querySelector('[data-content="widgets"] .section-intro')?.after(warning);
}

export const musicAvailable=Boolean(globalThis.playsinMusicAddress);
let side=globalThis.playsinMusicSide||'off';
export const musicSide=()=>side;
export const musicEnabled=()=>musicAvailable&&side!=='off';
export function setMusicSide(value){
  if(musicAvailable)globalThis.chrome.webview.postMessage('musicSide:'+value);
}
globalThis.chrome?.webview?.addEventListener('message',({data})=>{
  if(data.type!=='musicPlacement'||side===data.side)return;
  side=data.side;
  document.dispatchEvent(new Event('studio-music-change'));
});
if(musicAvailable)globalThis.chrome.webview.postMessage('musicPlacement');

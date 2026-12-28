import {defaultLobbyScene} from './lobby-layers.js';
import {createSkinPainter,buildPanelSurface} from './panel-editor.js';
const key='compare:lastApplied';
const slots=['normal','win','loss'];
const $=id=>document.getElementById(id);
let pending;
// Record the package preview only after the native installer confirms the same job.
export function stageComparison(token,scene,slot,features,live){
  const scenes={};
  if(features.includeLobby!==false){
    scenes[slot]=scene;
    for(const entry of live?.scenes||[])if(slots.includes(entry.slot)&&!scenes[entry.slot])scenes[entry.slot]=entry.state;
  }
  const {clock,widgets,quietLobby,backgroundDim,backgroundBrightness,backgroundMono,backgroundDesaturation,dashboardBackground}=features;
  pending={token,record:structuredClone({scenes,features:{clock,widgets,quietLobby,backgroundDim,backgroundBrightness,backgroundMono,backgroundDesaturation,dashboardBackground},time:Date.now()})};
}
export function takeComparison(reply){
  if(reply?.type!=='projectInstall'||!pending||pending.token!==reply.token)return;
  const job=pending;pending=null;
  if(reply.state==='installed')return job.record;
}
export function bindComparison({storage,paintScene,project,features,release}){
  const dialog=$('compareDialog'),slot=$('compareSlot'),before=$('compareBefore'),after=$('compareAfter');
  const paintBefore=createSkinPainter();
  let applied=null;
  window.chrome?.webview?.addEventListener('message',e=>{
    const record=takeComparison(e.data);
    if(record)storage('readwrite',s=>s.put(record,key)).catch(()=>{$('compareHome').title='Сравнение с прошлой сборкой недоступно.'});
  });
  function render(){
    const scene=slot.value,prior=applied?.scenes?.[scene];
    $('compareLabel').textContent=prior?'Последнее применение · '+new Date(applied.time).toLocaleDateString('ru-RU'):'Начальная сцена Studio';
    $('compareInfo').textContent=prior?'Слева сохранённый вид сцены в момент применения проекта. Смена пакета вручную здесь не отражается.':'Для этой сцены ещё нет снимка применения. Слева показана исходная раскладка Studio.';
    paintScene(prior?applied:{scenes:{[scene]:defaultLobbyScene()},features:{}},before,scene,paintBefore);
    paintScene({scenes:project,features},after,scene);
  }
  $('compareHome').onclick=async()=>{
    applied=await storage('readonly',s=>s.get(key)).catch(()=>null);
    slot.replaceChildren(...Array.from($('scene').options,o=>new Option(o.text,o.value)));
    slot.value=$('scene').value;render();dialog.showModal();
  };
  slot.onchange=render;$('compareClose').onclick=()=>dialog.close();
  dialog.onclose=()=>{
    for(const id of ['nav','guild','play'])paintBefore(buildPanelSurface(id,'div'),{});
    before.replaceChildren();after.replaceChildren();release();applied=null;
  };
}

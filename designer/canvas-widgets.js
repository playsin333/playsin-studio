import {arrangement,widgetConfig,widgetSpecs} from './widgets.js';

export const widgetKey=id=>typeof id==='string'&&id.startsWith('widget:')&&Object.hasOwn(widgetSpecs,id.slice(7))?id.slice(7):null;
export function canvasWidgetRect(settings,scene,id){return arrangement(widgetConfig(settings),scene,widgetKey(id))}
export function setCanvasWidgetPosition(settings,scene,key,x,y){
  const layouts=(settings.widgets??={}).layouts??={},row=layouts[scene]??={};
  row[key]={...row[key],x,y};
}
export function snapshotWidgetPosition(settings,scene,key){
  const r=settings.widgets?.layouts?.[scene]?.[key];return {key,x:r?.x,y:r?.y};
}
export function restoreWidgetPosition(settings,scene,old){
  const r=settings.widgets?.layouts?.[scene]?.[old.key];if(!r)return;
  for(const prop of ['x','y']){
    if(old[prop]===undefined)delete r[prop];else r[prop]=old[prop];
  }
}
export function widgetProperties(pane,heading,key,r,move){
  heading.textContent=widgetSpecs[key][0];
  const text=document.createElement('p');text.className='layer-scope';
  text.textContent='Перетащите виджет или задайте координаты. «По умолчанию» уберёт его из этой сцены.';pane.append(text);
  const fields=document.createElement('div');fields.className='insfields';pane.append(fields);
  for(const [axis,max] of [['x',1920-r.w],['y',1080-r.h]]){
    const label=document.createElement('label'),input=document.createElement('input');
    label.textContent=axis.toUpperCase()+', px';input.type='number';input.id=axis;input.min=0;input.max=max;input.step=1;input.value=r[axis];
    input.onchange=()=>{if(!Number.isFinite(input.valueAsNumber)){input.value=r[axis];return}move({...r,[axis]:input.valueAsNumber})};
    label.append(input);fields.append(label);
  }
  const center=document.createElement('button');center.type='button';center.textContent='По центру';
  center.onclick=()=>move({...r,x:(1920-r.w)/2,y:(1080-r.h)/2});pane.append(center);
  const configure=document.createElement('button');configure.type='button';configure.id='canvasWidgetProperties';
  configure.textContent=key==='lastRanked'?'Композиция матча…':'Настроить виджет…';
  configure.onclick=()=>{
    document.dispatchEvent(new CustomEvent('studio-select-widget',{detail:key}));
    if(key==='lastRanked')document.getElementById('lobbyEditMatch').click();
    else document.getElementById('lobbyEditWidgets').click();
  };
  pane.append(configure);
}

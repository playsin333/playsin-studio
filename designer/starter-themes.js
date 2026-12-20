import {defaultLobbyScene} from './lobby-layers.js';
import {presetNames} from './lobby-presets.js';

// Positions are in logical Panorama pixels. The collection uses the same
// component picker, backup and undo as a theme imported from another project.
const templates=[
  ['tide','Лунный пруд, часы и дата','ice',
    {clock:[440,178,1.58],date:[435,274,1.06]}],
  ['cinder','Искры, время в лобби и пять последних матчей','copper',
    {timer:[436,181,1.16],lastFive:[436,261,1]}],
  ['torii','Часы и дата на фоне туманного леса','ivory',
    {clock:[848,125,1.4],date:[836,212,1]}]
];
export function starterThemes(){
  return templates.map(([preset,description,colour,positions])=>{
    const title=presetNames[preset];
    const scenes={},widgets={layouts:{},colour,longDate:true};
    const features={widgets};
    for(const slot of ['normal','win','loss']){
      scenes[slot]={...defaultLobbyScene(),preset};
      // The new compositions use the right edge. Layout is a separately
      // selectable part of the theme so existing card layouts can be retained.
      if(preset==='tide'||preset==='cinder')for(const card of scenes[slot].cards)card.visible=false;
      const layout=widgets.layouts[slot]={};
      for(const [key,[x,y,scale]] of Object.entries(positions)){
        if(key==='clock')features.clock=true;else widgets[key]=true;
        layout[key]={x,y,scale,colour,visible:true};
      }
    }
    return {title,description,preset,data:{features,scenes}};
  });
}

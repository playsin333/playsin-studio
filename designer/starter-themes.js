import {defaultLobbyScene} from './lobby-layers.js';

// Positions are in logical Panorama pixels. The collection uses the same
// component picker, backup and undo as a theme imported from another project.
const templates=[
  ['torii','Тории','Часы и дата на фоне туманного леса','ivory',
    {clock:[848,125,1.4],date:[836,212,1]}],
  ['aurora','Полярная ночь','Последний матч, пять исходов и серия','ice',
    {lastRanked:[444,140,1],lastFive:[444,356,1],resultStreak:[444,456,1]}],
  ['sunset','Медный закат','Итоги дня, любимый герой и статистика за неделю','copper',
    {todayBalance:[460,135,1],todayHero:[460,232,1],week:[460,334,1]}]
];
export function starterThemes(){
  return templates.map(([preset,title,description,colour,positions])=>{
    const scenes={},widgets={layouts:{},colour,longDate:true};
    const features={widgets};
    for(const slot of ['normal','win','loss']){
      scenes[slot]={...defaultLobbyScene(),preset};
      const layout=widgets.layouts[slot]={};
      for(const [key,[x,y,scale]] of Object.entries(positions)){
        if(key==='clock')features.clock=true;else widgets[key]=true;
        layout[key]={x,y,scale,colour,visible:true};
      }
    }
    return {title,description,preset,data:{features,scenes}};
  });
}

import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const script=await readFile(new URL('live_scenes.js',import.meta.url),'utf8');
const rules=[
  {index:1,hero:'nevermore',outcome:'win',target:1,time:{start:'23:00',end:'05:00'}},
  {index:3,hero:'',outcome:'win',target:2},
  {index:4,hero:'',outcome:'any',target:1,time:{start:'10:02'}}
];
let hour=22,minute=59,match=null,step;
const messages=[],movies=[],classes=new Set(),attributes=new Map();
const movie={SetMovie:path=>movies.push(path),Play(){}};
const page={IsValid:()=>true,FindChildTraverse:()=>movie,GetParent:()=>null,
  GetAttributeInt:(key,fallback)=>attributes.get(key)??fallback,SetAttributeInt:(key,v)=>attributes.set(key,v),
  SetHasClass:(name,present)=>present?classes.add(name):classes.delete(name)};
const config={rules,scenes:['lobby','scene_1','scene_2'].map(movie=>({movie,title:movie,widgets:{items:[]}}))};
runInNewContext(script.replace('/*LIVE_CONFIG*/null',JSON.stringify(config)),{
  $:{GetContextPanel:()=>page,Schedule:(_,fn)=>{step=fn},Msg:m=>messages.push(m)},
  Date:class {getHours(){return hour} getMinutes(){return minute}},
  studioWidgetClock(){},studioLastPlayedMatch:()=>match
});
function tick(h,m,data,target,rule){
  hour=h;minute=m;match=data;step();
  assert.deepEqual([...classes],['DotaStudioScene'+target]);
  assert.equal(attributes.get('dota_studio_active_rule'),rule);
}
const sf={hero:'nevermore',outcome:'win'};
tick(22,59,null,0,0);assert.equal(movies.length,0);
tick(22,59,sf,2,3);tick(23,0,sf,1,1);
tick(0,0,sf,1,1);tick(4,59,sf,1,1);assert.equal(movies.length,2);
tick(5,0,sf,2,3);tick(5,0,{hero:'nevermore',outcome:'loss'},0,0);
tick(10,2,null,1,4);tick(10,3,null,0,0);tick(23,0,{hero:'invoker',outcome:'win'},2,3);
assert.equal(messages.length,8);
console.log('OK · смена фильма, отсутствие данных, приоритет, минута, полночь и конец интервала');

// A pinned background must keep playing while the underlying scene changes.
const controls=new Map();classes.clear();attributes.clear();movies.length=0;
const createPanel=(type,parent,id)=>{
  const panel={visible:true,AddClass(){},SetHasClass(){},SetPanelEvent(event,callback){this[event]=callback}};
  if(id)controls.set(id,panel);
  return panel;
};
config.buttons=[1,2];
runInNewContext(script.replace('/*LIVE_CONFIG*/null',JSON.stringify(config)),{
  $:{GetContextPanel:()=>page,CreatePanel:createPanel,Schedule:(_,fn)=>{step=fn},Msg(){}},
  Date:class {getHours(){return hour} getMinutes(){return minute}},studioWidgetClock(){},studioLastPlayedMatch:()=>match
});
tick(12,0,null,0,0);
controls.get('PlaysinBackgroundToggle').onactivate();
assert.equal(controls.get('PlaysinBackgroundMenu').visible,true);
controls.get('PlaysinBackground1').onactivate();
assert.equal(controls.get('PlaysinBackgroundMenu').visible,false);
assert(movies.at(-1).endsWith('scene_1.webm'));
tick(12,1,sf,2,3);assert.equal(movies.length,1);
controls.get('PlaysinBackgroundAuto').onactivate();
assert(movies.at(-1).endsWith('scene_2.webm'));
console.log('OK · закрепление фона, независимость раскладки и возврат к текущему правилу');

const matchScript=await readFile(new URL('live_match.js',import.meta.url),'utf8');
let state=10,winner=0,playerId=0,owner=0,watching=false,map='maps/dota.vpk';
const cache={};
const home={GetParent:()=>null,GetAttributeString:(key,defaultValue)=>cache[key]??defaultValue,SetAttributeString:(key,v)=>{cache[key]=v}};
const readMatch=runInNewContext(matchScript+';studioLastPlayedMatch',{
  $:{GetContextPanel:()=>home},DOTA_GameState:{DOTA_GAMERULES_STATE_POST_GAME:11},
  Game:{GetState:()=>state,GetGameWinner:()=>winner,GetMapInfo:()=>({map_name:map}),
    GetLocalPlayerInfo:()=>({player_id:playerId,player_team_id:2,player_selected_hero:'npc_dota_hero_invoker'})},
  Players:{GetLocalPlayer:()=>playerId,IsValidPlayerID:id=>id===0,IsSpectator:()=>watching,IsLocalPlayerLiveSpectating:()=>false,
    IsLocalPlayerInPerspectiveCamera:()=>false,GetTeam:()=>2,GetPlayerHeroEntityIndex:()=>20},
  Entities:{IsValidEntity:()=>true,IsHero:()=>true,GetPlayerOwnerID:()=>owner,GetUnitName:()=>'npc_dota_hero_invoker'}
});
assert.equal(readMatch(),null);
state=11;assert.equal(readMatch(),null);
winner=2;assert.deepEqual({...readMatch()},{hero:'invoker',outcome:'win'});
winner=3;playerId=-1;assert.equal(readMatch().outcome,'win');
playerId=0;watching=true;assert.equal(readMatch().outcome,'win');
watching=false;owner=2;assert.equal(readMatch().outcome,'win');
owner=0;map='maps/unrelated.vpk';assert.equal(readMatch().outcome,'win');
map='maps/hero_demo_main.vpk';assert.equal(readMatch().outcome,'loss');
state=0;winner=0;assert.deepEqual({...readMatch()},{hero:'invoker',outcome:'loss'});
console.log('OK · собственный герой, объявленный победитель, зритель, другая карта, сохранение результата после выхода');

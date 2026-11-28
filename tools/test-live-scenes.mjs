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
let homeVisible=true,typing=false;
page.BHasClass=cls=>cls==='PageVisible'&&homeVisible;
page.BHasDescendantKeyFocus=()=>typing;
page.GetChildCount=()=>1;
page.GetChild=()=>({paneltype:'TextEntry',BHasKeyFocus:()=>true});
const createPanel=(type,parent,id)=>{
  const panel={id,type,children:[],options:[],classes:new Set(),BHasClass(cls){return this.classes.has(cls)},AccessDropDownMenu(){return this.popup},SetFocus(){this.focused=true},AddClass(name){this.classes.add(name)},
    SetHasClass(name,state){if(state)this.classes.add(name);else this.classes.delete(name)},
    AddOption(option){this.options.push(option)},SetSelectedIndex(index){this.index=index},
    GetSelected(){return this.options[this.index]},SetPanelEvent(event,callback){this[event]=callback}};
  if(parent.children)parent.children.push(panel);
  if(id)controls.set(id,panel);
  return panel;
};
config.buttons=[1,2];
const bindings=new Map(),activations=[];
function loadPicker(settings){
  bindings.clear();
  runInNewContext(script.replace('/*LIVE_CONFIG*/null',JSON.stringify(settings)),{
    $:{GetContextPanel:()=>page,CreatePanel:createPanel,Schedule:(_,fn)=>{step=fn},Msg(){},
      RegisterKeyBind:(scope,key,fn)=>bindings.set(scope+'#'+key,fn),
      DispatchEvent:(...args)=>activations.push(args)},
    Date:class {getHours(){return hour} getMinutes(){return minute}},studioWidgetClock(){},studioLastPlayedMatch:()=>match
  });
  step();
  return controls.get('PlaysinBackgroundToggle');
}
hour=12;minute=0;match=null;
let toggle=loadPicker(config);
assert.equal(toggle.type,'DropDown');
assert.equal(toggle.index,0);
assert(!toggle.classes.has('PlaysinPickerHidden'));
assert.equal(bindings.size,1);
const f8=bindings.get('dota_dashboard#key_f8');
homeVisible=false;f8();homeVisible=true;
typing=true;f8();typing=false;
assert.equal(activations.length,0);
f8();assert.deepEqual(activations.pop(),['Activated',toggle,'keyboard']);
toggle.popup={type:'DropDownMenu'};toggle.AddClass('DropDownMenuVisible');
f8();assert.deepEqual(activations.pop(),['Cancelled',toggle.popup,'keyboard']);
assert(toggle.focused);
// Mouse rows apply directly. Decorative labels may not steal hit tests.
const row=toggle.options[1];
assert.equal(row.type,'Button');assert.equal(row.hittest,true);assert.equal(row.hittestchildren,false);
assert(row.children.every(label=>label.hittest===false));
row.onactivate();assert.equal(toggle.index,1);
assert.equal(attributes.get('playsin_manual_background'),0);
assert.deepEqual(activations.pop(),['Cancelled',toggle.popup,'mouse']);
toggle.SetHasClass('DropDownMenuVisible',false);
assert(movies.at(-1).endsWith('scene_1.webm'));
tick(12,1,sf,2,3);assert.equal(movies.length,1);
toggle.SetSelectedIndex(0);toggle.oninputsubmit();
assert(movies.at(-1).endsWith('scene_2.webm'));
// If a native selector commits without inputsubmit, the next tick reconciles it.
toggle.SetSelectedIndex(2);tick(12,2,sf,2,3);assert.equal(attributes.get('playsin_manual_background'),1);
toggle=loadPicker({...config,pickerHidden:true,pickerKey:'G'});
assert(toggle.classes.has('PlaysinPickerHidden'));
assert.deepEqual([...bindings.keys()],['dota_dashboard#key_g']);
toggle=loadPicker({...config,pickerKey:''});
assert.equal(bindings.size,0);
assert.equal(toggle.options.length,3);
console.log('OK · выбор фона, F8, другая клавиша, отключение, скрытый режим, ввод текста и уход из лобби');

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

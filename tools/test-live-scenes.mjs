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
let focused=null;
const focusQueue=[];
page.BHasClass=cls=>cls==='PageVisible'&&homeVisible;
page.BHasDescendantKeyFocus=()=>typing;
page.GetChildCount=()=>1;
page.GetChild=()=>({paneltype:'TextEntry',BHasKeyFocus:()=>true});
const createPanel=(type,parent,id)=>{
  const panel={id,type,parent,children:[],style:{},classes:new Set(),
    actualuiscale_x:0.5,actualuiscale_y:0.5,actuallayoutwidth:960,actuallayoutheight:540,
    GetPositionWithinWindow(){return this.position??{x:0,y:0}},
    IsValid(){return true},SetAcceptsFocus(value){this.acceptsFocus=value},
    SetFocus(){const prev=focused;focused=this;if(prev!==this)prev?.onblur?.()},
    BHasDescendantKeyFocus(){for(let p=focused?.parent;p;p=p.parent)if(p===this)return true;return false},
    BHasClass(cls){return this.classes.has(cls)},AddClass(name){this.classes.add(name)},
    SetHasClass(name,state){if(state)this.classes.add(name);else this.classes.delete(name)},
    SetImage(url){this.image=url},
    SetPanelEvent(event,callback){this[event]=callback}};
  if(parent.children)parent.children.push(panel);
  if(id)controls.set(id,panel);
  return panel;
};
config.buttons=[1,2];
const bindings=new Map();
function loadPicker(settings){
  bindings.clear();
  focusQueue.length=0;focused=null;
  let started=false;
  runInNewContext(script.replace('/*LIVE_CONFIG*/null',JSON.stringify(settings)),{
    $:{GetContextPanel:()=>page,CreatePanel:createPanel,Schedule:(delay,fn)=>{
      if(started&&delay===0)focusQueue.push(fn);else step=fn;
    },Msg(){},
      RegisterKeyBind:(scope,key,fn)=>bindings.set(scope+'#'+key,fn)},
    Date:class extends Date {getHours(){return hour} getMinutes(){return minute}},studioWidgetClock(){},studioLastPlayedMatch:()=>match
  });
  step();started=true;
  return controls.get('PlaysinBackgroundToggle');
}
hour=12;minute=0;match=null;
let toggle=loadPicker(config);
assert.equal(toggle.type,'Button');
assert.equal(toggle.children[0].text,'Фон · Авто');
assert(!toggle.classes.has('PlaysinPickerHidden'));
assert.equal(bindings.size,1);
const f8=bindings.get('dota_dashboard#key_f8');
const overlay=controls.get('PlaysinPickerOverlay'), menu=controls.get('PlaysinBackgroundMenu');
const backdrop=controls.get('PlaysinPickerDismiss'), row=controls.get('PlaysinOption1');
assert.equal(overlay.parent,page);
assert.deepEqual(overlay.children,[backdrop,menu]);
assert(!overlay.hittest);assert(!overlay.hittestchildren);
homeVisible=false;f8();homeVisible=true;
typing=true;f8();typing=false;
assert(!menu.visible);
toggle.position={x:913,y:502};toggle.actuallayoutheight=18;
f8();
assert(menu.visible&&backdrop.visible&&overlay.hittestchildren);
assert(toggle.BHasClass('PlaysinPickerOpen'));
assert.equal(menu.style.position,'1672px 908px 0px');
assert.equal(focused,controls.get('PlaysinOption0'));
focused.onmoveup();assert.equal(focused,controls.get('PlaysinOption2'));
focused.onmovedown();assert.equal(focused,controls.get('PlaysinOption0'));
while(focusQueue.length)focusQueue.shift()();
assert(menu.visible);
focused.oncancel();assert.equal(focused,toggle);assert(!menu.visible);
f8();
f8();assert(!menu.visible&&!backdrop.visible&&!overlay.hittestchildren);
row.onactivate();assert(!attributes.has('playsin_manual_background'));
toggle.position={x:100,y:103};toggle.onactivate();
assert.equal(menu.style.position,'200px 242px 0px');
assert.equal(row.type,'Button');assert.equal(row.hittest,true);assert.equal(row.hittestchildren,false);
assert(row.children.every(label=>label.hittest===false));
row.onactivate();
assert.equal(attributes.get('playsin_manual_background'),0);
assert.equal(toggle.children[0].text,'Фон · 1');
assert(!menu.visible&&!backdrop.visible&&!overlay.hittestchildren);
assert(movies.at(-1).endsWith('scene_1.webm'));
tick(12,1,sf,2,3);assert.equal(movies.length,1);
toggle.onactivate();assert(row.BHasClass('PlaysinSelected'));
assert(row.acceptsFocus);assert.equal(focused,row);
const chat=createPanel('TextEntry',page,'Chat');
chat.SetFocus();while(focusQueue.length)focusQueue.shift()();
assert(!menu.visible);assert.equal(focused,chat);
toggle.onactivate();
backdrop.onactivate();assert(!menu.visible);assert.equal(attributes.get('playsin_manual_background'),0);
toggle.onactivate();controls.get('PlaysinOption0').onactivate();
assert(movies.at(-1).endsWith('scene_2.webm'));
toggle.onactivate();homeVisible=false;tick(12,2,sf,2,3);homeVisible=true;
assert(!menu.visible&&!overlay.hittestchildren);
toggle.onactivate();controls.get('PlaysinOption2').onactivate();assert.equal(attributes.get('playsin_manual_background'),1);
toggle=loadPicker({...config,pickerHidden:true,pickerKey:'G'});
assert(toggle.classes.has('PlaysinPickerHidden'));assert.equal(toggle.children[0].text,'Фон · 2');
assert.deepEqual([...bindings.keys()],['dota_dashboard#key_g']);
toggle=loadPicker({...config,pickerKey:''});
assert.equal(bindings.size,0);
assert.equal(controls.get('PlaysinBackgroundMenu').children.length,3);
console.log('OK · слой над карточками, кнопки, выбор и возврат в авто, F8, скрытый режим, позиция и закрытие');

movie.GetParent=()=>page;
page.MoveChildAfter=(layer,node)=>assert.equal(node,movie);
const musicAddress='http://127.0.0.1:48230/test/';
toggle=loadPicker({...config,musicAddress});
toggle.onactivate();
const musicOption=controls.get('PlaysinOption9');
assert.equal(musicOption.children[0].text,'9. Сейчас играет');
musicOption.onactivate();
assert.equal(toggle.children[0].text,'Фон · 9');
assert.equal(controls.get('PlaysinMusicBackground').visible,true);
assert.equal(controls.get('PlaysinMusicWidget').visible,false);
assert(classes.has('PlaysinMusicHome'));
toggle.onactivate();
assert.equal(focused,musicOption);
controls.get('PlaysinOption0').onactivate();
assert.equal(controls.get('PlaysinMusicBackground').visible,false);
assert.equal(toggle.children[0].text,'Фон · Авто');
console.log('OK · девятый музыкальный фон, фокус при неполном списке и возврат в авто');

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

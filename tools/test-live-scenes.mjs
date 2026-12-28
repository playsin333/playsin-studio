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
  GetAttributeString:(key,fallback)=>attributes.get(key)??fallback,SetAttributeString:(key,v)=>attributes.set(key,v),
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
let focused=null,scrolled=null,now=1000000000000;
const focusQueue=[],fadeQueue=[];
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
    ScrollParentToMakePanelFit(){scrolled=this},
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
function loadPicker(settings,random=()=>0){
  bindings.clear();controls.clear();
  focusQueue.length=0;focused=scrolled=null;
  let started=false;
  runInNewContext(script.replace('/*LIVE_CONFIG*/null',JSON.stringify(settings)),{
    $:{GetContextPanel:()=>page,CreatePanel:createPanel,Schedule:(delay,fn)=>{
      if(delay===.26)fadeQueue.push(fn);
      else if(delay===0&&started)focusQueue.push(fn);
      else if(delay===0||delay===1)step=fn; // ignore the independent music polling callbacks
    },Msg(message){if(message.startsWith('[Dota Studio] ')&&!message.startsWith('[Dota Studio] scene='))assert.fail(message)},
      RegisterKeyBind:(scope,key,fn)=>bindings.set(scope+'#'+key,fn)},
    Math:Object.assign(Object.create(Math),{random}),
    Date:class extends Date {static now(){return now} getHours(){return hour} getMinutes(){return minute}},
    studioWidgetClock(){},studioLastPlayedMatch:()=>match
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
row.onactivate();assert(!attributes.has('playsin_background_key'));
toggle.position={x:100,y:103};toggle.onactivate();
assert.equal(menu.style.position,'200px 242px 0px');
assert.equal(row.type,'Button');assert.equal(row.hittest,true);assert.equal(row.hittestchildren,false);
assert(row.children.every(label=>label.hittest===false));
row.onactivate();
assert.equal(attributes.get('playsin_background_key'),'target:1');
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
backdrop.onactivate();assert(!menu.visible);assert.equal(attributes.get('playsin_background_key'),'target:1');
toggle.onactivate();controls.get('PlaysinOption0').onactivate();
assert(movies.at(-1).endsWith('scene_2.webm'));
toggle.onactivate();homeVisible=false;tick(12,2,sf,2,3);homeVisible=true;
assert(!menu.visible&&!overlay.hittestchildren);
toggle.onactivate();controls.get('PlaysinOption2').onactivate();assert.equal(attributes.get('playsin_background_key'),'target:2');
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
const musicOption=controls.get('PlaysinOptionMusic');
assert.equal(musicOption.children[0].text,'Сейчас играет');
musicOption.onactivate();
assert.equal(toggle.children[0].text,'Музыка');
assert.equal(controls.get('PlaysinMusicBackground').visible,true);
assert.equal(controls.get('PlaysinMusicWidget').visible,false);
assert(classes.has('PlaysinMusicHome'));
toggle.onactivate();
assert.equal(focused,musicOption);
controls.get('PlaysinOption0').onactivate();
assert.equal(controls.get('PlaysinMusicBackground').visible,false);
assert.equal(toggle.children[0].text,'Фон · Авто');
console.log('OK · музыка вне нумерации, фокус при неполном списке и возврат в авто');

// Recreating a page retains only the dashboard attributes, not its controls.
const backgrounds=Array.from({length:20},(_,i)=>i+1);
const scenes=[config.scenes[0],...backgrounds.map(i=>({
  key:'scene:'+i,title:'Фон '+i,movie:'scene_'+i,widgets:{items:[]}
}))];
const gallery={rules:[],buttons:backgrounds,scenes,musicAddress};
const caption=()=>controls.get('PlaysinBackgroundToggle').children[0].text;
const openMenu=()=>controls.get('PlaysinBackgroundToggle').onactivate();
function choose(n){openMenu();controls.get('PlaysinOption'+n).onactivate()}
function playing(){return movies.at(-1)?.split('/').pop().replace('.webm','')||'lobby'}
function advance(ms){now+=ms;step()}
function restart(){
  attributes.clear();classes.clear();movies.length=0;match=null;hour=12;minute=0;
}
restart();
loadPicker(gallery).actuallayoutheight=18;
openMenu();
const largeMenu=controls.get('PlaysinBackgroundMenu');
assert.equal(largeMenu.children.length,22);
assert.equal(largeMenu.style.height,'256px');
assert.equal(largeMenu.style.overflow,'squish scroll');
assert.equal(largeMenu.children[9].children[0].text,'9. Фон 9');
focused.onmoveup();assert.equal(focused.id,'PlaysinOptionMusic');
focused.onmoveup();assert.equal(focused.id,'PlaysinOption20');assert.equal(scrolled,focused);
focused.onactivate();assert.equal(playing(),'scene_20');
for(const i of backgrounds){
  choose(i);assert.equal(playing(),'scene_'+i);assert.equal(caption(),'Фон · '+i);
}
assert.equal(attributes.get('playsin_background_key'),'scene:20');
loadPicker({...gallery,buttons:[20,9]});assert.equal(caption(),'Фон · 1');
assert.equal(playing(),'scene_20');
loadPicker({...gallery,buttons:[9]});
assert.equal(caption(),'Фон · Авто');assert.equal(attributes.get('playsin_background_key'),'auto');
loadPicker({...gallery,musicBackground:false});
assert(!controls.has('PlaysinOptionMusic'));
choose(9);assert.equal(playing(),'scene_9');
assert.equal(controls.get('PlaysinMusicBackground').visible,false);
loadPicker({...gallery,buttons:[]});assert(!controls.has('PlaysinBackgroundToggle'));
loadPicker(gallery);assert.equal(caption(),'Фон · Авто');
restart();
const shared={...gallery,dashboardBackground:true,backdropContrast:true};
loadPicker(shared);choose(20);assert(classes.has('PlaysinBackdrop_scene_20'));
loadPicker({...shared,buttons:[20,9]});assert.equal(movies.length,1);
loadPicker({...shared,buttons:[9]});assert.equal(playing(),'lobby');
assert(!classes.has('PlaysinBackdrop_scene_20'));assert(classes.has('PlaysinBackdrop_lobby'));
restart();attributes.set('playsin_manual_background',8);
loadPicker(gallery);assert.equal(caption(),'Музыка');
loadPicker({...gallery,musicBackground:false});assert.equal(caption(),'Фон · Авто');
assert(!classes.has('PlaysinMusicHome'));
restart();attributes.set('playsin_manual_background',1);
loadPicker(config);assert.equal(caption(),'Фон · 2');
console.log('OK · 20 номеров, прокрутка, музыка, перенос старого выбора, перестановка и удаление');

const fiveMinutes=300000;
const rotation={rules,scenes,buttons:[1,2,3],rotationMinutes:5};
for(const minutes of [5,10,15,30]){
  restart();loadPicker({...rotation,rotationMinutes:minutes});
  assert.equal(playing(),'scene_1');assert.equal(caption(),'Авто · 1');
  advance(minutes*60000-1);assert.equal(playing(),'scene_1');
  advance(1);assert.equal(playing(),'scene_2');assert.equal(caption(),'Авто · 2');
}
for(const minutes of [0,-1,1,7,'5',null]){
  restart();loadPicker({...rotation,rotationMinutes:minutes});
  advance(60*60000);assert.equal(movies.length,0);assert.equal(caption(),'Фон · Авто');
}
restart();loadPicker(rotation);
advance(fiveMinutes/2);loadPicker(rotation);
advance(fiveMinutes/2);assert.equal(playing(),'scene_2');
choose(3);advance(fiveMinutes*3);assert.equal(playing(),'scene_3');
loadPicker(rotation);assert.equal(caption(),'Фон · 3');
choose(0);assert.equal(playing(),'scene_2');
advance(fiveMinutes-1);assert.equal(playing(),'scene_2');
advance(1);assert.equal(playing(),'scene_3');
match=sf;advance(1000);assert.equal(playing(),'scene_2');assert.equal(caption(),'Фон · Авто');
advance(fiveMinutes*2);assert.equal(playing(),'scene_2');
match=null;advance(1000);assert.equal(playing(),'scene_3');
advance(fiveMinutes);assert.equal(playing(),'scene_1');
loadPicker({...rotation,musicAddress});choose('Music');
const beforeMusic=movies.length;
match=sf;advance(fiveMinutes*3);assert.equal(movies.length,beforeMusic);
assert.equal(caption(),'Музыка');assert.equal(attributes.get('dota_studio_active_rule'),3);
match=null;choose(0);assert.equal(caption(),'Авто · 1');
advance(fiveMinutes);assert.equal(playing(),'scene_2');
console.log('OK · интервалы, пауза для ручного выбора, музыки и правил, восстановление таймера');

restart();
const randomOnly={...rotation,rotationMinutes:0,randomOnStart:true};
loadPicker(randomOnly,()=>0.99);assert.equal(playing(),'scene_3');
advance(60*60000);loadPicker(randomOnly,()=>assert.fail('Повтор случайного старта'));
assert.equal(playing(),'scene_3');choose(1);choose(0);assert.equal(playing(),'scene_3');
restart();
const shuffled={...rotation,buttons:[1,2,4,3],scenes:[...scenes],randomOnStart:true,shuffleBackgrounds:true};
shuffled.scenes[4]={...scenes[4],movie:'scene_2'};
const draws=[0.99,0,0,0.5,0.99,0,0,0.99,0];
const draw=()=>draws.shift()??0;
loadPicker(shuffled,draw);
const order=[playing()];
for(let i=1;i<12;i++){
  if(i===2||i===6)loadPicker(shuffled,draw);
  advance(fiveMinutes);order.push(playing());
}
assert.equal(order[0],'scene_3');
for(let i=0;i<order.length;i+=3)assert.deepEqual(order.slice(i,i+3).sort(),['scene_1','scene_2','scene_3']);
for(let i=1;i<order.length;i++)assert.notEqual(order[i-1],order[i]);
restart();loadPicker({...shuffled,buttons:[2,4]});
advance(fiveMinutes);advance(fiveMinutes);assert.equal(movies.length,1);
choose(2);assert.equal(caption(),'Фон · 2');assert.equal(movies.length,1);
restart();loadPicker({...shuffled,buttons:[]});advance(fiveMinutes);assert.equal(movies.length,0);
restart();attributes.set('playsin_background_cycle','{');loadPicker(shuffled);
assert.equal(playing(),'scene_1');
console.log('OK · случайный старт один раз за сеанс, уникальные ролики и отсутствие повторов на стыке циклов');

const details=()=>controls.get('PlaysinOption0').children[0].text;
const timed={...rotation,rotationMinutes:0,rotationSeconds:37,backgroundDurations:{'scene:1':7},visibleOnly:true};
restart();loadPicker(timed);
assert.equal(details(),'Следующий через 00:07');
advance(2000);homeVisible=false;advance(0);advance(600000);
assert.equal(playing(),'scene_1');
loadPicker(timed);homeVisible=true;advance(0);
assert.equal(details(),'Следующий через 00:05');
advance(4999);assert.equal(playing(),'scene_1');advance(1);assert.equal(playing(),'scene_2');
assert.equal(details(),'Следующий через 00:37');
advance(37000);assert.equal(playing(),'scene_3');
restart();loadPicker({...timed,buttons:[2,1],rotationSeconds:7200});
assert.equal(details(),'Следующий через 2:00:00');
advance(7200000);assert.equal(playing(),'scene_1');assert.equal(details(),'Следующий через 00:07');
restart();loadPicker({...timed,buttons:[1]});assert.match(details(),/второй фон/);
restart();loadPicker({...rotation,rotationSeconds:0,afterClip:true,scenes:scenes.map((s,i)=>i===1?{...s,clipMs:2750}:s)});
advance(2749);assert.equal(playing(),'scene_1');advance(1);assert.equal(playing(),'scene_2');
advance(4999);assert.equal(playing(),'scene_2');advance(1);assert.equal(playing(),'scene_3');
restart();loadPicker({...timed,finishLoop:true,scenes:scenes.map(s=>({...s,clipMs:3000}))});
advance(8999);assert.equal(playing(),'scene_1');advance(1);assert.equal(playing(),'scene_2');
assert.equal(details(),'Следующий через 00:39');
const aligned={...rotation,rotationSeconds:7,visibleOnly:true,finishLoop:true,dashboardBackground:true,
  scenes:scenes.map(s=>({...s,clipMs:3000}))};
// At 2 s the timer has 5 s left. The shared player runs on another tab
// until 6 s, so the first complete loop after 11 s ends at 12 s.
restart();loadPicker(aligned);advance(2000);homeVisible=false;advance(0);advance(4000);
loadPicker(aligned);homeVisible=true;advance(0);
assert.equal(details(),'Следующий через 00:06');
advance(5999);assert.equal(playing(),'scene_1');advance(1);assert.equal(playing(),'scene_2');
// Re-pinning the currently playing movie does not restart its player.
restart();loadPicker(aligned);advance(1000);choose(1);advance(3000);choose(0);
assert.equal(details(),'Следующий через 00:08');
advance(7999);assert.equal(playing(),'scene_1');advance(1);assert.equal(playing(),'scene_2');
restart();loadPicker({...aligned,afterClip:true});advance(1000);choose(1);advance(3000);choose(0);
assert.equal(details(),'Следующий через 00:05');
advance(4999);assert.equal(playing(),'scene_1');advance(1);assert.equal(playing(),'scene_2');
// Music pauses the player instead of merely hiding the home page.
movie.Pause=()=>{};
restart();loadPicker({...aligned,musicAddress});advance(1000);choose('Music');advance(2500);choose(0);
assert.equal(details(),'Следующий через 00:08');
advance(7999);assert.equal(playing(),'scene_1');advance(1);assert.equal(playing(),'scene_2');
delete movie.Pause;
console.log('OK · границы петли после других вкладок, пересоздания лобби, ручного фона и музыки');
const outcomeRules={...timed,sceneHoldSeconds:120,rules:[
  {hero:'',outcome:'win',index:1,target:4},{hero:'',outcome:'loss',index:2,target:5},
  {hero:'',outcome:'any',index:3,target:6,time:{start:'12:30',end:'13:00'}}]};
restart();loadPicker(outcomeRules);match=sf;advance(0);assert.equal(playing(),'scene_4');
assert.equal(details(),'После матча · 02:00');
advance(60000);loadPicker(outcomeRules);advance(59999);assert.equal(playing(),'scene_4');
advance(1);assert.equal(playing(),'scene_1');advance(7000);assert.equal(playing(),'scene_2');
match={hero:'axe',outcome:'loss'};advance(1);assert.equal(playing(),'scene_5');
minute=30;advance(120000);assert.equal(playing(),'scene_6');assert.equal(details(),'Авто · правило №3');
attributes.set('playsin_result_id','second-loss');advance(1);assert.equal(playing(),'scene_5');
restart();loadPicker({...outcomeRules,sceneHoldSeconds:0});match=sf;advance(0);advance(3600000);
assert.equal(playing(),'scene_4');assert.equal(details(),'Авто · правило №1');
console.log('OK · произвольные интервалы, длительность ролика, скрытое лобби и окончание правила матча');
const dimmed=new Set();
movie.SetHasClass=(name,enabled)=>enabled?dimmed.add(name):dimmed.delete(name);
restart();loadPicker({...aligned,fadeBackground:true});
advance(9000);assert.equal(fadeQueue.length,1);
// A late callback (410 ms instead of 260 ms) defines the actual phase.
now+=410;fadeQueue.shift()();assert.equal(playing(),'scene_2');
advance(2000);homeVisible=false;advance(0);advance(4000);homeVisible=true;advance(0);
assert.equal(details(),'Следующий через 00:06');
advance(5999);assert.equal(fadeQueue.length,0);advance(1);assert.equal(fadeQueue.length,1);
now+=260;fadeQueue.shift()();assert.equal(playing(),'scene_3');
advance(1000);choose(3);advance(3000);choose(0);
advance(7999);assert.equal(fadeQueue.length,0);advance(1);assert.equal(fadeQueue.length,1);
now+=260;fadeQueue.shift()();assert.equal(playing(),'scene_1');assert.equal(dimmed.size,0);
restart();loadPicker({...timed,fadeBackground:true});
assert.equal(fadeQueue.length,0);advance(7000);
assert(dimmed.has('PlaysinFadeOut'));assert.equal(playing(),'scene_1');
choose(3);assert.equal(fadeQueue.length,2);
fadeQueue.shift()();assert.equal(playing(),'scene_1');
fadeQueue.shift()();assert.equal(playing(),'scene_3');assert.equal(dimmed.size,0);
choose(2);fadeQueue.shift()();assert.equal(playing(),'scene_2');assert.equal(dimmed.size,0);
restart();loadPicker({...rotation,afterClip:true,fadeBackground:true,scenes:scenes.map(s=>({...s,clipMs:175}))});
advance(175);assert.equal(fadeQueue.length,1);
advance(200);assert.equal(fadeQueue.length,1);now+=60;fadeQueue.shift()();
assert.equal(playing(),'scene_2');advance(174);assert.equal(fadeQueue.length,0);
advance(1);assert.equal(fadeQueue.length,1);fadeQueue.shift()();
restart();loadPicker(timed);advance(7000);assert.equal(fadeQueue.length,0);assert.equal(playing(),'scene_2');
console.log('OK · включение и отключение переходов, отмена устаревшей смены фона');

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

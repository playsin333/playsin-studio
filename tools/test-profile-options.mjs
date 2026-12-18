import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {profileOptions,displayedRank} from '../designer/profile-options.js';
import {readCandyLog} from '../designer/candy.js';

const source=name=>readFile(new URL('../designer/modules/'+name+'.js',import.meta.url),'utf8');
assert.equal(profileOptions({}).acceptDelay,3);
assert.equal(profileOptions({}).showRankEdit,false);
assert.equal(profileOptions({showRankEdit:true}).showRankEdit,true);
for(const settings of [{},{localMmr:null},{localMmr:0}]){
  assert.equal(profileOptions(settings).localMmr,null);
  assert.equal(displayedRank(settings),null);
}
assert.equal(displayedRank({localMmr:0,explicitZero:true}).tier,1);
assert.equal(displayedRank({localTier:8,leaderPlace:42}).place,42);
assert.equal(displayedRank({localMmr:5620}).badge,'rank8inactive');
assert.equal(displayedRank({localMmr:123,localTier:8,leaderPlace:1}).badge,'rank8c');
assert.equal(displayedRank({localMmr:0,localTier:4,localStars:5}).stars,5);

const accept=await source('auto-accept');
for(const end of ['automatic','manual','decline','closed','hidden','late']){
  let valid=true,hidden=end==='late',accepted=false,fired=0;
  const timers=[],listeners=new Map(),button={enabled:true,actuallayoutwidth:40,IsValid:()=>valid};
  button.BHasClass=()=>false;
  const decline={IsValid:()=>valid},prompt={IsValid:()=>valid,BHasClass:key=>key==='Accepted'&&accepted};
  const popup={IsValid:()=>valid,BHasClass:()=>hidden,FindChildTraverse:id=>({Button0:button,Button1:decline,PopupAcceptDeclineMatchPanel:prompt})[id]};
  runInNewContext(accept,{$:{GetContextPanel:()=>popup,Schedule:(s,cb)=>timers.push([s,cb]),
    RegisterEventHandler:(_,p,cb)=>listeners.set(p,cb),DispatchEvent:(_,p)=>{assert.equal(p,button);fired++}}});
  timers.shift()[1]();
  if(end==='late'){hidden=false;timers.shift()[1]();}
  assert.ok(timers.length>0);
  if(end==='manual'){listeners.get(button)();accepted=true}
  if(end==='decline')listeners.get(decline)();
  if(end==='closed')valid=false;if(end==='hidden')hidden=true;
  let elapsed=0;
  while(timers.length){
    const [delay,fire]=timers.shift();elapsed+=delay;assert.ok(elapsed<=3.001);fire();
  }
  if(end==='automatic'||end==='late')assert.ok(Math.abs(elapsed-3)<.001);
  assert.equal(fired,end==='automatic'||end==='late'?1:0);
}
const stats=await source('stat-site');
for(const site of ['OpenDota','STRATZ','Dotabuff'])for(const kind of ['players','matches']){
  let pressed,opened;const number={text:'1234',GetParent:()=>({})};
  const root={IsValid:()=>true,FindChildTraverse:id=>id==='FriendsID'&&kind==='players'?number:
    id==='MatchIDContainer'&&kind==='matches'?{FindChildTraverse:()=>number}:null};
  runInNewContext(stats.replace('/*SITE*/"Dotabuff"',JSON.stringify(site)),{$:{GetContextPanel:()=>root,Schedule:(_,cb)=>cb(),
    CreatePanel:()=>({style:{},AddClass(){},SetPanelEvent:(_,cb)=>pressed=cb}),DispatchEvent:(event,url)=>{assert.equal(event,'ExternalBrowserGoToURL');opened=url}}});
  number.text='5678';pressed();assert.equal(new URL(opened).pathname,'/'+kind+'/5678');
  assert.match(new URL(opened).hostname,new RegExp(site,'i'));opened=null;number.text='{s:account_id}';pressed();assert.equal(opened,null);
}
// The statistics button replaces the entire post-game layout, including event panels.
const designer=new URL('../designer/',import.meta.url);
globalThis.fetch=async input=>new Response(await readFile(new URL(input,designer)));
const {makePack}=await import('../designer/pack.js');
const pack=async statSite=>Buffer.from(await (await makePack([],null,{includeLobby:false,statSite,autoAccept:true})).arrayBuffer());
const withStats=await pack(true);
assert.ok(withStats.includes('dashboard_page_post_game\0'));
assert.ok(withStats.includes('DarkCarnivalEventGameContainer\0'),'Missing Dark Carnival results panel');
assert.ok(withStats.includes('panorama/scripts/playsin_stat_site.vjs\0'));
assert.ok(!(await pack(false)).includes('dashboard_page_post_game\0'));

const candy=await source('candy-tracker');
const dashboard={GetParent:()=>null},logs=[];let names=['One','Two','Three'];
function openShop(){
  let valid=true,activate;const jobs=[];
  const label={IsValid:()=>valid,actuallayoutwidth:100},button={};
  const root={GetParent:()=>dashboard,IsValid:()=>valid,FindChildrenWithClassTraverse:()=>names.map(text=>({GetChildCount:()=>1,GetChild:()=>({text})})),
    FindChildTraverse:k=>k==='RerollButton'?button:label};
  runInNewContext(candy.replace('1234567890','7'),{$:{GetContextPanel:()=>root,Localize:k=>k,Msg:s=>logs.push(s),
    Schedule:(_,fn)=>jobs.push(fn),RegisterEventHandler:(_,__,fn)=>activate=fn}});
  const tick=()=>jobs.shift()();tick();tick();
  return {activate:()=>activate(),tick,close:()=>valid=false};
}
const shop=openShop();shop.activate();shop.activate();names=['Four','Five','Six'];shop.tick();shop.activate();shop.tick();
assert.equal(dashboard.ancientCandyState.rolls,1);
shop.close();const next=openShop();next.tick();assert.equal(dashboard.ancientCandyState.rolls,1);
const file=new Blob([logs.join('\n')]),first=await readCandyLog(file,{}),again=await readCandyLog(file,first.sessions);
assert.equal(again.changed,false);assert.equal(Object.values(again.sessions)[0].rolls,1);
console.log('PASS local rank, delayed/manual/cancelled prompts, three statistics sites, shop reopen and repeated log imports.');

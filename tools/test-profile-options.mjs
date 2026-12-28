import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {profileOptions,displayedRank} from '../designer/profile-options.js';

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

console.log('PASS local rank, delayed/manual/cancelled prompts and three statistics sites.');

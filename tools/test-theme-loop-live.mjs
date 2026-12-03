import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const designer=new URL('../designer/',import.meta.url);
globalThis.fetch=async url=>new Response(await readFile(new URL(url,designer)));
const {normaliseLoop}=await import('../designer/loop-media.js');
const {themeParts,selectedChanges,projected}=await import('../designer/theme-parts.js');
const {collectLiveScenes}=await import('../designer/live-scenes.js');
const {makePack}=await import('../designer/pack.js');
const loop={start:0.125,end:1.75};
assert.deepEqual(normaliseLoop(loop,2),loop);
assert.throws(()=>normaliseLoop({start:1,end:1},2));
assert.throws(()=>normaliseLoop({start:0,end:3},2));
const cards=[99,349,599].map(y=>({x:1532/19.2,y:y/10.8,w:330/19.2,visible:true}));
const scenes=Object.fromEntries(['normal','win','loss'].map(k=>[k,{preset:'stock',cards}]));
scenes.win={preset:'aurora',loop,cards};
const theme={scenes,features:{},heroPortraits:{},abilities:{},items:{},soundOverrides:{
  announcer_kill_rampage_01:{name:'Rampage.wav',volume:75,media:new Blob([],{type:'audio/wav'})}
}};
const current={scenes,features:{matches:[{hero:'Puck'}]},soundOverrides:{announcer_1stblood_01:{volume:22}}};
const fields=selectedChanges(themeParts(theme),new Set(['sounds/announcer_kill_rampage_01']),theme,current,false);
const next=projected(current,fields);
assert.equal(next.soundOverrides.announcer_1stblood_01.volume,22);
assert.equal(next.soundOverrides.announcer_kill_rampage_01.volume,75);
assert.deepEqual(next.features.matches,current.features.matches);
const features={includeLobby:true,sceneRules:[
  {id:'win',outcome:'win',hero:'Shadow Fiend',target:'win'},
  {id:'time',outcome:'any',hero:'',target:'loss',time:{start:'22:00',end:'06:00'}},
  {id:'skip',enabled:false,outcome:'loss',hero:'',target:'normal'}
]};
const live=await collectLiveScenes(async()=>[],features,scenes);
assert.deepEqual(live.rules.map(r=>[r.index,r.target,r.hero]),[[1,1,'nevermore'],[2,2,'']]);
assert.equal(live.scenes.length,3);
live.movie=async s=>(await fetch('assets/'+(s.preset==='stock'?'neutral':s.preset)+'.webm')).blob();
const packed=Buffer.from(await (await makePack(cards,null,features,{live})).arrayBuffer());
for(const name of ['dota_studio_live','dashboard_page_home','scene_1','lobby'])assert(packed.includes(Buffer.from(name)),name);
console.log('PASS loop validation, selective theme import with other sounds and journal preserved, ordered live rules and compiled multi-scene ZIP.');

// Both export modes must move the movie to the dashboard, even without panel skins.
for(const [movie,options] of [[await live.movie(scenes.normal),{}],[null,{live}]]){
  const shared=Buffer.from(await (await makePack(cards,movie,{...features,dashboardBackground:true},options)).arrayBuffer());
  assert(shared.includes(Buffer.from('PlaysinDashboardMovie')));
  assert(shared.includes(Buffer.from('DOTADashboard #TopBarSecondaryTabs')));
  assert(shared.includes(Buffer.from('hero_loadout_background_images')));
  assert(shared.includes(Buffer.from('dashboard_page_profile_stats_shared')));
  for(const page of ['DOTAProfileHeroStatsPage','DOTAProfileBattleStatsPage','.DOTATrophiesPage','.DOTAProfileLeaguePassPage']){
    assert(shared.includes(Buffer.from(page+' #ShowcaseBackgroundContainer')),page);
  }
  assert(shared.includes(Buffer.from('DOTAHeroPageNewV2 #HeroLoadoutBackgroundImageContainer{visibility:collapse;}')));
  assert(shared.includes(Buffer.from('DOTADarkCarnivalCandyShopPage .NavigationTabsBackground,')));
  assert(shared.includes(Buffer.from('DOTADarkCarnivalStorePage .NavigationTabsBackground,')));
  assert(shared.includes(Buffer.from('DOTADarkCarnivalStorePage .StoreItem > .FlagBackground')));
  assert(shared.includes(Buffer.from('DOTADashboard.OnDarkCarnivalStorePage.DarkCarnivalTabContent #TopBarSecondaryTabs')));
  assert(shared.includes(Buffer.from('DOTADarkCarnivalFortuneTellerPage.FullDashboardPage{background-color:#0000;}')));
  assert(shared.includes(Buffer.from('s2r://panorama/images/control_icons/dota_logo_white_png.vtex')));
  assert(!packed.includes(Buffer.from('dark_carnival_shared')));
  assert(!packed.includes(Buffer.from('hero_loadout_background_images')));
  assert(!packed.includes(Buffer.from('dashboard_page_profile_stats_shared')));
  assert(!packed.includes(Buffer.from('PlaysinDashboardMovie{brightness:')));
}
console.log('PASS shared dashboard layer in static and live packages.');

// Old projects can still have historyMmr enabled independently of the cosmetic rank.
for(const ownRank of [false,true]){
  const legacy=Buffer.from(await (await makePack(cards,await live.movie(scenes.normal),
    {...features,dashboardBackground:true,historyMmr:true,ownRank})).arrayBuffer());
  for(const name of ['playsin_history_mmr','playsin_history_battle','dashboard_page_profile_battle_stats'])
    assert(!legacy.includes(Buffer.from(name)),name);
  for(const name of ['playsin_rank_editor','playsin_own_medal','dashboard_page_profile_hero_stats'])
    assert.equal(legacy.includes(Buffer.from(name)),ownRank,name);
}
const rankedOnly=Buffer.from(await (await makePack(cards,null,{includeLobby:false,compactRanked:true})).arrayBuffer());
assert(rankedOnly.includes(Buffer.from('DOTADashboard.PlayTabVisible:not(.OnHomePage)')));
assert(!rankedOnly.includes(Buffer.from('dark_carnival_shared')));
console.log('PASS transparent Play drawer without a lobby scene.');

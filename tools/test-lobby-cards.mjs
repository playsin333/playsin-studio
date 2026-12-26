import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const designer=new URL('../designer/',import.meta.url);
globalThis.fetch=async input=>new Response(await readFile(new URL(input,designer)));
const {activeCards,currentCards,defaultLobbyCards}=await import('../designer/lobby-cards.js');
const {makePack,movieFor}=await import('../designer/pack.js');
const {encodeProject,decodeProject}=await import('../designer/transfer.js');
const {collectLiveScenes}=await import('../designer/live-scenes.js');
const {themeParts}=await import('../designer/theme-parts.js');

const old=[99,349,599].map(y=>({x:1532/19.2,y:y/10.8,w:330/19.2,visible:true}));
old[2]={x:41,y:55,w:20,visible:false};
const custom=structuredClone(old);
custom[0].visible=false;
custom[1]={x:310/19.2,y:127/10.8,w:165/19.2,visible:true};
const scenes={normal:{preset:'stock',cards:old},win:{preset:'stock',cards:custom},loss:{preset:'stock',cards:defaultLobbyCards()}};
const library=[{key:'scene:8c6acd43-aecb-4c7f-99cf-39fe53889954',name:'Old',origin:'normal',state:scenes.normal,time:1}];
const decoded=await decodeProject(await encodeProject({features:{},scenes,library},false));
assert.deepEqual(decoded.scenes.normal.cards,old);
assert.deepEqual(decoded.library[0].state.cards,old);
assert.deepEqual(themeParts(decoded).find(g=>g.key==='layout').parts.map(p=>p.id),['layout/win']);
assert.deepEqual(currentCards(old)[2],old[2]);
assert.deepEqual(activeCards(old),activeCards(defaultLobbyCards()));
assert.deepEqual(activeCards(old).map(c=>[c.id,c.x,c.y,c.w,c.h]),[
  ['patch',1532,599,330,234],['carnival',1532,99,330,484]
]);
assert.deepEqual(activeCards(custom).map(c=>[c.x,c.y,c.h,c.visible]),[[1532,99,234,false],[310,127,242,true]]);
const clipped=activeCards([custom[0],{x:95,y:98,w:45,visible:true},old[2]])[1];
assert.ok(clipped.x+clipped.w<=1920 && clipped.y+clipped.h<=1080);

function check(zip){
  for(const name of ['TroveOfTerrorCell','PlaysinCarnivalCell','front_page_cell_dark_carnival.vxml','front_page_trove_of_terror_cell.vxml'])assert.ok(zip.includes(name),name);
  for(const name of ['QuarteroCell','DS_CARD_','DotaStudioCard2'])assert.ok(!zip.includes(name),name);
}
const movie=await movieFor(null);
assert.deepEqual(Buffer.from(await movie.arrayBuffer()),await readFile(new URL('assets/neutral.webm',designer)));
for(const clock of [false,true])for(const mode of ['still','film','clear']){
  const options=mode==='clear'?{panelSkins:{nav:{transparent:true}}}:{};
  const zip=Buffer.from(await (await makePack(old,mode==='still'?null:movie,{clock},options)).arrayBuffer());
  check(zip);
  assert.equal(zip.includes('PlaysinPageContent\0'),mode==='clear');
  assert.ok(!zip.includes('panel_nav_png'));
  assert.ok(zip.includes('x: 1532px; y: 99px; width: 330px; height: 484px; visibility: visible;'));
  assert.ok(zip.includes('x: 1532px; y: 599px; width: 330px; height: 234px; visibility: visible;'));
}
const live=await collectLiveScenes(async()=>[],{backgroundButtons:['normal','win']},decoded.scenes);
live.movie=async()=>movie;
for(const mode of ['live','clear','dashboard']){
  const options={live,...(mode==='clear'?{panelSkins:{nav:{transparent:true}}}:{})};
  const zip=Buffer.from(await (await makePack(old,null,{dashboardBackground:mode==='dashboard'},options)).arrayBuffer());
  check(zip);
  assert.equal(zip.includes('PlaysinPageContent\0'),mode==='clear');
  assert.ok(zip.includes('.DotaStudioScene0 .DotaStudioCard1{horizontal-align:left;vertical-align:top;x:1532px;y:99px;width:330px;height:484px;visibility:visible;}'));
  assert.ok(zip.includes('.DotaStudioScene1 .DotaStudioCard1{horizontal-align:left;vertical-align:top;x:310px;y:127px;width:165px;height:242px;visibility:visible;}'));
  assert.ok(zip.includes('.DotaStudioScene1 .DotaStudioCard0{horizontal-align:left;vertical-align:top;x:1532px;y:99px;width:330px;height:234px;visibility:collapse;}'));
}
console.log('PASS Dota 7052: archived third slot, two native cards, old scenes and all nine layout variants.');

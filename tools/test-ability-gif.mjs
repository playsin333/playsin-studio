import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {assignAnimation,validateGifEdit,motionPlan,motionInterval} from '../designer/ability-media.js';

const info={frames:3,durationMs:720,endTimes:[120,360,720]};
assert.deepEqual(validateGifEdit(undefined,3),{frame:0,speed:1});
for(const edit of [null,{frame:-1,speed:1},{frame:3,speed:1},{frame:1,speed:0},{frame:0,speed:NaN},{frame:1,speed:3.1}])
  assert.throws(()=>validateGifEdit(edit,3));
const base=motionPlan(info);
assert.equal(base.interval,30);
assert.deepEqual(base.indices,[...Array(4).fill(0),...Array(8).fill(1),...Array(12).fill(2)]);
const changed=motionPlan(info,{frame:2,speed:2});
assert.equal(changed.interval,15);
assert.deepEqual(changed.indices,[...base.indices.slice(12),...base.indices.slice(0,12)]);
assert.equal(motionInterval(info,{frame:1,speed:.25}),120);
assert.throws(()=>motionInterval({...info,frames:1}));
assert.throws(()=>motionInterval({...info,durationMs:2400000}));
const data={gifs:{},icons:{},animations:{}};
for(let i=0;i<9;i++){
  data.gifs[i]=true;data.icons[i]=true;
  if(i<8)assignAnimation(data,i,true);
}
assert.throws(()=>assignAnimation(data,8,true));
assert.throws(()=>assignAnimation(data,8,true,'missing'));
assert.equal(Object.keys(data.animations).length,8);
assignAnimation(data,'8',true,'0');
assert.equal(Object.keys(data.animations).length,8);
assert.ok(!data.animations[0]&&data.animations[8]&&data.gifs[0]&&data.icons[0]);
assignAnimation(data,'8',false);
assert.equal(Object.keys(data.animations).length,7);

globalThis.fetch=async input=>new Response(await readFile(new URL(input,new URL('../designer/',import.meta.url))));
const {defaultLobbyScene}=await import('../designer/lobby-layers.js');
const {portableTheme,themeParts,applyParts,undoParts}=await import('../designer/theme-parts.js');
const {encodeProject,decodeProject}=await import('../designer/transfer.js');
const {abilityCatalog}=await import('../designer/abilities-pack.js');
const {key,width,height}=abilityCatalog[0];
const gifBytes=Uint8Array.of(...Buffer.from('GIF89a'),1,0,1,0,129,0,0,255,0,0,0,255,0,0,0,255,0,0,0,
  ...[12,24,36].flatMap((t,i)=>[33,249,4,4,t,0,0,0,44,0,0,0,0,1,0,1,0,0,2,2,68+i*8,1,0]),59);
const gif=new Blob([gifBytes],{type:'image/gif'});
const icon=new Blob([await readFile(new URL('../designer/assets/studio.png',import.meta.url))],{type:'image/png'});
globalThis.createImageBitmap=async()=>({width,height,close(){}});
// Decoding is mocked for Node. Browser integration uses the platform GIF decoder.
globalThis.ImageDecoder=class{
  tracks={ready:Promise.resolve(),selectedTrack:{frameCount:3}};
  async decode({frameIndex}){return {image:{duration:(frameIndex+1)*120000,close(){}}}}
  close(){}
};
const project={scenes:Object.fromEntries(['normal','win','loss'].map(k=>[k,defaultLobbyScene()])),features:{},library:[],
  abilities:{[key]:icon},abilityGifs:{[key]:gif},abilityAnimations:{[key]:true}};
const load=async p=>decodeProject(await encodeProject(p,false));
assert.deepEqual((await load(project)).abilityGifEdits,{});
project.abilityGifEdits={[key]:{frame:2,speed:1.75}};
const restored=await load(portableTheme(project));
assert.deepEqual(restored.abilityGifEdits,project.abilityGifEdits);
assert.deepEqual(restored.abilityAnimations,project.abilityAnimations);
assert.deepEqual(await restored.abilityGifs[key].arrayBuffer(),await gif.arrayBuffer());
await assert.rejects(load({...project,abilityGifEdits:{[key]:{frame:9,speed:1}}}));
const store={put(v,k){state[k]=v},delete(k){delete state[k]}},state={abilityGifEdits:{[key]:{frame:1,speed:.5}}};
const groups=themeParts(restored);
applyParts(store,state,{},groups,new Set(groups.flatMap(g=>g.parts.map(p=>p.id))),restored,true);
assert.deepEqual(state.abilityGifEdits,project.abilityGifEdits);
undoParts(store,state);
assert.deepEqual(state.abilityGifEdits,{[key]:{frame:1,speed:.5}});
console.log('PASS GIF rotation, speed, slot swaps, legacy import, project and theme round trip, undo.');

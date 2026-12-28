import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {backgroundKeys,pickerSettings,reorder} from '../designer/background-choices.js';
import {mediaKey,backgroundUsage} from '../designer/background-media.js';
import {defaultLobbyScene} from '../designer/lobby-layers.js';

const designer=new URL('../designer/',import.meta.url);
globalThis.fetch=async path=>new Response(await readFile(new URL(path,designer)));
const {encodeProject,decodeProject}=await import('../designer/transfer.js');
const keys=Array.from({length:21},()=> 'scene:'+crypto.randomUUID());
const first=keys.slice(0,20);
assert.deepEqual(backgroundKeys(['missing',null,keys[0],...keys]),first);
assert.deepEqual(backgroundKeys(null),[]);
assert.deepEqual(backgroundKeys(['win','loss','normal','loss']),['win','loss','normal']);
assert.equal(pickerSettings({rotationMinutes:1}).rotationMinutes,0);
assert.equal(pickerSettings({randomOnStart:'false'}).randomOnStart,false);
assert.equal(pickerSettings({shuffleBackgrounds:1}).shuffleBackgrounds,false);
assert.equal(pickerSettings({pickerKey:'F13'}).pickerKey,'F8');
assert.equal(pickerSettings({pickerKey:'',pickerHidden:true}).pickerHidden,false);
for(const val of [0,null,'10',1.2,-1,86401,Infinity])assert.equal(pickerSettings({rotationSeconds:val}).rotationSeconds,undefined);
assert.equal(pickerSettings({rotationSeconds:300}).rotationMinutes,5);
assert.deepEqual(pickerSettings({backgroundDurations:{normal:60,win:86401,invalid:10}}).backgroundDurations,{normal:60});
const reordered=reorder(first,0,19);
assert.deepEqual(reorder(reordered,19,0),first);
assert.equal(first[0],keys[0]);
assert.deepEqual(reorder(first,0,-1),first);
const library=keys.map((key,i)=>({key,name:'Фон '+i,time:i,origin:'normal',state:defaultLobbyScene()}));
const scenes={normal:defaultLobbyScene(),win:defaultLobbyScene(),loss:defaultLobbyScene()};
for(const rotationMinutes of [0,5,10,15,30]){
  const settings={rotationMinutes,randomOnStart:true,shuffleBackgrounds:true,pickerHidden:true,pickerKey:'F10',musicBackground:false};
  const features={...settings,sceneRulesLive:true,backgroundButtons:reordered,backgroundNames:{normal:'Дом',win:'Победа'},
    sceneRules:[{id:'after',target:keys[19],enabled:true,hero:'',outcome:'win'}]};
  const copy=await decodeProject(await encodeProject({features,scenes,library},false));
  assert.deepEqual(pickerSettings(copy.features),settings);
  assert.deepEqual(copy.features.backgroundButtons,reordered);
  assert.deepEqual(copy.features.backgroundNames,features.backgroundNames);
  assert.equal(copy.features.sceneRules[0].target,keys[19]);
  assert.equal(copy.library.length,21);
}
const data=new Uint8Array(4*1024*1024+10);
for(const extra of [{rotationSeconds:1},{rotationSeconds:420},{rotationSeconds:86400},{afterClip:true}]){
  const settings={...extra,sceneHoldSeconds:120,visibleOnly:true,finishLoop:true,fadeBackground:true,
    backgroundBrightness:0,backgroundDim:true,backgroundDurations:{[keys[0]]:12,normal:60}};
  const roundtrip=await decodeProject(await encodeProject({features:{...settings,backgroundButtons:first},scenes,library},false));
  assert.deepEqual(pickerSettings(roundtrip.features),pickerSettings(settings));
  assert.equal(roundtrip.features.backgroundBrightness,0);
}
const a=new File([data],'original'),b=new File([data],'copy');
data[data.length-1]=1;
const c=new File([data],'original');
const aKey=await mediaKey({media:a});
assert.equal(aKey,await mediaKey({media:b}));
assert.notEqual(aKey,await mediaKey({media:c}));
assert.notEqual(aKey,await mediaKey({media:b,loop:{start:1,end:3}}));
const info=new Map([['normal',{key:aKey,size:3}],['win',{key:aKey,size:3}],
  ['loss',{key:'b',size:5,estimated:true}],['auto',{key:'c',size:11}]]);
assert.deepEqual(backgroundUsage(['normal','loss','win'],info.keys(),info),
  {size:19,missing:false,estimated:true,duplicates:[[3,1]]});
assert.equal(backgroundUsage([],['absent'],info).missing,true);
console.log('PASS menu limits, ordering, settings, 20/21 project round trip, duplicates across chunk boundaries, budget and rules.');

import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {defaultLobbyScene} from '../designer/lobby-layers.js';

const designer=new URL('../designer/',import.meta.url);
globalThis.fetch=async path=>new Response(await readFile(new URL(path,designer)));
const {collectLiveScenes}=await import('../designer/live-scenes.js');
const {makePack}=await import('../designer/pack.js');
const video=text=>new Blob([text],{type:'video/webm'});
const scene=text=>({...defaultLobbyScene(),media:video(text)});

// Read the actual compiled Panorama configuration from the uncompressed ZIP.
async function pack(live,features={}){
  const zip=await makePack(live.scenes[0].state.cards,null,features,{live});
  const bytes=Buffer.from(await zip.arrayBuffer());
  const left='/*DS_LIVE_BEGIN*/',right='/*DS_LIVE_END*/';
  const start=bytes.indexOf(left),end=bytes.indexOf(right,start);
  assert(start>=0&&end>start);
  return JSON.parse(bytes.toString('utf8',start+left.length,end));
}

const library=Array.from({length:21},(_,i)=>({
  key:'scene:'+crypto.randomUUID(),name:'Фон '+(i+1),scene:'normal'
}));
const db=new Map(library.map(({key},i)=>[key,scene('clip-'+(100+i))]));
db.set('sceneLibraryIndex',library);
const storage=async(mode,read)=>{assert.equal(mode,'readonly');return read(db)};
const project={normal:scene('default'),win:scene('victory'),loss:scene('defeat')};
const keys=library.map(row=>row.key).reverse();
const picker={pickerKey:'F9',pickerHidden:true,musicBackground:false,randomOnStart:true,rotationMinutes:5,shuffleBackgrounds:true};
const features={...picker,sceneRulesLive:true,clock:true,backgroundButtons:[keys[0],...keys],
  backgroundNames:{normal:'  Меню  ',win:'  ',loss:'я'.repeat(70)},
  sceneRules:[{outcome:'win',target:'win'},{outcome:'loss',target:'loss'},{hero:'Axe',outcome:'any',target:keys[8]}]};
const live=await collectLiveScenes(storage,features,project);
assert.equal(live.buttons.length,20);
assert.equal(live.scenes.length,23,'normal and two rule-only targets must not consume menu slots');
assert.deepEqual(live.scenes.slice(0,3).map(s=>s.title),['Меню','После победы','я'.repeat(60)]);
live.movie=async state=>state.media;
const config=await pack(live,features);
for(const [field,value] of Object.entries(picker))assert.equal(config[field],value,field);
assert.deepEqual(config.buttons.map(i=>config.scenes[i].key),keys.slice(0,20));
assert.deepEqual(config.rules.map(r=>config.scenes[r.target].key),['win','loss',keys[8]]);
assert.equal(config.scenes[0].movie,'lobby');
assert.equal(config.scenes[config.buttons[0]].title,'Фон 21');
assert.equal(new Set(config.scenes.map(s=>s.movie)).size,23);
assert(config.scenes.every(s=>s.widgets.items.length>0));
for(const buttons of [[...live.buttons,0],[0,0],[live.scenes.length],[-1]])await assert.rejects(pack({...live,buttons}),/меню Dota/);

// Cloned inputs with distinct widgets can share a movie. A different trim or
// equal-length content must still be encoded, even when its output matches.
const copies=await collectLiveScenes(storage,{backgroundButtons:['normal','win','loss',keys[0]]},{
  normal:scene('clip-120'),win:{...scene('clip-120'),loop:{start:0,end:2}},loss:scene('clip-121')
});
let encodes=0;
copies.movie=async state=>{encodes++;return state.loop?video('cut'):video('same')};
const reused=await pack(copies);
assert.equal(encodes,3);
assert.deepEqual(reused.scenes.map(s=>s.movie),['lobby','scene_1','lobby','lobby']);
assert.equal(new Set(reused.scenes.map(s=>s.key)).size,4);

// No giant fixture or allocation. The second distinct clip exhausts the
// remaining allowance before its body is read.
const huge={size:512*1024*1024,arrayBuffer(){assert.fail('oversized movie was read')}};
await assert.rejects(pack({...live,movie:async(_,i)=>i===0?video('x'):huge}),/После победы.*512 МиБ/);
const standalone=await pack({scenes:[{slot:'normal',state:defaultLobbyScene()}],rules:[],movie:async()=>video('x')});
assert.deepEqual(standalone.buttons,[]);
assert.equal(standalone.scenes[0].key,'normal');
console.log('PASS 20 picker buttons, separate rule scenes, names, settings, movie reuse, size guard and single-scene mode.');

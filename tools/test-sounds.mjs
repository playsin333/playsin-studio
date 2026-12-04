import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
const designer=new URL('../designer/',import.meta.url);
globalThis.fetch=async url=>new Response(await readFile(new URL(url,designer)));
const {soundEvents,validateSound,soundResources}=await import('../designer/sound-pack.js');
const {makePack}=await import('../designer/pack.js');
const {encodeProject,decodeProject}=await import('../designer/transfer.js');
function signal(frequency){
  const rate=44100,frames=rate,bytes=Buffer.alloc(44+frames*4);
  bytes.write('RIFF');bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);
  bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(2,22);
  bytes.writeUInt32LE(rate,24);bytes.writeUInt32LE(rate*4,28);bytes.writeUInt16LE(4,32);bytes.writeUInt16LE(16,34);
  bytes.write('data',36);bytes.writeUInt32LE(frames*4,40);
  for(let i=0;i<frames;i++){
    const t=i/rate,envelope=Math.min(1,t*50,(1-t)*50);
    const sample=Math.round(10000*envelope*Math.sin(2*Math.PI*frequency*t));
    bytes.writeInt16LE(sample,44+i*4);bytes.writeInt16LE(sample,46+i*4);
  }
  return new Blob([bytes],{type:'audio/wav'});
}
const first='announcer_1stblood_01',rampage='vo/pudge/pud_spawn_01';
const soundOverrides={
  [first]:{media:signal(440),name:'A4.wav',volume:25},
  [rampage]:{media:signal(880),name:'A5.wav',volume:65}
};
assert.equal(Object.keys(soundEvents).filter(k=>!k.startsWith('vo/')).length,30);
assert.ok(Object.hasOwn(soundEvents,'vo/pudge/pud_spawn_01'));
const cards=Array.from({length:3},()=>({x:10,y:10,w:20,visible:true}));
const scenes=Object.fromEntries(['normal','win','loss'].map(s=>[s,{cards,preset:'stock'}]));
const record=soundOverrides[first];
for(const invalid of [{...record,volume:101},{...record,volume:-1},{...record,media:new Blob(['wrong'],{type:'audio/wav'})}])
  await assert.rejects(validateSound(invalid));
await assert.rejects(soundResources({absent:record}));
for(const vol of [0,25,100]){
  const [[ext,folder,key,compiled]]=await soundResources({[first]:{...record,volume:vol}});
  assert.equal(ext,'vsnd_c');assert.equal(folder,'sounds/vo/announcer_killing_spree');assert.equal(key,first);
  const source=Buffer.from(await record.media.arrayBuffer()),out=Buffer.from(compiled),start=out.readUInt32LE(0);
  assert.equal(out.length-start,source.length-44);
  for(let i=44;i<source.length;i+=2)assert.equal(out.readInt16LE(start+i-44),Math.round(source.readInt16LE(i)*vol/100)||0);
}
const project=await encodeProject({scenes,library:[],features:{includeLobby:false},soundOverrides},false);
const restored=await decodeProject(project);
assert.deepEqual(Object.keys(restored.soundOverrides),[first,rampage]);
for(const [key,original] of Object.entries(soundOverrides)){
  const copy=restored.soundOverrides[key];
  assert.equal(copy.name,original.name);assert.equal(copy.volume,original.volume);
  assert.deepEqual(await copy.media.arrayBuffer(),await original.media.arrayBuffer());
}
const zip=await makePack(cards,null,{includeLobby:false},{soundOverrides:restored.soundOverrides});
if(process.argv[2]){
  const dest=path.resolve(process.argv[2]);await mkdir(dest,{recursive:true});
  for(const [name,blob] of [['sounds.zip',zip],['sounds.dotastudio',project],['test-tone.wav',record.media]])
    await writeFile(path.join(dest,name),new Uint8Array(await blob.arrayBuffer()));
}
console.log('PASS announcer catalogue, 0/25/100% PCM samples, bad records, sound project roundtrip and sound-only ZIP');

// Standalone checks use no game, renderer, real audio device or network.
import assert from 'node:assert/strict';
import {project,radarView} from './ui/hud-model.js';
import {weaponFrame} from './ui/viewmodel.js';
import {modes,cues,audioValues,audioSlider,audioGain,cuePreset} from './ui/audio-model.js';

const defaults={cl_radar_scale:.7,cl_radar_scale_alternate:1,cl_hud_radar_scale:1};
let states=0;
for(let mask=0;mask<64;mask++){
  const [board,alternate,always,withTab,dynamic,rotate]=Array.from({length:6},(_,i)=>!!(mask&(1<<i)));
  const v={...defaults,cl_radar_square_always:+always,cl_radar_square_with_scoreboard:+withTab,
    cl_radar_scale_dynamic:+dynamic,cl_radar_rotate:+rotate};
  const r=radarView(v,{board,alternate});
  assert.equal(r.square,always||board&&withTab);
  assert.equal(r.width,r.square?290:250);
  assert.equal(r.size,alternate?1:.7);
  assert.equal(r.square,radarView(v,{board,alternate:!alternate}).square);
  assert.equal(r.size,radarView(v,{board:!board,alternate}).size);
  assert.equal(r.dynamic,dynamic&&!alternate);
  for(const [x,y] of [[50,50],[100,100],[0,50],[45,62],[52,0]]){
    const p=project(x,y,50,50,r.rotate,r.scale,r.square);
    const dist=r.square?Math.max(Math.abs(p.x-50),Math.abs(p.y-50)):Math.hypot(p.x-50,p.y-50);
    assert.ok(dist<=45.501);
    if(x===50&&y===50)assert.equal(dist,0);
  }
  states++;
}
let views=0;
for(const model of ['classic','ak'])for(const fov of [54,60,68])for(const x of [-2.5,0,2.5])for(const y of [-2,0,2])for(const z of [-2,0,2]){
  const frame=weaponFrame({viewmodel_fov:fov,viewmodel_offset_x:x,viewmodel_offset_y:y,viewmodel_offset_z:z},model);
  const {width:w,height:h,left:l,top:t}=Object.fromEntries(Object.entries(frame).map(([k,v])=>[k,parseFloat(v)]));
  assert.ok([l,t,w,h].every(Number.isFinite));
  assert.ok(t+h>=100.39);
  assert.ok(model!=='ak'||l+w>=100.299);
  assert.ok(Math.abs((w*16)/(h*9)-(model==='ak'?4/3:16/9))<1e-9);
  views++;
}
assert.equal(Object.keys(audioValues).length,53);
assert.equal(audioGain('snd_musicvolume',50),.25);
assert.equal(audioSlider('snd_roundend_volume',.04),20);
assert.equal(audioGain('snd_spatialize_lerp',50),.5);
for(const [i,[suffix]] of modes.entries()){
  const warning=cuePreset(i,'warning');
  assert.equal(Object.keys(warning).length,8);
  assert.deepEqual(Object.keys(warning).filter(k=>warning[k]!==0),['snd_tensecondwarning_volume'+suffix]);
  assert.equal(warning['snd_tensecondwarning_volume'+suffix],.0625);
  for(const [name] of cues){
    const key=name+suffix;
    assert.ok(Object.hasOwn(audioValues,key));
    for(let n=0;n<=100;n++)assert.equal(audioSlider(key,audioGain(key,n)),n);
  }
}
assert.deepEqual(cuePreset(9,'unknown'),{});
console.log('OK ·',states,'radar states ·',views,'weapon views · 53 audio controls · 4040 gain round trips');

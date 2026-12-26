import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {alignStart, timecode, introMessage, pickClip} from './ui/clip-picker.js';
import {extras} from './ui/extra.js';

assert.equal(alignStart(3081,8000),3080);
assert.equal(alignStart(-1,500),0);
assert.equal(alignStart(12000,4000),4000);
assert.equal(timecode(123040),'2:03.04');
assert.equal(introMessage(0,100,8000).next,null);
assert.equal(introMessage(8000,4000,4000).next,null);
assert.equal(introMessage(8000,4000,30000).next,12000);
assert.equal(introMessage(3000,4000,5000).next,5000);
assert.equal(introMessage(null,0,5000).next,null);

class Control extends EventTarget {
  classList={add(){},remove(){},toggle(){}};
  showModal(){this.open=true}
  close(){this.open=false;this.dispatchEvent(new Event('close'))}
  click(){if(!this.disabled)this.dispatchEvent(new Event('click'))}
  pause(){}
  play(){return Promise.resolve()}
  load(){}
  removeAttribute(k){delete this[k]}
  closest(){return this}
}
const ui=new Map();
function q(name){
  if(!ui.has(name))ui.set(name,new Control());
  return ui.get(name);
}
const starts=[];
const picker=()=>pickClip({q,paint(){},info:{name:'example.mp4',durationMs:12000,limitMs:4000},
  rpc:async(cmd,{startMs})=>{
    assert.equal(cmd,'previewMedia');starts.push(startMs);
    await wait(15);
    return {video:'Y2xpcA==',darkMs:startMs===0?2000:0};
  }});
async function until(test){
  for(let tries=0;tries<100;tries++){
    if(test())return;
    await wait(15);
  }
  assert.fail('Timed out waiting for the preview');
}
const result=picker();
await until(()=>!q('#clipAccept').disabled);
assert.equal(q('#clipSkip').hidden,false);
q('#clipSkip').click();
assert.equal(q('#clipAccept').disabled,true);
await until(()=>!q('#clipAccept').disabled);
assert.equal(q('#clipSkip').hidden,true);
assert.equal(q('#clipStart').value,2000);
q('#clipAccept').click();
assert.equal(await result,2000);
assert.equal(q('#clipMovie').src,undefined);
assert.deepEqual(starts,[0,2000]);
const race=picker();
await until(()=>starts.length===3);
q('#clipStart').value=3880;
q('#clipStart').dispatchEvent(new Event('input'));
await until(()=>!q('#clipAccept').disabled);
assert.equal(q('#clipSkip').hidden,true);
q('#clipAccept').click();
assert.equal(await race,3880);
const cancel=picker();
q('#clipCancel').click();
assert.equal(await cancel,null);

// Simulate editing a video setting, then re-reading the crosshair section.
globalThis.document=new EventTarget();
globalThis.localStorage={getItem(){return null},setItem(){}};
const vsync=q('#v_mat_vsync');
vsync.id='v_mat_vsync';
const select=k=>k==='.videoGrid select'?[vsync]:[];
let reads=0;
const extra=extras({q,all:select,rpc:async()=>({token:++reads,available:true,
  values:{mat_vsync:0,defaultres:1920,defaultresheight:1080}})});
await extra.readVideo();
extra.show('video');vsync.value='1';vsync.onchange();
await extra.readVideo(false);
extra.show('video');
assert.equal(reads,1);
assert.equal(vsync.value,1);
assert.equal(q('#savePic').disabled,false);
await extra.readVideo(true);
extra.show('video');
assert.equal(reads,2);
assert.equal(vsync.value,0);
assert.equal(q('#savePic').disabled,true);
console.log('PASS · frame alignment, dark intro, preview race, cancellation, preserving video drafts');

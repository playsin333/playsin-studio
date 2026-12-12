import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const source=await readFile(new URL('../designer/modules/auto-accept.js',import.meta.url),'utf8');
function popup(delay=3){
  const panel=()=>({enabled:true,visible:true,actuallayoutwidth:40,valid:true,IsValid(){return this.valid},BHasClass(name){return this[name]===true}});
  const root=panel(),nodes=Object.fromEntries(['Button0','Button1','SearchAgain','PopupAcceptDeclineMatchPanel'].map(k=>[k,panel()]));
  root.FindChildTraverse=id=>nodes[id];
  const events=[],queue=[];let now=0;
  runInNewContext(source.replace('/*DELAY*/3',String(delay)),{$:{
    Schedule:(after,callback)=>queue.push([now+after,callback]),
    DispatchEvent:(event,target)=>events.push([event,target]),
    RegisterEventHandler:(event,target,fn)=>target[event]=fn,
    GetContextPanel:()=>root
  }});
  function step(time){
    while(queue.length&&queue[0][0]<=time+1e-6){
      const [stamp,cb]=queue.shift();now=stamp;cb();
    }
  }
  return {root,nodes,step,events,queue,panel};
}
for(const delay of [1,3,20]){
  const p=popup(delay);p.step(delay-.05);assert.equal(p.events.length,0);
  p.step(delay);p.step(delay+30);
  assert.deepEqual(p.events,[['Activated',p.nodes.Button0]]);
}
for(const cause of ['Button0','Button1','SearchAgain','dismiss','expired','replaced','hidden','disabled','accepted']){
  const p=popup();p.step(0.9);
  if(p.nodes[cause])p.nodes[cause].Activated();
  if(cause==='dismiss')p.root.Hidden=true;
  if(cause==='expired')p.nodes.PopupAcceptDeclineMatchPanel.valid=false;
  if(cause==='replaced')p.nodes.Button0=p.panel();
  if(cause==='hidden')p.nodes.Button0.visible=false;
  if(cause==='disabled')p.nodes.Button0.enabled=false;
  if(cause==='accepted')p.nodes.PopupAcceptDeclineMatchPanel.Accepted=true;
  p.step(1.5);p.root.Hidden=false;p.step(30);
  assert.equal(p.events.length,0,cause);assert.equal(p.queue.length,0);
}
const p=popup();delete p.nodes.Button0;p.step(20);assert.equal(p.queue.length,0);
console.log('Match confirmation: delay, manual response, invalidation, timeout and retry checked.');

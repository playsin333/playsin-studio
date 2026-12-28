import assert from 'node:assert/strict';
import {updateBackgroundLibrary} from '../designer/background-library.js';
import {bindScenes} from '../designer/scene-library.js';

const index='sceneLibraryIndex';
const rows=Array.from({length:20},(_,i)=>({
  key:'scene:'+crypto.randomUUID(),name:'Фон '+(i+1),scene:'normal',time:i,media:'old.webm'
}));
const [a,b,c]=rows.map(row=>row.key);
const rule=(id,target,enabled=true)=>({id,target,enabled,outcome:'win',hero:''});
const state={media:new Blob(['old'],{type:'video/webm'}),loop:{start:1,end:3},cards:[{x:7}],
  studioLayers:{picker:{x:45}},widgetSnapshot:{clock:true},preset:'stock'};

// Isolated request queue with transaction commit/abort, including writes made by onsuccess.
function fixture(){
  const features={backgroundButtons:rows.map(r=>r.key),sceneRules:[
    rule('1',a),rule('2',b,false),rule('3','loss'),rule('4',a,false),rule('5',c)
  ],sceneRulesLive:true,pickerKey:'F9'};
  const db=new Map([[index,rows],['features',structuredClone(features)],['scenes',{normal:state,win:state,loss:state}],
    ['themeLibraryIndex',[{key:'theme:1'}]],...rows.map(r=>[r.key,state])]);
  const writes=[];
  let abort=false;
  async function storage(mode,action){
    const copy=new Map(db),queue=[],changed=[];
    const req=action({
      get(key){
        const request={};
        queue.push(()=>{request.result=structuredClone(copy.get(key));request.onsuccess?.()});
        return request;
      },
      put(value,key){changed.push(key);copy.set(key,structuredClone(value))},
      delete(key){changed.push(key);copy.delete(key)}
    });
    for(const run of queue)run();
    if(mode==='readonly')assert.deepEqual(changed,[]);
    else{
      if(abort)throw new DOMException('Нет места','QuotaExceededError');
      if(changed.length)writes.push(changed);
      for(const key of changed)copy.has(key)?db.set(key,copy.get(key)):db.delete(key);
    }
    return req.result;
  }
  const update=change=>updateBackgroundLibrary(storage,features,change);
  return {db,features,storage,writes,update,fail(){abort=true}};
}
{
  const {db,update,writes,features}=fixture();
  for(const key of ['normal','win','loss','features','scene:wrong','scene:'+crypto.randomUUID()]){
    await assert.rejects(update({remove:[a,key],confirm:()=>true}));
    await assert.rejects(update({rename:{key,name:'Новое'}}));
  }
  for(const change of [{},{remove:[]},{replace:{key:a,media:new Blob([],{type:'video/mp4'})}},
    {replace:{key:a,media:new Blob(['x'],{type:'text/plain'})}},{rename:{key:a,name:'  '}},
    {rename:{key:a,name:'x'.repeat(61)}},{remove:[a],rename:{key:b,name:'A'}}])
    await assert.rejects(update(change));
  assert.equal(await update({remove:[a,b],confirm:async info=>{
    assert.equal(info.ruleCount,3);assert.match(info.message,/3/);return false;
  }}),null);
  assert.equal(writes.length,0);assert.equal(db.get(index),rows);
  assert.deepEqual(features,db.get('features'));
}
{
  const {db,update,writes,features}=fixture();
  const renamed=await update({rename:{key:b,name:'  Закат  '}});
  assert.equal(renamed.rows[1].name,'Закат');
  assert.equal(db.get(b),state);
  const media=new File(['new'],'coast.png',{type:'image/png'});
  const result=await update({replace:{key:b,media}});
  assert.equal(result.rows[1].key,b);assert.equal(result.rows[1].name,'Закат');
  assert.equal(result.rows[1].media,media.name);
  assert.deepEqual(db.get(index).map(r=>r.key),features.backgroundButtons);
  const {media:saved,...rest}=db.get(b);
  assert.equal(await saved.text(),'new');
  const {loop,media:old,...original}=state;
  assert.deepEqual(rest,original);assert.equal(db.get(a),state);
  assert.deepEqual(db.get('features'),features);
  assert.deepEqual(writes,[[index],[b,index]]);
}
{
  const {db,update,writes,features}=fixture();
  const loop={start:.2,end:1.75};
  const updated=await update({trim:{key:b,time:rows[1].time,loop}});
  const time=updated.rows[1].time;
  assert(time>rows[1].time);
  assert.deepEqual(updated.rows[1],{...rows[1],time});
  assert.deepEqual(db.get(b).loop,loop);
  assert.deepEqual(db.get(b).widgetSnapshot,state.widgetSnapshot);
  assert.equal(await db.get(b).media.text(),'old');
  assert.deepEqual(db.get('features'),features);
  await assert.rejects(update({trim:{key:b,time:rows[1].time,loop:null}}),/изменился/);
  await assert.rejects(update({trim:{key:b,time,loop:{start:3,end:2}}}));
  await update({trim:{key:b,time,loop:null}});
  assert.equal(db.get(b).loop,undefined);
  assert.deepEqual(writes,[[b,index],[b,index]]);
  features.backgroundDurations=db.get('features').backgroundDurations={[a]:3,[b]:4,normal:12};
  await update({remove:[a],confirm:()=>true});
  assert.deepEqual(features.backgroundDurations,{[b]:4,normal:12});
  assert.deepEqual(db.get('features').backgroundDurations,features.backgroundDurations);
}
{
  const {db,update,writes,features}=fixture();
  db.get('features').sceneRules.push(rule('6',b));
  const result=await update({remove:[a,b,a],confirm:async info=>{
    assert.equal(info.ruleCount,4);
    db.get('features').pickerKey='F10'; // Unrelated edits in a different window survive.
    return true;
  }});
  assert.deepEqual(result.removed,[a,b]);assert.equal(result.ruleCount,4);
  assert.deepEqual(result.rows,rows.slice(2));assert.deepEqual(db.get(index),result.rows);
  assert.equal(db.has(a)||db.has(b),false);assert.equal(db.get(c),state);
  assert.deepEqual(features.sceneRules,[rule('3','loss'),rule('5',c)]);
  assert.deepEqual(features.backgroundButtons,rows.slice(2).map(r=>r.key));
  assert.equal(db.get('features').pickerKey,'F10');
  assert.deepEqual(db.get('features').sceneRules,features.sceneRules);
  assert.deepEqual(db.get('features').backgroundButtons,features.backgroundButtons);
  assert.equal(db.get('scenes').normal,state);assert.equal(db.get('themeLibraryIndex').length,1);
  assert.deepEqual(writes,[[a,b,'features',index]]);
}
{
  const {db,update,writes,features}=fixture();
  const before=structuredClone(features);
  await assert.rejects(update({remove:[a],confirm:()=>{
    db.get('features').sceneRules[0].id='changed';return true;
  }}),/изменились/);
  assert.equal(writes.length,0);assert.equal(db.get(a),state);assert.deepEqual(features,before);
}
{
  const {db,update,writes,features,fail}=fixture();
  const before=structuredClone(features);
  fail();
  await assert.rejects(update({remove:[a,b],confirm:()=>true}),{name:'QuotaExceededError'});
  await assert.rejects(update({replace:{key:a,media:new Blob(['new'],{type:'image/webp'})}}));
  assert.equal(writes.length,0);assert.equal(db.get(a),state);assert.equal(db.get(index),rows);
  assert.deepEqual(features,before);assert.deepEqual(db.get('features'),before);
}
{
  const {db,storage,features}=fixture();
  const element=()=>({children:[],append(...args){this.children.push(...args)},replaceChildren(){this.children=[]},showModal(){}});
  const nodes=new Map(),events=[];
  const node=id=>{if(!nodes.has(id))nodes.set(id,element());return nodes.get(id)};
  globalThis.document={getElementById:node,createElement:element,dispatchEvent:e=>events.push(e)};
  bindScenes({storage,features});
  node('sceneLibrary').onclick();
  await new Promise(resolve=>setImmediate(resolve));
  const remove=node('savedScenes').children[0].children[2];
  await remove.onclick();
  assert.equal(remove.textContent,'Точно удалить?');assert.match(node('sceneFeedback').textContent,/2/);
  db.get('features').sceneRules.push(rule('6',a));
  await remove.onclick();
  assert.equal(db.has(a),true);assert.match(node('sceneFeedback').textContent,/3/);
  await remove.onclick();
  assert.equal(db.has(a),false);assert.equal(features.backgroundButtons.includes(a),false);
  assert.equal(features.sceneRules.some(r=>r.target===a),false);
  assert.deepEqual(events.map(e=>e.type),['studio-background-library-change','studio-scene-change']);
  assert.equal(events[0].detail.ruleCount,3);
  delete globalThis.document;
}
console.log('PASS background library: selective deletion, rule confirmation, atomic rollback, scene dialog, rename and replacement.');

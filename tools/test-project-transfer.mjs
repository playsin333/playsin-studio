import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const designer=new URL('../designer/',import.meta.url);
globalThis.fetch=async input=>new Response(await readFile(new URL(input,designer)));
const {defaultLobbyScene}=await import('../designer/lobby-layers.js');
const {bindProjectTransfer,decodeProject,encodeProject}=await import('../designer/transfer.js');
const {pendingKey}=await import('../designer/resume.js');
const {themeParts,originalSample}=await import('../designer/theme-parts.js');
const scenes=Object.fromEntries(['normal','win','loss'].map(slot=>[slot,defaultLobbyScene()]));
const project={scenes,features:{includePortrait:false},library:[]};
const old=await decodeProject(await encodeProject({...project,features:{hud:'forge',hudScale:85}},false));
assert.equal(old.features.hud,'forge');
assert.equal(themeParts(old).some(group=>group.key==='hud'),false);
const portrait={enabled:true,media:new Blob(['image'])};
assert.notEqual(originalSample({id:'portraits/common'},{...project,portrait}).media,portrait.media);
assert.equal(originalSample({id:'portraits/common'},{portrait}).media,portrait.media);
assert.equal((await decodeProject(await encodeProject(project,false))).activeScene,'normal');
const file=await encodeProject({...project,activeScene:'win'},false);
assert.equal((await decodeProject(file)).activeScene,'win');

// Drive the actual import, reset and undo actions against an isolated in-memory project.
const nodes=new Map();
function node(id){
  if(!nodes.has(id))nodes.set(id,{dataset:{},addEventListener(){},after(){},setAttribute(){},
    showModal(){this.open=true},close(){this.open=false}});
  return nodes.get(id);
}
globalThis.window={};
globalThis.location={reload(){}};
globalThis.MutationObserver=class{observe(){}};
globalThis.document={body:{dataset:{}},getElementById:node,querySelector:node,createElement:node};
const draft=structuredClone(scenes);
draft.loss.cards[0].x=16;
const matches=[{hero:'Io'}];
const db=new Map([['features',{matches}],['workspaceView',{scene:'normal'}],['scenes',scenes],
  [pendingKey,{id:'edit',scene:'loss',scenes:draft,widgets:{clock:true,widgets:{}}}],
  ['themeLibraryIndex',['saved']]]);
async function storage(mode,fn){
  const queue=[];
  function get(result){
    const request={result};
    queue.push(()=>request.onsuccess?.());
    return request;
  }
  const request=fn({
    count:key=>get(Number(db.has(key))),get:key=>get(structuredClone(db.get(key))),
    put:(value,key)=>db.set(key,structuredClone(value)),delete:key=>db.delete(key),
    openCursor(){
      const request={},rows=[...db.entries()];
      function step(){
        const row=rows.shift();
        request.result=row&&{key:row[0],value:structuredClone(row[1]),continue:()=>queue.push(step)};
        request.onsuccess();
      }
      queue.push(step);
      return request;
    }
  });
  for(const action of queue)action();
  return request.result;
}
bindProjectTransfer({storage,project:scenes,features:{}});
const picker=node('projectFile');
picker.files=[new File([file],'example.dotastudio')];
await picker.onchange({target:picker});
assert.ok(node('importProjectDialog').open,node('transferStatus').textContent);
await node('applyProject').onclick();
assert.equal(db.get('workspaceView').scene,'win');
assert.equal(db.get('features').includePortrait,false);
assert.deepEqual(db.get('features').matches,matches);
assert.equal(db.has(pendingKey),false);
db.set(pendingKey,{id:'edit2',scene:'win',scenes});
await node('undoImport').onclick();
assert.equal(db.has(pendingKey),false);
assert.equal(db.get('workspaceView').scene,'loss');
assert.equal(db.get('features').clock,true);
assert.deepEqual(db.get('scenes'),draft);
await node('confirmReset').onclick();
assert.equal(db.has('workspaceView'),false);
assert.deepEqual(db.get('features'),{matches});
await node('undoReset').onclick();
assert.equal(db.get('workspaceView').scene,'loss');
assert.deepEqual(db.get('scenes'),draft);
assert.deepEqual(db.get('themeLibraryIndex'),['saved']);
console.log('PASS project scene, pending edits, journal retention, import, reset and both undo paths.');

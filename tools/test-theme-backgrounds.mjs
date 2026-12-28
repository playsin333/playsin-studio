import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const designer=new URL('../designer/',import.meta.url);
globalThis.fetch=async input=>new Response(await readFile(new URL(input,designer)));
const {defaultLobbyScene}=await import('../designer/lobby-layers.js');
const {portableTheme,themeParts,playlistId,snapshotSource,themeKeys,themeUndoKey,themeTransaction,applyParts,undoParts}=await import('../designer/theme-parts.js');
const {encodeProject,decodeProject}=await import('../designer/transfer.js');
const {collectLiveScenes}=await import('../designer/live-scenes.js');

const slots=()=>Object.fromEntries(['normal','win','loss'].map(key=>[key,defaultLobbyScene()]));
const sceneIndex='sceneLibraryIndex',copy=async data=>decodeProject(await encodeProject(data,false));
const file=new File([await readFile(new URL('assets/studio.png',designer))],'First.png',{type:'image/png'});
const rows=['Первый','Второй','Только для правила','Личный'].map((name,i)=>({
  key:'scene:'+crypto.randomUUID(),origin:'normal',name,time:123+i,
  state:{...defaultLobbyScene(),...(i===0?{media:file}:{preset:['stock','torii','sunset','tide'][i]})}
}));
const [a,b,c,privateKey]=rows.map(r=>r.key);
const source={scenes:slots(),library:rows,features:{
  backgroundButtons:[b,a],pickerKey:'F9',pickerHidden:true,musicBackground:false,randomOnStart:true,
  shuffleBackgrounds:true,rotationSeconds:407,fadeBackground:true,visibleOnly:true,finishLoop:true,
  sceneHoldSeconds:90,backgroundDurations:{[b]:25,[privateKey]:99},sceneRulesLive:true,
  sceneRules:[{id:'one',target:b,outcome:'win'},{id:'two',target:c,outcome:'loss',enabled:false}],
  matches:[{hero:'Axe'}]
}};
const groups=themeParts(source);
assert.deepEqual(groups.map(g=>g.key),['playlist']);
const compact=portableTheme(source);
assert.deepEqual(compact.library.map(row=>row.key),[a,b,c]);
assert.equal(compact.features.matches,undefined);
assert.deepEqual(compact.features.backgroundDurations,{[b]:25});
const theme=await copy(compact);
assert.deepEqual(theme.features.backgroundButtons,[b,a]);
for(const flag of ['pickerKey','pickerHidden','musicBackground','randomOnStart','shuffleBackgrounds','rotationSeconds',
  'fadeBackground','visibleOnly','finishLoop','sceneHoldSeconds','sceneRulesLive'])assert.equal(theme.features[flag],source.features[flag]);
assert.deepEqual(theme.features.sceneRules.map(r=>[r.target,r.enabled]),[[b,true],[c,false]]);
assert.deepEqual(await theme.library[0].state.media.arrayBuffer(),await file.arrayBuffer());
const full=await copy(source);
assert.equal(full.library.length,4);
assert.equal(full.features.backgroundDurations[privateKey],99);
const clip=await copy(portableTheme({...source,features:{...source.features,afterClip:true}}));
assert.equal(clip.features.afterClip,true);assert.equal(clip.features.rotationSeconds,undefined);

// A built-in scene used by the menu keeps its picture when selected on its own.
const mixed={...source,scenes:slots(),features:{...source.features,backgroundButtons:['loss',a],
  backgroundNames:{loss:'Гроза'},backgroundDim:true,backgroundBrightness:0,clock:true}};
mixed.scenes.loss.preset='cinder';mixed.scenes.normal.preset='sunset';
const mixedParts=themeParts(mixed),only=new Set([playlistId]);
const menuOnly=await copy(portableTheme(mixed,mixedParts,only));
assert.equal(menuOnly.scenes.loss.preset,'cinder');assert.equal(menuOnly.scenes.normal.preset,'stock');
assert.equal(menuOnly.features.backgroundNames.loss,'Гроза');assert.equal(menuOnly.features.clock,false);
const plain=await copy(portableTheme(mixed,mixedParts,new Set(['background/backgroundDim'])));
assert.equal(plain.features.backgroundBrightness,0);
assert.deepEqual(plain.library,[]);assert.deepEqual(plain.features.backgroundButtons,[]);assert.deepEqual(plain.features.sceneRules,[]);
assert.equal(theme.features.backgroundBrightness,62);

// Simulate the IndexedDB request queue and commit/abort boundary, without any
// game, editor profile, network access or file writes.
const local={key:b,scene:'normal',time:rows[1].time,name:rows[1].name,media:''};
const prev={backgroundButtons:[b],sceneRules:[{target:b,outcome:'win'}],backgroundDurations:{[b]:17},
  afterClip:true,rotationMinutes:5,sceneRulesAtBuild:true,matches:[{hero:'Io'}],includeLobby:false};
const original=new Map([['features',prev],[sceneIndex,[local]],[b,{...defaultLobbyScene(),preset:'tide'}],['scenes',slots()]]);
let db=structuredClone(original);
const storage=async(mode,fn)=>{
  const pending=structuredClone(db),queue=[];
  let aborted=false;
  const store={transaction:{abort(){aborted=true}},
    get(key){const req={};queue.push(()=>{req.result=structuredClone(pending.get(key));req.onsuccess?.()});return req},
    delete(key){pending.delete(key)},put(value,key){pending.set(key,structuredClone(value))},
    add(value,key){if(pending.has(key))throw Error('Duplicate key');this.put(value,key)}};
  const request=fn(store);
  for(const action of queue)action();
  if(aborted)throw Error('Transaction aborted');
  if(mode==='readwrite')db=pending;
  return request.result;
};
const apply=(data=theme,ids=only)=>themeTransaction(storage,'readwrite',themeKeys,(s,v)=>
  applyParts(s,v,{features:{},scenes:slots()},themeParts(data),ids,data,false));
const undo=()=>themeTransaction(storage,'readwrite',[...themeKeys,themeUndoKey],undoParts);
// Only the gallery knows the provenance of its original local snapshots.
const ours=await copy(compact);
for(const row of compact.library){
  ours.library.find(r=>r.key===row.key).themeSource=snapshotSource(row);
  db.set(row.key,row.state);
}
db.set(sceneIndex,compact.library.map(({key,name,time,origin})=>({key,name,time,scene:origin})));
const localDb=structuredClone(db);
await apply(ours);assert.deepEqual(db.get(sceneIndex),localDb.get(sceneIndex));
await undo();assert.deepEqual(db,localDb);
db.get(sceneIndex).find(r=>r.key===b).time++;
await apply(ours);
assert.equal(db.get(sceneIndex).length,4);assert.notEqual(db.get('features').backgroundButtons[0],b);
assert.equal(db.get('features').backgroundButtons[1],a);
db=structuredClone(original);
await apply();
const next=db.get('features'),[fresh,second]=next.backgroundButtons;
assert.notEqual(fresh,b);assert.equal(second,a);assert.equal(db.get(b).preset,'tide');
assert.equal(db.get(fresh).preset,'torii');assert.equal(db.get(sceneIndex).length,4);
assert.equal(next.sceneRules[0].target,fresh);assert.equal(next.sceneRules[1].target,c);
assert.deepEqual(next.backgroundDurations,{[fresh]:25});
assert.equal(next.afterClip,undefined);assert.equal(next.sceneRulesAtBuild,false);
assert.equal(next.includeLobby,false);assert.deepEqual(next.matches,prev.matches);
const live=await collectLiveScenes(storage,next,db.get('scenes'));
assert.deepEqual(live.buttons.map(i=>live.scenes[i].key),[fresh,a]);
assert.equal(live.scenes[live.rules[0].target].key,fresh);
await undo();assert.deepEqual(db,original);

await apply();const edited=db.get('features').backgroundButtons[0];
db.get(sceneIndex).find(r=>r.key===edited).time++;
db.get(sceneIndex).push({key:privateKey,name:'После применения',time:999,scene:'normal'});
db.set(privateKey,slots().normal);db.get('features').matches.push({hero:'Puck'});
await undo();
assert.deepEqual(db.get(sceneIndex).map(r=>r.key),[edited,b,privateKey]);
assert(db.has(edited)&&db.has(privateKey));assert.equal(db.get('features').matches.length,2);
db=structuredClone(original);
await apply();const firstApply=structuredClone(db);await apply();
assert.deepEqual(db.get(sceneIndex),firstApply.get(sceneIndex));
await undo();firstApply.delete(themeUndoKey);assert.deepEqual(db,firstApply);
db=structuredClone(original);
await apply(mixed,new Set(['widgets/clock']));
assert.deepEqual(db.get(sceneIndex),original.get(sceneIndex));assert.deepEqual(db.get('features').backgroundButtons,[b]);
await undo();assert.deepEqual(db,original);
await assert.rejects(apply({...theme,library:[]}),/снимков/);assert.deepEqual(db,original);
db.set(c,{local:true}); // A pre-existing record is missing from the index.
const beforeAbort=structuredClone(db);
await assert.rejects(apply(),/Duplicate key/);assert.deepEqual(db,beforeAbort);
db=new Map();await apply();await undo();assert.equal(db.size,0);
console.log('PASS theme playlist, portable media, full backup, slot dependencies, collision remapping, repeat apply, selective undo and abort.');

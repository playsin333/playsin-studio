import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const local=new URL('../designer/',import.meta.url);
globalThis.fetch=async input=>new Response(await readFile(new URL(input,local)));
const {heroCatalog}=await import('../designer/abilities-pack.js');
const {setHero,fromGame,readRecipe,recipe,matches,summary,bindHeroMixer,changeStyle}=await import('../designer/hero-mixer.js');
assert.equal(heroCatalog.length,128);
const base=fromGame(null);
for(const [name,alias] of [['chaos_knight','цк'],['wisp','Висп'],['ogre_magi','Огр']]){
  assert.ok(matches(heroCatalog.find(h=>h.key===name),alias));
}
for(const {key} of heroCatalog){
  for(const style of ['1','2']){
    const edit={base:'0',pick:setHero(base.pick,key,style)};
    assert.equal(summary(edit.pick)[0],127);
    assert.deepEqual(readRecipe(recipe(edit)),edit);
    assert.deepEqual(Object.keys(recipe(edit).overrides),[key]);
  }
}
let all='1'.repeat(128);
all=setHero(setHero(all,'wisp','2'),'ogre_magi','2');
assert.deepEqual(summary(all),[0,126,2]);
const mix=recipe(fromGame(all));
assert.deepEqual(mix,{format:'playsin-heroes-1',base:'fernando',overrides:{ogre_magi:'verity',wisp:'verity'}});
assert.equal(readRecipe(JSON.parse(JSON.stringify(mix))).pick,all);
assert.equal(summary(setHero(all,'chaos_knight','0'))[0],1);
const matched=changeStyle(fromGame(all),'2');
assert.equal(matched.pick,'2'.repeat(128));
assert.deepEqual(recipe(matched).overrides,mix.overrides);
assert.deepEqual(readRecipe(recipe(matched)),matched);
assert.deepEqual(changeStyle(matched,'1'),fromGame(all));
assert.deepEqual(summary(changeStyle(matched,'0').pick),[126,0,2]);
assert.deepEqual(changeStyle(matched,'0',false),base);
assert.throws(()=>changeStyle(matched,'3'));
for(const bad of [{},{...mix,overrides:{wisp:'test'}},{...mix,overrides:{not_a_hero:'original'}},{...mix,base:3},{...mix,overrides:[]}])
  assert.throws(()=>readRecipe(bad));
console.log('PASS 256 hero overrides, common styles, exceptions, aliases, sharing and invalid recipes');

// Drive the real editor through a local bridge stub. A V8 recipe must be
// applicable without changing any hero, even when it contains exceptions.
const nodes=new Map();
const element=()=>({value:'',dataset:{},classList:{toggle(){}},querySelectorAll:()=>[],
  addEventListener(name,fn){this[name]=fn},after(){},append(){},setAttribute(){},getAttribute(){}});
function get(id){
  if(!nodes.has(id))nodes.set(id,element());
  return nodes.get(id);
}
globalThis.document={createElement:element,getElementById:get,querySelector:get};
let draft=null;
globalThis.localStorage={getItem:()=>draft,setItem:(_,text)=>{draft=text},removeItem(){draft=null}};
const styleButtons=['0','1','2'].map(()=>({...element(),querySelector:element}));
get('mixBase').querySelectorAll=()=>styleButtons;
const roster=[];
get('mixRoster').append=row=>roster.push(row);
let receive,command;
globalThis.window={chrome:{webview:{addEventListener(_,fn){receive=fn},postMessage(msg){command=msg}}}};
bindHeroMixer();
get('mixFilter').value='all';
get('[data-page="mixer"]').click();
assert.equal(command,'heroMixer:status');
const old={hash:'old',selection:all,updateAvailable:true};
const reply=(state,extra={})=>receive({data:{type:'heroMixer',available:true,running:false,state,...extra}});
reply(old);
assert.equal(get('mixApply').textContent,'Обновить модели');
assert.equal(get('mixApply').disabled,false);
assert.equal(get('mixReset').disabled,true);
get('mixApply').onclick();
assert.equal(command,'heroMixer:apply:old:'+all);
reply({hash:'new',selection:all,rollback:true},{success:true});
assert.equal(get('mixApply').disabled,true);
get('mixRestore').onclick();
assert.equal(command,'heroMixer:undo:new:');
reply({...old,rollback:true},{success:true});
assert.equal(get('mixApply').disabled,false);
for(const state of [{...old,disabled:true},{...old,occupied:true}]){reply(state);assert.equal(get('mixApply').disabled,true);}
reply(old,{running:true});
assert.equal(get('mixApply').disabled,true);
console.log('PASS unchanged recipe update, undo and game/slot guards');
reply(old);
get('mixFilter').value='exceptions';get('mixFilter').onchange();
get('mixSearch').value='висп';get('mixSearch').oninput();
assert.equal(roster.filter(row=>!row.hidden).length,1);
styleButtons[1].onclick();
assert.equal(get('mixUndo').disabled,true,'click active style keeps overrides');
styleButtons[2].onclick();
assert.equal(get('mixSearch').value,'висп');
assert.equal(get('mixFilter').value,'exceptions');
assert.equal(roster.filter(row=>!row.hidden).length,1);
assert.deepEqual(recipe(JSON.parse(draft)).overrides,mix.overrides);
get('mixApply').onclick();
assert.equal(command,'heroMixer:apply:old:'+matched.pick);
reply({hash:'same-style',selection:matched.pick},{success:true});
assert.ok(!get('mixExceptions').hidden);
assert.deepEqual(recipe(JSON.parse(draft)).overrides,mix.overrides);
styleButtons[0].onclick();
assert.deepEqual(summary(JSON.parse(draft).pick),[126,0,2]);
get('mixClear').onclick();
assert.equal(get('mixExceptions').hidden,true);
assert.equal(JSON.parse(draft).pick,base.pick);
get('mixUndo').onclick();
assert.deepEqual(recipe(JSON.parse(draft)).overrides,mix.overrides);
get('mixKeep').checked=false;get('mixKeep').onchange();
styleButtons[0].onclick();
assert.deepEqual(recipe(JSON.parse(draft)).overrides,mix.overrides);
styleButtons[1].onclick();
assert.equal(JSON.parse(draft).pick,'1'.repeat(128));
assert.equal(get('mixKeep').checked,true);
console.log('PASS style changes preserve exceptions, search, filters and overrides after installation, clear and undo');

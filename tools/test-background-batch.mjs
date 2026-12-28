import assert from 'node:assert/strict';
import {favoriteEntries,gridEntries,importBackgrounds,localEntries} from '../designer/background-batch.js';

const file=(name,text=name,type='video/webm')=>new File([text],name,{type});
const source=[file('one.webm'),file('broken.webm'),file('duplicate.webm','one.webm'),
  file('two.webm'),file('illegal.doc','data','text/plain')];
const base={preset:'stock',loop:{start:2,end:4},cards:['stock'],media:file('old.webm')};
const fixture=()=>{
  const controller=new AbortController(),cache=new Map(),saved=[],prompts=[];
  return {
    controller,cache,saved,prompts,base,
    entries:localEntries(source),left:20,seen:new Map(),signal:controller.signal,
    progress(){},approve(n,details){prompts.push({n,details});return true},
    commit(rows){saved.push(...rows)},
    async inspect({media}){if(media?.name==='broken.webm')throw Error('decode');return {src:'data:,'}}
  };
};
{
  const options=fixture();
  assert.equal((await importBackgrounds(options)).added,2);
  assert.deepEqual(options.saved.map(({row})=>row.name),['one','two']);
  assert.equal(options.prompts.length,1);assert.equal(options.prompts[0].n,2);
  for(const name of ['broken.webm','duplicate.webm','illegal.doc'])assert(options.prompts[0].details.includes(name));
  assert.equal(options.cache.size,2);
  assert(options.saved.every(({row,state})=>row.key.startsWith('scene:')&&!state.loop));
  assert.equal(base.loop.start,2);
}
{
  const options=fixture();
  options.left=1;
  const url=URL.createObjectURL(new Blob(['temporary thumbnail']));
  options.inspect=async()=>({src:url});
  options.approve=(n,details)=>{assert.equal(n,1);assert.match(details,/нет места/);return false};
  assert.equal((await importBackgrounds(options)).added,0);
  assert.equal(options.saved.length+options.cache.size,0);
  await assert.rejects(fetch(url));
}
{
  const options=fixture();
  options.entries=localEntries([source[1]]);
  assert.match((await importBackgrounds(options)).message,/broken.webm/);
  assert.equal(options.saved.length+options.prompts.length+options.cache.size,0);
  options.entries=localEntries([source[0]]);options.commit=()=>{throw Error('storage')};
  await assert.rejects(importBackgrounds(options),/storage/);
  assert.equal(options.cache.size,0);
}
{
  const options=fixture(),calls=[];
  options.entries=gridEntries('12,wrong; https://gridstudio.me/customize?background=42 12 70',async id=>{
    calls.push(id);if(id==='42')throw Error('Ошибка сервера');
    return file('GridStudio '+id+'.webm');
  });
  assert.equal((await importBackgrounds(options)).added,2);
  assert.deepEqual(calls,['12','42','70']);
  assert.match(options.prompts[0].details,/wrong.*\n.*42.*Ошибка сервера.*\n.*повтор/);
  assert.deepEqual(options.saved.map(({row})=>row.name),['GridStudio 12','GridStudio 70']);
}
{
  const options=fixture();
  const shelf=new Map([['film',{media:file('film.webm'),loop:{start:0,end:1}}],
    ['builtIn',{media:null,preset:'stock'}]]);
  options.entries=favoriteEntries([{key:'film',title:'Фильм'},{key:'missing',title:'Стёртый'},{key:'builtIn',title:'Тема'}],
    async(mode,read)=>{assert.equal(mode,'readonly');return read(shelf)});
  assert.equal((await importBackgrounds(options)).added,2);
  assert.deepEqual(options.saved[0].state.loop,{start:0,end:1});
  assert.equal(options.saved[1].state.media,null);
  assert.equal(options.saved[1].state.loop,undefined);
  assert.equal(base.media.name,'old.webm');
  assert.match(options.prompts[0].details,/Стёртый/);
}
{
  const options=fixture();
  options.inspect=async()=>{options.controller.abort();return {src:'data:,'}};
  await assert.rejects(importBackgrounds(options),{name:'AbortError'});
  assert.equal(options.saved.length+options.cache.size,0);
}
console.log('PASS batch import, mixed files, partial GridStudio, duplicates, slots, favorites, cancellation and rollback.');

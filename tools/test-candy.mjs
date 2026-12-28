import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const designer=new URL('../designer/',import.meta.url);
globalThis.fetch=async input=>new Response(await readFile(new URL(input,designer)));
const {defaultLobbyScene}=await import('../designer/lobby-layers.js');
const {encodeProject,decodeProject}=await import('../designer/transfer.js');
const {widgetEntries,widgetSpecs}=await import('../designer/widgets.js');
const {makePack}=await import('../designer/pack.js');

// A saved project and a library scene with the old feature, both widgets and history.
const matches=[{time:1777777777,hero:'Puck',ranked:true,score:'5/3/8',items:[],result:'win'}];
const widgets={shop:true,candies:true,patch:true,layouts:{normal:{candies:{x:140},shop:{y:220},patch:{x:315}}}};
const features={accept:true,candy:true,prior:17,sessions:{1234:{rolls:5,dates:[]}},widgets,matches};
const {cards}=defaultLobbyScene();
const scene={preset:'stock',attachment:null,cards,widgetSnapshot:{widgets}};
const scenes={normal:scene,win:scene,loss:scene};
const library=[{name:'Legacy',time:1234,origin:'normal',state:scene}];
const raw={media:[],withHistory:true,features,scenes,library};
const description=Buffer.from(JSON.stringify(raw)),length=Buffer.alloc(4);
length.writeUInt32LE(description.length);
const legacy=new Blob(['DSTUDIO7',length,await crypto.subtle.digest('SHA-256',description),description]);
const loaded=await decodeProject(legacy);
assert.deepEqual(loaded.features.matches,matches);
assert.equal(loaded.features.accept,true);
for(const key of ['prior','sessions','candy'])assert(!Object.hasOwn(loaded.features,key));
for(const source of [loaded.features,loaded.library[0].state.widgetSnapshot,loaded.scenes.normal.widgetSnapshot]){
  assert.equal(source.widgets.patch,true);
  assert.deepEqual(source.widgets.layouts.normal,{patch:{x:315}});
  for(const key of ['shop','candies'])assert(!Object.hasOwn(source.widgets,key)&&!Object.hasOwn(widgetSpecs,key));
}
assert.deepEqual(widgetEntries(features).map(x=>x.key),['patch']);
for(const history of [true,false]){
  const saved=await encodeProject({...loaded,features},history);
  assert.doesNotMatch(await saved.text(),/"(candy|prior|sessions|candies|shop)"/);
  const restored=await decodeProject(saved);
  assert.deepEqual(restored.features.matches,history?matches:undefined);
}

// Exercise all six compiled layouts. A legacy project must not revive the worker
// or include the seasonal page, even with cached settings or a previous host.
globalThis.playsinCandyAddress='http://retired.invalid/';
const movie=new Blob(['test']);
const live={rules:[],scenes:[{slot:'normal',state:scene,title:'Main'}],movie:async()=>movie};
const panelSkins={nav:{transparent:true}};
for(const [video,options,extra] of [
  [null,{}],[movie,{}],[movie,{panelSkins}],
  [null,{live}],[null,{live,panelSkins}],[null,{live},{dashboardBackground:true}]
]){
  const zip=await makePack(cards,video,{...features,...extra},options);
  const bytes=Buffer.from(await zip.arrayBuffer());
  assert(bytes.includes('StudioWidget_patch'));
  assert(bytes.includes('popup_accept_match'));
  for(const marker of ['StudioWidget_shop','StudioWidget_candies','CandyShopPage','candy/count/',
    'playsin_candy_count','ancient_candy_tracker','page_dark_carnival_candy_shop','retired.invalid',
    'DS_BOX_','DS_TEXT_','DS_MATCH_'])assert(!bytes.includes(marker),marker);
}
await assert.rejects(makePack([],null,{includeLobby:false,candy:true}),/Выберите/);
console.log('PASS retired shop omitted from imported projects, backups, scene snapshots and six packaged lobby layouts');

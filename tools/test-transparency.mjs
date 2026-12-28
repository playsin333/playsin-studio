import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {bindTransparency,transparencyOptions} from '../designer/transparent-lobby.js';
import {defaultLobbyScene} from '../designer/lobby-layers.js';

const root=new URL('../designer/',import.meta.url);
globalThis.fetch=async input=>new Response(await readFile(new URL(input,root)));
const {collectLiveScenes}=await import('../designer/live-scenes.js');
const {makePack}=await import('../designer/pack.js');
const project={normal:defaultLobbyScene(),win:defaultLobbyScene(),loss:defaultLobbyScene()};
const scene={value:'win',options:Object.keys(project).map(value=>({value,text:value}))};
const settings={sceneRulesLive:true,sceneRules:[{target:'win',outcome:'win'}]};
let select,saved=true;
globalThis.Option=class {};
globalThis.document={
  getElementById:()=>scene,
  createElement(type){
    const node={append(){},setAttribute(){},add(){}};
    if(type==='select')select=node;
    return node;
  }
};
const controller=bindTransparency({after(){}},settings,async()=>saved,{
  model:(slot=scene.value)=>project[slot],
  async setSceneTransparency(key,enabled,slot=scene.value){
    const skins=project[slot].panelSkins??={};
    if(enabled)skins[key]={transparent:true};else delete skins[key];
    return true;
  }
},()=>controller.sync(true));

async function build(){
  const live=await collectLiveScenes(async()=>[],settings,project);
  live.movie=async()=>(await fetch('assets/neutral.webm')).blob();
  const {cards,panelSkins}=live.scenes[0].state;
  return Buffer.from(await (await makePack(cards,null,settings,{live,panelSkins})).arrayBuffer());
}

controller.sync(true);
assert.equal(select.disabled,true);
assert.equal(select.value,'normal');
const original=await build();
assert(await controller.set('profile',true));
assert.equal(scene.value,'win');
assert.equal(project.win.panelSkins,undefined);
assert.deepEqual(controller.activeKeys(),['profile']);
assert((await build()).includes('mini_showcase\0'));
assert(await controller.set('profile',false));
assert((await build()).equals(original));
settings.sceneRulesLive=false;
controller.sync(true);
assert.equal(select.disabled,false);
assert.equal(select.value,'win');
saved=false;
assert.equal(await controller.set('compactRanked',true),false);
assert.deepEqual(controller.activeKeys(),[]);
saved=true;
for(const [key] of transparencyOptions)assert(await controller.set(key,true));
assert.equal(controller.activeKeys().length,5);
settings.sceneRulesLive=true;
controller.sync(true);
assert.deepEqual(controller.activeKeys(),['dashboardBackground','compactRanked']);
assert.equal(project.win.panelSkins.play.transparent,true);
console.log('PASS scene-specific transparency, shared live panel export, disabling and save failure.');

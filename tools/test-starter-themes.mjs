import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const designer=new URL('../designer/',import.meta.url);
globalThis.fetch=async input=>new Response(await readFile(new URL(input,designer)));
const {makePack}=await import('../designer/pack.js');
const {wallpaperKey}=await import('../designer/lobby-presets.js');
const {defaultLobbyScene}=await import('../designer/lobby-layers.js');
const {portableTheme,themeParts}=await import('../designer/theme-parts.js');
const {encodeProject,decodeProject}=await import('../designer/transfer.js');
const {widgetEntries}=await import('../designer/widgets.js');
// Compatibility fixtures for projects saved in versions up to 2.1.3.
const themes=['tide','cinder','torii'].map(preset=>{
  const scenes=Object.fromEntries(['normal','win','loss'].map(slot=>[slot,{...defaultLobbyScene(),preset}]));
  if(preset!=='torii')for(const s of Object.values(scenes))for(const c of s.cards)c.visible=false;
  return {preset,data:{scenes,features:{clock:true,widgets:{date:true}},library:[]}};
});
const source=await readFile(new URL('themes.js',designer),'utf8');
assert.doesNotMatch(source,/starterThemes|starter-themes|Готовые наборы/);
for(const {preset,data} of themes){
  for(const [suffix,signature] of [['webm','1a45dfa3'],['webp','52494646']]){
    const media=await readFile(new URL('../designer/assets/'+preset+'.'+suffix,import.meta.url));
    assert.equal(media.subarray(0,4).toString('hex'),signature);
  }
  const copy=await decodeProject(await encodeProject(portableTheme(data),false));
  const clean=['tide','cinder'].includes(preset);
  if(clean){
    const movie=await readFile(new URL('assets/'+wallpaperKey(copy.scenes.normal.preset)+'.webm',designer));
    const blob=new Blob([movie],{type:'video/webm'});
    const result=await makePack(copy.scenes.normal.cards,blob,{...copy.features,includeLobby:true});
    const bytes=Buffer.from(await result.arrayBuffer());
    assert.ok(bytes.includes(movie),'Movie missing in game archive '+preset);
    assert.ok(bytes.includes(Buffer.from('dashboard_page_home')),'Home scene missing in '+preset);
  }
  assert.deepEqual(themeParts(copy).map(g=>g.key),clean?['background','layout','widgets']:['background','widgets']);
  for(const slot of ['normal','win','loss']){
    assert.equal(copy.scenes[slot].preset,preset);
    assert.ok(copy.scenes[slot].cards.every(c=>c.visible!==clean));
    const entries=widgetEntries(copy.features,slot);
    assert.ok(entries.length>=2);
    for(const a of entries)for(const b of entries){
      if(a!==b)assert.ok(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y);
    }
  }
}
// A saved project can still use its original background after the gallery changes.
for(const preset of ['aurora','sunset']){
  const data=structuredClone(themes[2].data);
  for(const scene of Object.values(data.scenes))scene.preset=preset;
  const restored=await decodeProject(await encodeProject(portableTheme(data),false));
  for(const slot of ['normal','win','loss'])assert.equal(restored.scenes[slot].preset,preset);
  assert.equal(wallpaperKey(preset),preset);
}
console.log('PASS legacy project backgrounds survive the removal of starter packs.');

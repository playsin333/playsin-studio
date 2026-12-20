import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const designer=new URL('../designer/',import.meta.url);
globalThis.fetch=async input=>new Response(await readFile(new URL(input,designer)));
const {makePack}=await import('../designer/pack.js');
const {wallpaperKey}=await import('../designer/lobby-presets.js');
const {starterThemes}=await import('../designer/starter-themes.js');
const {portableTheme,themeParts}=await import('../designer/theme-parts.js');
const {encodeProject,decodeProject}=await import('../designer/transfer.js');
const {widgetEntries}=await import('../designer/widgets.js');
const themes=starterThemes();
assert.deepEqual(themes.map(x=>x.preset),['tide','cinder','torii']);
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
console.log('PASS three offline starter themes, preview and video assets, all scenes, widget placement portable projects and lossless exports of both new movies.');

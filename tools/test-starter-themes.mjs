import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
globalThis.fetch=async input=>new Response(await readFile(input));
const {starterThemes}=await import('../designer/starter-themes.js');
const {portableTheme,themeParts}=await import('../designer/theme-parts.js');
const {encodeProject,decodeProject}=await import('../designer/transfer.js');
const {widgetEntries}=await import('../designer/widgets.js');
const themes=starterThemes();
assert.equal(themes.length,3);
for(const {preset,data} of themes){
  const copy=await decodeProject(await encodeProject(portableTheme(data),false));
  assert.deepEqual(themeParts(copy).map(g=>g.key),['background','widgets']);
  for(const slot of ['normal','win','loss']){
    assert.equal(copy.scenes[slot].preset,preset);
    const entries=widgetEntries(copy.features,slot);
    assert.ok(entries.length>=2);
    for(const a of entries)for(const b of entries){
      if(a!==b)assert.ok(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y);
    }
  }
}
console.log('PASS three offline starter themes, all scenes, widget placement and portable projects.');

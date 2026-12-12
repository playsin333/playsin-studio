import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
const root=new URL('../designer/',import.meta.url);
const file=path=>readFile(new URL(path,root));
globalThis.fetch=async input=>new Response(await file(input));
const {heroCatalog,abilityByKey,heroIconByKey}=await import('../designer/abilities-pack.js');
const {catalogue,labelTables}=await import('../designer/label-values.js');
const {patchLanguage}=await import('../designer/english.js');
const {ruleHeroKey}=await import('../designer/scene-rules.js');
const {feedRow}=await import('../designer/match-feed.js');
const {makePack}=await import('../designer/pack.js');
const [hero,...other]=heroCatalog.filter(h=>h.key==='bex'||h.id===150);
assert.equal(other.length,0);
assert.equal(hero.id,150);
assert.equal(hero.title,'Bex & Bogg');
assert.equal(heroIconByKey.get('bex').path,'panorama/images/heroes/npc_dota_hero_bex_png.vtex_c');
assert.deepEqual(hero.hudSlots,['bex_cosmic_horrors','bex_eldritch_grasp','bex_shriek',null,null,'bex_howling_mass']);
for(const label of ['Bex & Bogg','Бекс','Бэкс','Богг','npc_dota_hero_bex'])assert.equal(ruleHeroKey(label),'bex');
assert.ok((await file(hero.icon)).length>500);
assert.equal(hero.abilities.length,8);
const customLabels={ru:{},en:{}};
for(const [slot,key] of hero.abilities.entries()){
  const row=abilityByKey.get(key);
  assert.deepEqual(hero.slots[key],[slot+1]);
  assert.equal(row.path,'panorama/images/spellicons/'+key+'_png.vtex_c');
  assert.ok((await file(row.icon)).length>500);
  for(const suffix of ['','_Description']){
    const token='DOTA_Tooltip_Ability_'+key+suffix;
    for(const lang of ['ru','en']){
      assert.ok(catalogue.get(token)[lang]);
      customLabels[lang][token]='Test '+key;
    }
  }
}
for(const [source,,tokens] of labelTables({customLabels},new Map())){
  if(!tokens.size)continue;
  const raw=gunzipSync(await file('modules/'+source+'.txt.gz')).toString('utf8');
  assert.ok(patchLanguage(raw,tokens).includes('Test bex_shriek'));
}
const packed=await makePack([],null,{includeLobby:false,customLabels});
assert.ok(Buffer.from(await packed.arrayBuffer()).includes('Test bex_engorge'));
const match=feedRow({heroId:150,score:'1 / 2 / 3',matchId:'15001',ranked:true,time:1700000000,result:'win'},new Map(heroCatalog.map(h=>[h.id,h.title])));
assert.equal(match.hero,hero.title);
console.log('PASS Bex & Bogg, 8 icons, ability slots, both languages, export, aliases, match history.');

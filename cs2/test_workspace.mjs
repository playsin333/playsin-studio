// Run with node cs2/test_workspace.mjs. No WebView, registry or game is used.
import assert from 'node:assert/strict';
import {results} from './ui/search.js';
import {players} from './ui/profiles.js';
import {applicationOptions,tones,visibleMedia,legacyBanner} from './ui/workspace-model.js';

const defaults={tone:'graphite',compactUI:false,startPage:'last',lessMotion:false};
assert.deepEqual(applicationOptions(null,null,'cs2'),defaults);
assert.deepEqual(applicationOptions(null,null,'dota'),defaults);
assert.deepEqual(tones[defaults.tone],['Чёрно-белая','#f5f5f5']);
assert.equal(tones.mint[1],'#66e4bc');
assert.equal(applicationOptions({tone:'mint'},null,'dota').tone,'mint');
const prev={tint:'blue',compactUI:true,startPage:'cs2',playRate:'still'};
assert.deepEqual(applicationOptions({},prev,'cs2','olive',true),{tone:'ice',compactUI:true,startPage:'cs2',lessMotion:true});
assert.equal(applicationOptions({},prev,'dota','olive').tone,'olive');
for(const [id,tone] of Object.entries({mint:'graphite',peach:'copper',blue:'ice',violet:'violet'})){
  assert.equal(applicationOptions({},{tint:id},'cs2').tone,tone);
}
for(const tone of Object.keys(tones)){
  for(const startPage of ['last','cs2','dota']){
    const shared={...defaults,tone,startPage};
    for(const game of ['cs2','dota'])assert.deepEqual(applicationOptions(shared,prev,game,'olive',true),shared);
  }
}
assert.deepEqual(applicationOptions({tone:'__proto__',compactUI:1,startPage:'game',lessMotion:'false'},{tint:'constructor'},'dota','typo'),defaults);
const sources=[{id:'my-own-gif'},{id:'paris'},{id:'pinterest'},{id:legacyBanner}];
assert.deepEqual(visibleMedia(sources),sources.slice(0,3));
assert.deepEqual(visibleMedia(sources,legacyBanner),sources);
assert.equal(sources.length,4);

let cs=true,record=[];
const base=[['Мои темы','Раздел',()=>record.push('themes'),'themes'],
  ['Лобби','Раздел',()=>record.push('dota lobby'),'lobby'],
  ['Настройки','Раздел',()=>assert.fail('two settings routes'),'settings'],
  ['Axe','Герои и иконки',()=>record.push('axe'),'акс']];
const actions={isCS:()=>cs,choose:(enabled,page)=>{cs=enabled;record.push(enabled?page:'dota')},
  target:(id,arg)=>record.push(arg===undefined?id:[id,arg]),settings:(tab,panel)=>record.push(['settings',tab,panel])};
function match(s){
  const words=s.split(/\s+/);
  return results(base,s,actions).filter(([title,group,,keys])=>{
    const text=[title,group,keys].join(' ').toLowerCase().replace(/ё/g,'е');
    return words.every(w=>text.includes(w));
  });
}
function go(s){
  const answers=match(s);assert.ok(answers.length,s);
  record=[];answers[0][2]();return record;
}
assert.equal(match('').length,8);
assert.equal(match('кс2 виджеты').length,0);
assert.deepEqual(go('убрать фон'),['lobby']);
assert.deepEqual(go('лобби'),['lobby']);
assert.deepEqual(go('мои темы'),['dota','themes']);
assert.equal(match('').length,3);
assert.deepEqual(go('лобби'),['dota lobby']);
assert.deepEqual(go('форма радара'),['hud','radar']);
assert.deepEqual(go('акс'),['dota','axe']);
assert.deepEqual(go('кс2 лобби'),['lobby']);
assert.deepEqual(go('цвет акцента'),[['settings','general',undefined]]);
assert.deepEqual(go('история cfg'),[['settings','cs2','cfg']]);
assert.deepEqual(go('файлы игры'),[['settings','cs2','health']]);
assert.deepEqual(go('мои копии'),[['settings','cs2','copies']]);
assert.deepEqual(go('как установить фон'),[['settings','guide',undefined]]);
assert.deepEqual(go('настройки dota 2'),[['settings','dota',undefined]]);
assert.equal(match('настройки').filter(([title])=>title==='Настройки').length,1);
for(const [alias,id] of Object.entries({'кибернетическийковёр':null,донк:'donk',зиву:'zywoo',ропс:'ropz',монеси:'m0nesy',симпл:'s1mple',нико:'niko'})){
  if(id)assert.deepEqual(go(alias),['pros',['player',id]]);else assert.equal(match(alias).length,0);
}
for(const player of players)assert.deepEqual(go(player.name.toLowerCase()),['pros',['player',player.id]],player.name);
console.log('PASS · common preferences, migration, user backgrounds, cross-game search and '+players.length+' player routes');

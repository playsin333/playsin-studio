import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// Designer modules read the same offline JSON catalogues in WebView.
globalThis.fetch = async url => new Response(await readFile(url));
const {normaliseSceneRules, lastJournalMatch, sceneRuleResult} = await import('../designer/scene-rules.js');
const {encodeProject, decodeProject} = await import('../designer/transfer.js');
const keys = new Set(['normal', 'win', 'loss']);
const base = {hero:'', outcome:'any', target:'win', enabled:true};
const night = {...base, id:'night', time:{start:'22:00', end:'06:00'}};
const minute = {...base, id:'minute', time:{start:'23:17'}, target:'loss'};
const sfWin = {...base, id:'sf-win', hero:'Shadow Fiend', outcome:'win'};
const sfWinNight = {...sfWin, id:'sf-win-night', time:night.time, target:'loss'};
const match = {hero:'Nevermore', outcome:'win'};
const resolve = (rules, minute, match) => sceneRuleResult(rules, match, keys, minute);
for(const [clock, expected] of [['21:59',false],['22:00',true],['23:59',true],['00:00',true],['05:59',true],['06:00',false],['',false]]){
  assert.equal(!!resolve([night], clock, null).rule, expected, clock);
}
const daytime={...night,time:{start:'09:00',end:'11:30'}};
for(const [clock,expected] of [['08:59',false],['09:00',true],['11:29',true],['11:30',false]])
  assert.equal(!!resolve([daytime],clock,null).rule, expected, clock);
assert.equal(resolve([minute], '23:16').rule,null);
assert.equal(resolve([minute], '23:17').rule,minute);
assert.equal(resolve([minute], '23:18').rule,null);
assert.deepEqual(resolve([sfWinNight,night,sfWin], '01:00', match).matching, [sfWinNight,night,sfWin]);
assert.equal(resolve([sfWinNight,night,sfWin], '07:00', match).rule, sfWin);
assert.equal(resolve([sfWinNight,night,sfWin], '01:00', null).rule, night);
assert.equal(resolve([sfWinNight,night,sfWin], '01:00', {hero:'Nevermore',outcome:null}).rule, night);
assert.equal(resolve([sfWinNight,night,sfWin], '01:00', {hero:'',outcome:'win'}).rule, night);
assert.equal(resolve([sfWin], '', {hero:'npc_dota_hero_nevermore',outcome:'win'}).rule,sfWin);
const disabled = {...night,enabled:false}, removed = {...night,target:'scene:00000000-0000-4000-8000-000000000010'};
assert.equal(resolve([disabled,removed,minute], '23:17').rule,minute);
assert.deepEqual(resolve([removed], '23:17').skipped,['night']);
assert.equal(resolve([sfWin], '12:00', null).target,'normal');
const row = (hero,result,time) => ({hero,result,time});
assert.equal(lastJournalMatch([row('Axe','loss',200)],100),null);
assert.deepEqual(lastJournalMatch([row('Puck','win',10),row('Axe','win',10)],100),{hero:'',outcome:'win',time:10,tied:true});
const invalidTimes=[{}, {start:'5:00'}, {start:'23:60'}, {start:'12:00',end:'24:00'}, {start:'11:00',end:'11:00'}];
for (const time of invalidTimes) assert.equal(normaliseSceneRules([{...sfWin,time}]).length,0);
assert.deepEqual(normaliseSceneRules([sfWin]),[sfWin]);
assert.deepEqual(normaliseSceneRules([base]),[]);
const cards=Array.from({length:3},()=>({x:10,y:10,w:10,visible:true}));
const scenes=Object.fromEntries([...keys].map(k=>[k,{preset:'stock',cards}]));
const rules = [sfWinNight, minute, night, sfWin];
const project={features:{sceneRules:rules,sceneRulesAtBuild:true},scenes,library:[]};
const restored=await decodeProject(await encodeProject(project,false));
assert.deepEqual(restored.features.sceneRules,rules);
assert.equal(restored.features.sceneRulesAtBuild,true);
console.log('PASS time boundaries, daily minute, overnight and day ranges, missing/partial data, conflicting records, priority, disabled/deleted targets, stock replay hero IDs and project roundtrip.');

// Run with node cs2/test_players.mjs. Offline regression fixtures for the 20 Dec snapshot.
import assert from 'node:assert/strict';
import {players} from './ui/profiles.js';
import {leaders,ranked,clubs,fullRoster,lookup,fromPlayer,savedPlayer} from './ui/player-data.js';
import {reticleGeometry,reticleSVG} from './ui/reticle.js';
const get=id=>players.find(p=>p.id===id);
const sight=id=>fromPlayer(get(id)).aim;
const top='ZywOo donk ropz m0NESY sh1ro molodoy flameZ frozen KSCERATO Spinx Twistzz mezii Senzu XANTARES YEKINDAR xertioN torzsi NiKo iM b1t'.split(' ');
assert.deepEqual(leaders.map(p=>p.name),top.slice(0,10));
assert.deepEqual(ranked.map(p=>p.name),top);
assert.deepEqual(ranked.map(p=>p.rank),Array.from({length:20},(_,i)=>i+1));
assert.equal(players.length,102);
assert.equal(new Set(players.map(p=>p.id)).size,players.length);
assert.equal(new Set(players.map(p=>p.source)).size,players.length);
assert.equal(clubs.length,20);
assert.equal(fullRoster.length,97);
for(const [rank,team] of clubs){
  const roster=lookup({mode:'teams',team:String(rank)});
  assert.equal(roster.length,rank===12?3:rank===16?4:5);
  assert.ok(roster.every(p=>p.team===team&&p.teamRank===rank));
}
assert.deepEqual(lookup({mode:'teams',team:'12'}).map(x=>x.name).sort(),['NiKo','TeSeS','m0NESY']);
assert.equal(lookup({query:'nAvI'}).length,5);
assert.equal(lookup({query:'  SpIRit DonK '})[0].id,'donk');
assert.equal(lookup({query:'dev1ce'})[0].name,'device');
assert.equal(lookup({mode:'teams',team:'4',query:'donk'}).length,0);
assert.deepEqual(lookup({mode:'stars',stars:new Set(['s1mple','kyousuke','invalid'])}).map(p=>p.name),['s1mple','kyousuke']);
assert.equal(savedPlayer(null,null).name,'ZywOo');
assert.equal(savedPlayer(null,'0').name,'ropz');
assert.equal(savedPlayer(null,'11').name,'XANTARES');
assert.equal(savedPlayer('sh1ro','2').name,'sh1ro');
assert.equal(savedPlayer('stale','500').name,'ZywOo');
for(const p of players){
  assert.match(p.id,/^[a-z0-9]+$/);
  for(const field of [p.name,p.match,p.team||'',p.res,p.date])assert.ok(typeof field==='string'&&!/[<>"'&]/.test(field));
  assert.match(p.source,/^https:\/\/prosettings\.net\/players\/[a-z0-9-]+\/$/);
  assert.match(p.date,/^\d\d\.(11|12)\.2026$/);
  assert.match(p.res,/^\d+x\d+$/);
  assert.ok(p.dpi>0);
  assert.equal(p.video.length,11);
  const groups=fromPlayer(p);
  assert.equal(Object.keys(groups.aim).length,17);
  assert.equal(Object.keys(groups.hud).length,p.hud.filter(Number.isFinite).length);
  assert.equal(Object.keys(groups.fps).length,[p.fps,p.contrast].filter(Number.isFinite).length);
  const values=Object.values(groups).flatMap(g=>Object.values(g));
  assert.ok(values.every(Number.isFinite));
  assert.ok(values.length>=23&&values.length<=32);
  assert.ok(reticleGeometry(groups.aim).boxes.length>0);
  assert.ok(!/NaN|undefined|null|Infinity/.test(reticleSVG(groups.aim)));
}
assert.equal(sight('flamez').cl_crosshairdot,1);
assert.equal(sight('flamez').cl_crosshairstyle,5);
assert.equal(sight('frozen').cl_crosshair_drawoutline,2);
assert.equal(sight('twistzz').cl_crosshair_screen_height,900);
assert.equal(get('twistzz').res,'1280x960');
assert.equal(fromPlayer(get('im')).hud.hud_scaling,undefined);
assert.equal(get('fallen').cmaa,1);
const pro=sight('zywoo'),before=JSON.stringify(pro);
assert.deepEqual(reticleGeometry(pro).boxes,[
  {x:-4,y:-1,w:2,h:2},{x:2,y:-1,w:2,h:2},
  {x:-1,y:-4,w:2,h:2},{x:-1,y:2,w:2,h:2}
]);
assert.equal(reticleGeometry(pro,.5).boxes[0].w,1);
assert.equal(reticleGeometry({...pro,cl_crosshair_t:1}).boxes.length,3);
assert.equal(reticleGeometry({...pro,cl_crosshairstyle:6}).boxes.length,1);
assert.equal(reticleGeometry({...pro,cl_crosshairstyle:8}).frame.round,false);
assert.equal(reticleGeometry({...pro,cl_crosshairstyle:3}).frame.round,true);
assert.equal(reticleGeometry({...pro,cl_crosshairstyle:9}).boxes[0].h,2);
for(const style of [3,8,9]){
  const v={...pro,cl_crosshairstyle:style};
  assert.deepEqual(reticleGeometry(v),reticleGeometry({...v,cl_crosshair_length:12}));
  assert.notDeepEqual(reticleGeometry(v),reticleGeometry({...v,cl_crosshair_gap:4}));
}
assert.deepEqual(reticleGeometry({...pro,cl_crosshair_gap:-4}),reticleGeometry({...pro,cl_crosshair_gap:0}));
assert.notDeepEqual(reticleGeometry({...pro,cl_crosshairstyle:2,cl_crosshair_gap:-4}),reticleGeometry({...pro,cl_crosshairstyle:2,cl_crosshair_gap:0}));
assert.match(reticleSVG(pro,1,1,2),/scale\(0\.5\)/);
assert.match(reticleSVG(pro,4,1,2),/scale\(2\)/);
assert.match(reticleSVG(pro),/width="32" height="32"/);
assert.equal(JSON.stringify(pro),before);
console.log('PASS 102 profiles, individual top 10/20, 97 players across 20 line-ups, migration, filters, numeric presets and reticle geometry.');

import assert from 'node:assert/strict';
import {openAsBlob} from 'node:fs';
import {dayKey, weekStart, summariseWeek, normaliseMatch} from '../designer/dashboard.js';
import {readReplay} from '../designer/replay-info.js';

const start=weekStart(new Date(2026,0,4,12));
assert.equal(dayKey(start),'2025-12-29');
const match=(date,extra={})=>normaliseMatch({time:Math.floor(date/1000),hero:'Puck',ranked:true,score:'',items:[],...extra});
const monday=match(start,{result:'win',mmrBefore:2000,mmrAfter:2025});
const sunday=match(new Date(2026,0,4,23,59,59),{ranked:false,result:'loss',mmrBefore:15,mmrAfter:2});
const wed=match(new Date(2025,11,31,18),{mmrBefore:2030});
const before=match(new Date(2025,11,28,23,59,59));
const after=match(new Date(2026,0,5));
const week=summariseWeek([monday,sunday,wed,before,after],start);
assert.deepEqual(week.counts,[1,0,1,0,0,0,1]);
assert.deepEqual([week.total,week.wins,week.losses,week.knownResults,week.rating,week.knownRatings],[3,1,1,2,25,1]);
assert.equal(summariseWeek([wed],start).knownRatings,0);
assert.equal(match(start,{matchId:'9223372036854775811',recordingSeconds:3100}).matchId,'9223372036854775811');
assert.equal(match(start,{matchId:'not-an-id'}).matchId,undefined);

function varint(value){
  let n=BigInt(value);const out=[];
  while(n>=128n){out.push(Number(n&127n)|128);n>>=7n}
  out.push(Number(n));return out;
}
const bytes=(tag,body)=>[tag*8+2,...varint(body.length),...body];
const number=(tag,n)=>[tag*8,...varint(n)];
const text=value=>[...new TextEncoder().encode(value)];
const hiddenName='private-player-that-must-not-survive';
const participant=[...bytes(1,text('npc_dota_hero_axe')),...bytes(2,text(hiddenName)),...number(4,123456789n),...number(5,3n)];
const dota=[...number(1,9223372036854775811n),...number(3,2n),...bytes(4,participant)];
const duration=new Uint8Array(4);new DataView(duration.buffer).setFloat32(0,3000.9,true);
const info=[13,...duration,...bytes(4,bytes(4,dota))];
function makeDemo(command,body){
  const header=new Uint8Array(16);header.set(text('PBDEMS2'));new DataView(header.buffer).setUint32(8,16,true);
  return new Blob([header,Uint8Array.from([...varint(command),0,...varint(body.length),...body])]);
}
// A single raw Snappy literal encodes the same FileInfo message.
const size=info.length-1;
const literal=size<60?[size<<2]:[60<<2,size];
for(const file of [makeDemo(2,info),makeDemo(66,[...varint(info.length),...literal,...info])]){
  const actual=await readReplay(file);
  assert.deepEqual(actual,{players:[{hero:'axe',team:3}],recordingSeconds:3000,matchId:'9223372036854775811',winner:2});
  assert(!JSON.stringify(actual).includes(hiddenName));
}
for(const file of [new Blob(['short']),makeDemo(2,[255]),makeDemo(66,[3,2,0,0]),makeDemo(3,info),makeDemo(66,[...varint(1048577),0,0])]){
  await assert.rejects(readReplay(file));
}
console.log('PASS local week boundaries, incomplete ratings, optional KDA, two replay encodings, corruption and private fields.');
for(const path of process.argv.slice(2)){
  const blob=await openAsBlob(path);let readBytes=0;
  const local={size:blob.size,slice(a,b){readBytes+=b-a;return blob.slice(a,b)}};
  const replay=await readReplay(local);
  assert(replay.matchId&&replay.recordingSeconds>0&&[2,3].includes(replay.winner));
  assert(replay.players.length===10&&replay.players.filter(p=>p.team===2).length===5&&replay.players.filter(p=>p.team===3).length===5);
  assert(readBytes<=1048622);
  console.log('PASS local replay, 10 participants, winner, match ID, recording duration, bytes read '+readBytes+'.');
}

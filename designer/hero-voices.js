import {rewriteBlocks} from './resource-dependencies.js';
import {compressedJson} from './label-values.js';
export const voiceGroups=await compressedJson('./assets/hero-voices.json.gz');
export function voiceKind(name){
  const kinds=[[/respawn|resurrec/,'Возрождение'],[/spawn|intro|beginbattle|battlebegins|firstmove/,'Начало игры'],[/death|die_/,'Смерть'],[/kill|firstblood/,'Убийство'],[/attack|_atk/,'Атака'],[/move|_mov/,'Перемещение'],[/abil|cast|spell/,'Способность'],[/level|_lvl/,'Уровень'],[/laugh/,'Смех'],[/taunt/,'Насмешка'],[/thanks|thank/,'Благодарность'],[/deny/,'Добивание'],[/rare/,'Редкая фраза']];
  return kinds.find(([re])=>re.test(name))?.[1]||'Реплика';
}
function unpack(src,size){
  const out=new Uint8Array(size);let i=0,pos=0;
  function length(n){if(n===15){let x;do{if(i>=src.length)throw Error('Повреждён блок LZ4');x=src[i++];n+=x}while(x===255)}return n}
  while(i<src.length){
    const token=src[i++],len=length(token>>4);out.set(src.subarray(i,i+len),pos);pos+=len;i+=len;
    if(i===src.length)break;
    const off=src[i++]|(src[i++]<<8),count=length(token&15)+4;
    if(!off||off>pos||pos+count>size)throw Error('Повреждён словарь звуков');
    for(let n=0;n<count;n++,pos++)out[pos]=out[pos-off];
  }
  if(pos!==size)throw Error('Неполный словарь звуков');return out;
}
// Use a literal-only LZ4 block for the edited string pool. All event data and
// the second compressed stream keep their original binary representation.
function reroute(data,keys){
  const view=new DataView(data.buffer,data.byteOffset,data.byteLength),u=i=>view.getUint32(i,true);
  const old=u(76),first=unpack(data.subarray(120,120+old),u(72)),wanted=new Set(keys.map(k=>'sounds/'+k+'.vsnd'));
  let start=0,found=0;
  for(let i=0;i<u(28);i++)if(!first[i]){
    const path=new TextDecoder().decode(first.subarray(start,i));
    if(wanted.has(path)){first[start+7]=112;first[start+8]=115;found++} // vo -> ps
    start=i+1;
  }
  if(found!==wanted.size)throw Error('Изменилась таблица реплик героя.');
  const prefix=1+Math.floor((first.length-15)/255)+1,packed=prefix+first.length,result=new Uint8Array(data.length-old+packed);
  result.set(data.subarray(0,120));result[120]=240;let n=first.length-15,j=121;
  while(n>=255){result[j++]=255;n-=255}result[j++]=n;result.set(first,j);result.set(data.subarray(120+old),120+packed);
  const out=new DataView(result.buffer);out.setUint32(52,u(52)+packed-old,true);out.setUint32(76,packed,true);return result;
}
export async function voiceEvents(keys){
  const groups=new Map();
  for(const key of keys.filter(k=>k.startsWith('vo/'))){const hero=key.split('/')[1];if(!groups.has(hero))groups.set(hero,[]);groups.get(hero).push(key)}
  const out=[];
  for(const [hero,lines] of groups){
    const r=await fetch(new URL('./modules/voices/'+hero+'.bin.gz',import.meta.url));
    if(!r.ok)throw Error('Не найдены события героя '+hero);
    const bytes=new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    out.push(['vsndevts_c','soundevents/voscripts','game_sounds_vo_'+hero,rewriteBlocks(bytes,(tag,d)=>tag==='DATA'?reroute(d,lines):d)]);
  }
  return out;
}

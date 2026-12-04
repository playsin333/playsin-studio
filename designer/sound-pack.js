import {voiceGroups,voiceEvents,voiceKind} from './hero-voices.js';
const catalogueUrl=new URL('./assets/sound-events.json',import.meta.url);
const catalogueResponse=await fetch(catalogueUrl);
if(!catalogueResponse.ok)throw Error('Недоступен каталог звуков.');
export const soundEvents=await catalogueResponse.json();
for(const [hero,stems] of Object.entries(voiceGroups))for(const stem of stems)soundEvents['vo/'+hero+'/'+stem]=voiceKind(stem)+' · '+stem;
const rate=44100,bytesPerFrame=4,seconds=30;
const directory='sounds/vo/announcer_killing_spree';
export function validVolume(value){return Number.isInteger(value)&&value>=0&&value<=100}

export async function validateSound(record){
  const media=record?.media;
  if(!validVolume(record?.volume)||typeof record?.name!=='string'||!record.name.trim()||record.name.length>150||
      !(media instanceof Blob)||media.type!=='audio/wav'||media.size<=44||media.size>44+rate*bytesPerFrame*seconds)
    throw Error('Некорректная запись звука.');
  const v=new DataView(await media.slice(0,44).arrayBuffer());
  if(v.getUint32(0)!==0x52494646||v.getUint32(4,true)!==media.size-8||v.getUint32(8)!==0x57415645||
     v.getUint32(12)!==0x666d7420||v.getUint32(16,true)!==16||v.getUint16(20,true)!==1||
     v.getUint16(22,true)!==2||v.getUint32(24,true)!==rate||v.getUint32(28,true)!==rate*4||
     v.getUint16(32,true)!==4||v.getUint16(34,true)!==16||v.getUint32(36)!==0x64617461||
     v.getUint32(40,true)!==media.size-44||(media.size-44)%4!==0)
    throw Error('В проекте повреждён PCM-звук.');
}

export async function prepareSound(file){
  if(!file.size||file.size>16*1024*1024)throw Error('Выберите аудиофайл размером до 16 МиБ.');
  let decoded;
  try{decoded=await new OfflineAudioContext(2,1,rate).decodeAudioData(await file.arrayBuffer())}
  catch{throw Error('Не удалось прочитать аудио. Выберите WAV, MP3 или Ogg.')}
  if(!decoded.length||decoded.duration>seconds)throw Error('Выберите фрагмент длительностью до 30 секунд.');
  const context=new OfflineAudioContext(2,decoded.length,rate);
  const source=context.createBufferSource();source.buffer=decoded;source.connect(context.destination);source.start();
  const mix=await context.startRendering();
  const left=mix.getChannelData(0),right=mix.getChannelData(1);
  const buffer=new ArrayBuffer(44+mix.length*bytesPerFrame),v=new DataView(buffer);
  v.setUint32(0,0x52494646);v.setUint32(4,buffer.byteLength-8,true);v.setUint32(8,0x57415645);
  v.setUint32(12,0x666d7420);v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,2,true);
  v.setUint32(24,rate,true);v.setUint32(28,rate*4,true);v.setUint16(32,4,true);v.setUint16(34,16,true);
  v.setUint32(36,0x64617461);v.setUint32(40,mix.length*4,true);
  const sample=x=>Math.round(Math.min(32767,Math.max(-32768,x*32768)));
  for(let i=0;i<mix.length;i++){v.setInt16(44+i*4,sample(left[i]),true);v.setInt16(46+i*4,sample(right[i]),true)}
  return new Blob([buffer],{type:'audio/wav'});
}

export async function soundResources(overrides={}){
  const entries=Object.entries(overrides);
  if(!entries.length)return [];
  const response=await fetch(new URL('./modules/announcer-pcm.header',import.meta.url));
  if(!response.ok)throw Error('Не найден игровой шаблон звуков.');
  const template=new Uint8Array(await response.arrayBuffer()),resources=[];
  for(const [key,record] of entries){
    if(!Object.hasOwn(soundEvents,key))throw Error('Неизвестное звуковое событие.');
    await validateSound(record);
    const pcm=new Uint8Array(await record.media.slice(44).arrayBuffer());
    const bytes=new Uint8Array(template.length+pcm.length);bytes.set(template);bytes.set(pcm,template.length);
    const data=new DataView(bytes.buffer),offset=template.length-40;
    data.setUint32(offset+8,pcm.length/4,true);data.setFloat32(offset+12,pcm.length/(4*rate),true);data.setUint32(offset+28,pcm.length,true);
    if(record.volume!==100){
      const gain=record.volume/100;
      for(let pos=template.length;pos<bytes.length;pos+=2)data.setInt16(pos,Math.round(data.getInt16(pos,true)*gain),true);
    }
    const ui=key.startsWith('ui/');
    if(key.startsWith('vo/')){const [,hero,stem]=key.split('/');resources.push(['vsnd_c','sounds/ps/'+hero,stem,bytes]);continue}
    resources.push(['vsnd_c',ui?'sounds/ui':directory,ui?key.slice(3):key,bytes]);
  }
  return resources.concat(await voiceEvents(entries.map(([key])=>key)));
}

import {wallpaperKey} from './lobby-presets.js';
import {originalLobbyMovie} from './original-lobby-movie.js';
import {timelineSource,paintFrame,normaliseLoop,isMoving} from './loop-media.js';

export async function thumbnail(file,loop){
  const track=await timelineSource(file);
  try{
    const {start,end}=normaliseLoop(loop,track.duration)||{start:0,end:track.duration};
    // Choose a frame inside the actual loop, past a possible black opening frame.
    const frame=await track.frameAt(start+(end-start)*.35);
    const canvas=new OffscreenCanvas(320,180);
    paintFrame(canvas,frame);
    return {image:await canvas.convertToBlob({type:'image/webp',quality:.8}),duration:isMoving(file)?track.duration:undefined};
  }finally{track.close()}
}

// Keep peak memory bounded while comparing renamed or reimported files.
const fingerprints=new WeakMap();
export async function mediaKey({media,preset,loop}){
  const cut=loop?'@'+loop.start+'-'+loop.end:'';
  if(!media)return 'preset:'+wallpaperKey(preset)+cut;
  if(!fingerprints.has(media)){
    const task=(async()=>{
      const chunks=[],step=4*1024*1024;
      for(let i=0;i<media.size;i+=step){
        const bytes=await media.slice(i,i+step).arrayBuffer();
        const digest=await crypto.subtle.digest('SHA-256',bytes);
        chunks.push(Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join(''));
      }
      return media.size+':'+chunks.join('');
    })();
    fingerprints.set(media,task);
    task.catch(()=>fingerprints.delete(media));
  }
  return await fingerprints.get(media)+cut;
}
export const mib=bytes=>(bytes/1048576).toLocaleString('ru-RU',{maximumFractionDigits:1})+' МиБ';

export async function backgroundInfo(state){
  const {media,preset,loop}=state;
  const key=await mediaKey(state);
  const asset='assets/'+wallpaperKey(preset);
  if(!media&&!loop){
    const response=await fetch(asset+'.webm');
    if(!response.ok)throw Error('Видео темы недоступно.');
    const size=(await response.blob()).size;
    return {key,src:asset+'.webp',size};
  }
  const blob=media||await (await fetch(asset+'.webm')).blob();
  const cover=await thumbnail(blob,loop);
  const seconds=loop?loop.end-loop.start:cover.duration;
  const native=!loop&&await originalLobbyMovie(blob);
  // The VP8 encoder uses a target bitrate. Final size depends on actual motion.
  const size=native?blob.size:Number.isFinite(seconds)?Math.ceil(seconds*5500000/8):
    blob.type.startsWith('image/')?Math.min(blob.size,687500):blob.size;
  return {key,src:URL.createObjectURL(cover.image),size,estimated:!native};
}
export function releaseInfo(info){
  if(info?.src?.startsWith('blob:'))URL.revokeObjectURL(info.src);
}
export function backgroundUsage(chosen,needed,info){
  const unique=new Set(),first=new Map(),duplicates=[];
  let size=0,estimated=false,missing=false;
  for(const id of needed){
    const item=info.get(id);
    if(!item){missing=true;continue}
    if(unique.has(item.key))continue;
    unique.add(item.key);size+=item.size;estimated||=!!item.estimated;
  }
  chosen.forEach((id,i)=>{
    const item=info.get(id);
    if(!item)return;
    if(first.has(item.key))duplicates.push([i+1,first.get(item.key)]);
    else first.set(item.key,i+1);
  });
  return {size,estimated,missing,duplicates};
}

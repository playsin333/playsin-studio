import {pngTexture} from './items-pack.js';
import {addImageDependencies} from './resource-dependencies.js';

const width=330,height=49,maxFrames=180,maxSamples=192,maxMs=12000;
const texturePath='panorama/images/dota_studio/panel_play_motion_png.vtex';
const invalid=()=>Error('GIF повреждён. Выберите другую анимацию.');
// Only image data, palettes and frame controls belong in a portable project.
export async function readGif(file){
  if(!(file instanceof Blob)||file.type!=='image/gif'||file.size>8*1024*1024)throw Error('Выберите GIF до 8 МиБ.');
  const b=new Uint8Array(await file.arrayBuffer()),u=new DataView(b.buffer);
  if(b.length<14||!/^GIF8[79]a$/.test(new TextDecoder().decode(b.subarray(0,6))))throw invalid();
  const w=u.getUint16(6,true),h=u.getUint16(8,true);
  if(!w||!h||w>2048||h>2048)throw Error('Сторона GIF не должна превышать 2048 px.');
  let at=13+((b[10]&128)?3*(2<<(b[10]&7)):0),delay=100,end=false;
  const parts=['GIF89a',b.subarray(6,at),Uint8Array.of(33,255,11),'NETSCAPE2.0',Uint8Array.of(3,1,0,0,0)];
  const times=[];
  function skipBlocks(){
    for(;;){if(at>=b.length)throw invalid();const size=b[at++];if(!size)return;at+=size;if(at>b.length)throw invalid()}
  }
  while(at<b.length){
    const start=at,kind=b[at++];
    if(kind===59){parts.push(b.subarray(start,at));end=true;break}
    if(kind===33){
      const label=b[at++];skipBlocks();
      if(label===249){
        if(at-start!==8||b[start+2]!==4)throw invalid();
        const ms=u.getUint16(start+4,true)*10;delay=ms<20?100:ms;
        parts.push(b.subarray(start,at));
      }
    }else if(kind===44){
      if(at+9>b.length)throw invalid();
      const x=u.getUint16(at,true),y=u.getUint16(at+2,true),fw=u.getUint16(at+4,true),fh=u.getUint16(at+6,true),flags=b[at+8];
      if(!fw||!fh||x+fw>w||y+fh>h)throw invalid();
      at+=9+((flags&128)?3*(2<<(flags&7)):0);
      if(at>=b.length)throw invalid();at++;skipBlocks();times.push(delay);delay=100;
      if(times.length>maxFrames||times.length*w*h>64*1024*1024)throw Error('Выберите GIF до 180 кадров и 64 Мп в сумме.');
      parts.push(b.subarray(start,at));
    }else throw invalid();
  }
  if(!end||at!==b.length)throw invalid();
  if(times.length<2)throw Error('Для анимации нужны хотя бы два кадра. Одиночное изображение сохраните как PNG.');
  const duration=times.reduce((a,b)=>a+b,0);if(duration>maxMs)throw Error('Длительность GIF для кнопки — до 12 секунд.');
  return {blob:new Blob(parts,{type:'image/gif'}),times,duration};
}
export async function eachFrame(info,fn){
  if(typeof ImageDecoder==='undefined')throw Error('Для анимации нужен WebView2 с поддержкой GIF-декодера.');
  const decoder=new ImageDecoder({type:'image/gif',data:await info.blob.arrayBuffer(),preferAnimation:true});
  try{
    await decoder.tracks.ready;if(decoder.tracks.selectedTrack?.frameCount!==info.times.length)throw invalid();
    for(let i=0;i<info.times.length;i++){
      const {image}=await decoder.decode({frameIndex:i});try{await fn?.(image,i)}finally{image.close()}
    }
  }finally{decoder.close()}
}
export async function preparePlayGif(file){
  const info=await readGif(file);await eachFrame(info);return info.blob;
}
function schedule(times,duration){
  const gcd=(a,b)=>b?gcd(b,a%b):a;
  const exact=duration/times.reduce(gcd),count=exact<=maxSamples?exact:Math.min(maxSamples,Math.max(times.length,Math.round(duration/40)));
  let elapsed=0,previous=0;
  const repeats=times.map((ms,i)=>{
    elapsed+=ms;
    const boundary=Math.max(previous+1,Math.min(count-(times.length-i-1),Math.round(elapsed*count/duration)));
    const n=boundary-previous;previous=boundary;return n;
  });
  return {count,repeats,interval:Math.round(duration/count)};
}
function patch(xml,slot,value){
  const at=new TextDecoder('latin1').decode(xml).indexOf(slot);
  if(at<0||slot.length!==value.length)throw Error('Неполный шаблон игровой кнопки.');
  xml.set(new TextEncoder().encode(value),at);
}
export async function playMotionResources(skin,compactRanked){
  const info=await readGif(skin.media),{count,repeats,interval}=schedule(info.times,info.duration);
  const cols=Math.min(8,count),atlas=new OffscreenCanvas(cols*width,Math.ceil(count/cols)*height);
  const ctx=atlas.getContext('2d');ctx.imageSmoothingQuality='high';
  let pos=0;
  await eachFrame(info,(image,i)=>{
    const w=image.displayWidth,h=image.displayHeight,scale=Math.max(width/w,height/h);
    const sw=width/scale,sh=height/scale;
    for(let j=0;j<repeats[i];j++,pos++){
      const x=(pos%cols)*width,y=Math.floor(pos/cols)*height;
      ctx.drawImage(image,(w-sw)/2,(h-sh)/2,sw,sh,x,y,width,height);
      if(skin.tone){ctx.fillStyle=skin.tone;ctx.globalAlpha=.38;ctx.fillRect(x,y,width,height);ctx.globalAlpha=1}
    }
  });
  const response=await fetch(new URL(compactRanked?'./modules/ranked-play-motion.vxml_c':'./modules/panel-play-motion.vxml_c',import.meta.url));
  if(!response.ok)throw Error('Не найден игровой шаблон анимации кнопки.');
  const xml=new Uint8Array(await response.arrayBuffer());
  patch(xml,'DScnt',String(count).padStart(5,'0'));
  patch(xml,'DStime0',String(interval).padStart(5,'0')+'ms');
  const rgba=await pngTexture(await atlas.convertToBlob({type:'image/png'}),atlas.width,atlas.height);
  return [['vxml_c','panorama/layout','play',addImageDependencies(xml,[texturePath])],['vtex_c','panorama/images/dota_studio','panel_play_motion_png',rgba]];
}

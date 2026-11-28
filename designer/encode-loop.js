import {timelineSource,frameSize,paintFrame,normaliseLoop} from './loop-media.js';
const fps=24;
const ascii=s=>new TextEncoder().encode(s);
function number(value){
  const out=[];
  do{out.unshift(value%256);value=Math.floor(value/256)}while(value);
  return Uint8Array.from(out);
}
function element(id,payload){
  const body=payload instanceof Blob?payload:new Blob([payload]);
  let lengthSize=1;
  while(body.size>=2**(7*lengthSize)-1)lengthSize++;
  const length=new Uint8Array(lengthSize);
  let n=body.size;
  for(let i=lengthSize-1;i>=0;i--){length[i]=n%256;n=Math.floor(n/256)}
  length[0]|=1<<(8-lengthSize);
  return new Blob([number(id),length,body]);
}
const group=(id,children)=>element(id,new Blob(children));
const uint=(id,value)=>element(id,number(value));

// A single short, silent VP8 track. A finite duration lets the client repeat the clip.
function webm(chunks,durationMs,width,height){
  const header=group(0x1a45dfa3,[uint(0x4286,1),uint(0x42f7,1),uint(0x42f2,4),uint(0x42f3,8),element(0x4282,ascii('webm')),uint(0x4287,2),uint(0x4285,2)]);
  const duration=new DataView(new ArrayBuffer(8));duration.setFloat64(0,durationMs);
  const info=group(0x1549a966,[uint(0x2ad7b1,1000000),element(0x4489,duration.buffer),element(0x4d80,ascii('Playsin Studio')),element(0x5741,ascii('Playsin Studio'))]);
  const video=group(0xe0,[uint(0xb0,width),uint(0xba,height)]);
  const track=group(0xae,[uint(0xd7,1),uint(0x73c5,1),uint(0x83,1),uint(0x23e383,Math.round(1e9/fps)),element(0x86,ascii('V_VP8')),video]);
  const clusters=[];let base=0,blocks=[];
  for(const chunk of chunks){
    const absolute=Math.round(chunk.timestamp/1000);
    if(absolute-base>=30000&&chunk.key){
      clusters.push(group(0x1f43b675,[uint(0xe7,base),...blocks]));base=absolute;blocks=[];
    }
    const ms=absolute-base;
    const head=Uint8Array.of(0x81,Math.floor(ms/256),ms%256,chunk.key?0x80:0);
    blocks.push(element(0xa3,new Blob([head,chunk.bytes])));
  }
  clusters.push(group(0x1f43b675,[uint(0xe7,base),...blocks]));
  return new Blob([header,group(0x18538067,[info,group(0x1654ae6b,[track]),...clusters])],{type:'video/webm'});
}

export async function encodeMovie(source,{width,height,bitrate,loop,crop,portrait=false},onProgress=()=>{}){
  if(typeof VideoEncoder==='undefined'||typeof VideoFrame==='undefined')throw Error('Для кодирования ролика нужен WebView2 с WebCodecs.');
  const config={codec:'vp8',width,height,framerate:fps,bitrate,latencyMode:'realtime'};
  if(!(await VideoEncoder.isConfigSupported(config)).supported)throw Error('Кодирование VP8 недоступно в WebView2.');
  const media=await timelineSource(source),chunks=[];
  let encoder,error=null;
  try{
    if(portrait&&media.duration>15.001)throw Error('Длина исходного портрета превышает 15 секунд.');
    const range=normaliseLoop(loop,media.duration)||{start:0,end:media.duration};
    const duration=Math.round((range.end-range.start)*1e6);
    if(duration<1)throw Error('Выберите непустой интервал.');
    const count=Math.ceil(duration*fps/1e6),canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    encoder=new VideoEncoder({output(chunk){const bytes=new Uint8Array(chunk.byteLength);chunk.copyTo(bytes);chunks.push({timestamp:chunk.timestamp,key:chunk.type==='key',bytes});},error(e){error=e;}});
    encoder.configure(config);
    for(let i=0;i<count;i++){
      if(error)throw error;
      const timestamp=Math.round(i*1e6/fps);
      if(timestamp>=duration)break;
      if(i===0||source.type==='image/gif'||source.type.startsWith('video/')){
        const image=await media.frameAt(range.start+timestamp/1e6),[w,h]=frameSize(image);
        if(portrait&&(Math.max(w,h)>4096||w*h>16*1024*1024))throw Error('Изображение для портрета слишком велико.');
        paintFrame(canvas,image,crop);
      }
      const next=Math.min(duration,Math.round((i+1)*1e6/fps));
      const frame=new VideoFrame(canvas,{timestamp,duration:next-timestamp});
      try{encoder.encode(frame,{keyFrame:i%48===0});}finally{frame.close();}
      if(encoder.encodeQueueSize>8)await encoder.flush();
      if(i%fps===0)onProgress((portrait?'Портрет':'Фон')+' · '+Math.round(i/count*100)+' %');
    }
    await encoder.flush();if(error)throw error;
    if(!chunks.length)throw Error('Кодировщик вернул пустой ролик.');
    return webm(chunks,duration/1000,width,height);
  }finally{if(encoder&&encoder.state!=='closed')encoder.close();media.close();}
}

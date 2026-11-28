export function normaliseLoop(value,duration=Infinity){
  if(value==null)return null;
  const {start,end}=value;
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||Math.min(end,duration)<=start||end>duration+.001)
    throw Error('Начало петли должно быть раньше конца, а обе точки — внутри исходной записи.');
  return {start,end:Math.min(end,duration)};
}

export function loopSummary(loop){
  return loop?'Петля '+seconds(loop.start)+' – '+seconds(loop.end)+' с':'Весь ролик';
}
export function seconds(value){return Number(value.toFixed(3)).toLocaleString('ru-RU',{maximumFractionDigits:3});}
export function isMoving(media){return media?.type==='image/gif'||media?.type?.startsWith('video/');}

export function gifTimes(bytes){
  const word=i=>bytes[i]+256*bytes[i+1],ends=[];
  let at=13+(bytes[10]&128?3*(1<<((bytes[10]&7)+1)):0),delay=.1,total=0;
  function blocks(){
    while(at<bytes.length){const n=bytes[at++];if(!n)return;at+=n;}
    throw Error('Повреждён блок GIF.');
  }
  while(at<bytes.length){
    const tag=bytes[at++];
    if(tag===0x3b&&ends.length)return ends;
    if(tag===0x21){
      if(bytes[at++]===0xf9){
        if(bytes[at]!==4||at+6>bytes.length)throw Error('Повреждена задержка GIF.');
        const cs=word(at+2);delay=cs<2?.1:cs/100;
      }
      blocks();
    }else if(tag===0x2c){
      if(at+9>bytes.length)throw Error('Повреждён кадр GIF.');
      const flags=bytes[at+8];at+=10+(flags&128?3*(1<<((flags&7)+1)):0);
      blocks();total+=delay;ends.push(total);delay=.1;
    }else throw Error('Повреждён GIF.');
  }
  throw Error('Файл GIF оборван.');
}

function event(node,name,start){
  return new Promise((resolve,reject)=>{
    const finish=error=>{clearTimeout(timer);node.removeEventListener(name,ok);node.removeEventListener('error',bad);error?reject(error):resolve();};
    const ok=()=>finish(),bad=()=>finish(Error('Не удалось прочитать кадр медиа.'));
    const timer=setTimeout(bad,15000);node.addEventListener(name,ok);node.addEventListener('error',bad);
    try{start();}catch(e){finish(e);}
  });
}

// Decode a single source on demand. The caller owns the lifetime and serializes frameAt calls.
export async function timelineSource(source){
  if(source?.type==='image/gif'){
    if(typeof ImageDecoder==='undefined')throw Error('Для монтажа GIF требуется WebView2 с ImageDecoder.');
    const bytes=new Uint8Array(await source.arrayBuffer()),ends=gifTimes(bytes);
    const decoder=new ImageDecoder({data:bytes,type:'image/gif'});
    let cached=null,index=-1,closed=false;
    try{
      await decoder.tracks.ready;
      if(decoder.tracks.selectedTrack.frameCount!==ends.length)throw Error('Не удалось прочитать все кадры GIF.');
      const api={duration:ends.at(-1),async frameAt(time){
        let low=0,high=ends.length-1;
        while(low<high){const mid=(low+high)>>1;if(time<ends[mid]-1e-8)high=mid;else low=mid+1;}
        if(index!==low){
          const {image}=await decoder.decode({frameIndex:low});
          if(closed){image.close();throw Error('Источник закрыт.');}
          cached?.close();cached=image;index=low;
        }
        return cached;
      },close(){closed=true;cached?.close();decoder.close();}};
      return api;
    }catch(e){decoder.close();throw e;}
  }
  const video=typeof source==='string'||source.type.startsWith('video/');
  const node=document.createElement(video?'video':'img'),url=source instanceof Blob?URL.createObjectURL(source):null;
  let closed=false;
  const close=()=>{if(closed)return;closed=true;if(video)node.pause();node.removeAttribute('src');if(video)node.load();if(url)URL.revokeObjectURL(url);};
  try{
    if(video){node.muted=true;node.playsInline=true;node.preload='auto';}
    await event(node,video?'loadeddata':'load',()=>{node.src=url||source;});
    if(video&&!Number.isFinite(node.duration)){
      await event(node,'seeked',()=>node.currentTime=1e9);
      if(node.currentTime)await event(node,'seeked',()=>node.currentTime=0);
    }
    const duration=video?node.duration:1;
    if(!Number.isFinite(duration)||duration<=0)throw Error('Не удалось определить длительность ролика.');
    return {duration,async frameAt(time){
      const wanted=Math.min(Math.max(0,time),Math.max(0,duration-.00001));
      if(video&&Math.abs(wanted-node.currentTime)>.000001)await event(node,'seeked',()=>node.currentTime=wanted);
      return node;
    },close};
  }catch(e){close();throw e;}
}

export function frameSize(frame){
  return [frame.videoWidth||frame.naturalWidth||frame.displayWidth||frame.width,frame.videoHeight||frame.naturalHeight||frame.displayHeight||frame.height];
}

export function sourceCrop(w,h,outW,outH,options={}){
  const scale=Math.max(outW/w,outH/h)*(options.zoom??1);
  const sw=Math.min(w,outW/scale),sh=Math.min(h,outH/scale);
  return {sx:(w-sw)*(options.x??.5),sy:(h-sh)*(options.y??.5),sw,sh};
}

export function paintFrame(canvas,frame,options){
  const [w,h]=frameSize(frame),{sx,sy,sw,sh}=sourceCrop(w,h,canvas.width,canvas.height,options);
  const context=canvas.getContext('2d',{alpha:false});context.fillStyle='#101317';context.fillRect(0,0,canvas.width,canvas.height);
  context.drawImage(frame,sx,sy,sw,sh,0,0,canvas.width,canvas.height);
}

// Live preview of a saved edit without re-encoding its source. Disconnect releases the decoder.
export function loopCanvas(source,loop,detached=false){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=0;let media=null,closed=false,raf=0,loaded=false,previous=0,elapsed=0;
  canvas.closeLoop=()=>{closed=true;cancelAnimationFrame(raf);media?.close();};
  async function tick(now){
    if(closed)return;
    if(!detached&&!canvas.isConnected){canvas.closeLoop();return;}
    const visible=detached||canvas.getClientRects().length>0;
    if(!loaded||visible&&!document.hidden&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      if(previous&&visible)elapsed+=Math.min(.12,(now-previous)/1000);
      if(!loaded||now-(canvas.lastPaint||0)>=40){
        const t=loop.start+elapsed%(loop.end-loop.start),frame=await media.frameAt(t);
        if(closed)return;
        if(!loaded){const [w,h]=frameSize(frame);canvas.width=w;canvas.height=h;}
        const ctx=canvas.getContext('2d');ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(frame,0,0);
        if(!loaded){loaded=true;canvas.dispatchEvent(new Event('load'));}
        canvas.lastPaint=now;
      }
    }
    previous=now;raf=requestAnimationFrame(t=>tick(t).catch(fail));
  }
  function fail(){if(!closed){canvas.closeLoop();canvas.dispatchEvent(new Event('error'));}}
  timelineSource(source).then(m=>{if(closed){m.close();return;}media=m;normaliseLoop(loop,m.duration);raf=requestAnimationFrame(t=>tick(t).catch(fail));}).catch(fail);
  return canvas;
}

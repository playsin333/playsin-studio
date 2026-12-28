const maxBytes = 32 * 1024 * 1024;
const maxPixels = 16 * 1024 * 1024;
const maxFrames = 600;

export const motionLimit=8, motionFrames=24, motionSide=64;

export function validateGifEdit(edit,frames=maxFrames) {
  if(edit===undefined)return {frame:0,speed:1};
  if(!edit || !Number.isInteger(edit.frame) || edit.frame<0 || edit.frame>=frames ||
      !Number.isFinite(edit.speed) || edit.speed<0.25 || edit.speed>3)
    throw Error('Проверьте выбранный кадр GIF и скорость от 0,25× до 3×.');
  return {frame:edit.frame,speed:edit.speed};
}

// Keep the full-resolution GIF untouched. Only the small HUD frames are cached.
export async function decodeAbilityGif(blob,{bank=false,signal}={}) {
  if (!(blob instanceof Blob) || blob.type !== 'image/gif' || blob.size < 14 || blob.size > maxBytes)
    throw Error('Нужен GIF размером до 32 МБ.');
  const raw = new Uint8Array(await blob.arrayBuffer());
  signal?.throwIfAborted();
  const signature = String.fromCharCode(...raw.subarray(0,6));
  const header = new DataView(raw.buffer);
  const width = header.getUint16(6,true), height = header.getUint16(8,true);
  if (!['GIF87a','GIF89a'].includes(signature) || raw.at(-1) !== 0x3b)
    throw Error('Файл GIF повреждён или записан не полностью.');
  if (!width || !height || width > 4096 || height > 4096 || width * height > maxPixels)
    throw Error('Размер GIF превышает 4096 пикселей по стороне или 16 Мп.');
  if (typeof ImageDecoder === 'undefined') throw Error('Для открытия GIF нужен актуальный WebView2.');
  const decoder = new ImageDecoder({data:raw,type:'image/gif',preferAnimation:true});
  try {
    await decoder.tracks.ready;
    const frames = decoder.tracks.selectedTrack?.frameCount;
    if (!frames || frames > maxFrames || frames * width * height > 128 * 1024 * 1024)
      throw Error('Для GIF допустимо до 600 кадров и до 128 Мп суммарно.');
    const cols=Math.min(32,frames), endTimes=[];
    const sheet=bank?new OffscreenCanvas(cols*motionSide,Math.ceil(frames/cols)*motionSide):null;
    const ctx=sheet?.getContext('2d');
    if(ctx)ctx.imageSmoothingQuality='high';
    let durationMs = 0;
    for (let i = 0; i < frames; i++) {
      signal?.throwIfAborted();
      const {image} = await decoder.decode({frameIndex:i});
      try{
        durationMs += image.duration >= 20000 ? image.duration / 1000 : 100;
        endTimes.push(durationMs);
        if(ctx){
          const w=image.displayWidth,h=image.displayHeight,crop=Math.min(w,h);
          ctx.drawImage(image,(w-crop)/2,(h-crop)/2,crop,crop,i%cols*motionSide,Math.floor(i/cols)*motionSide,motionSide,motionSide);
        }
      }finally{image.close()}
    }
    return {width,height,frames,durationMs,endTimes,sheet,cols};
  } finally {
    decoder.close();
  }
}

export async function validateAbilityGif(blob) {
  const {width,height,frames,durationMs}=await decodeAbilityGif(blob);
  return {width,height,frames,durationMs};
}

export function motionInterval(info,edit){
  if(info.frames<2)throw Error('Для анимации нужны хотя бы два кадра.');
  const {speed}=validateGifEdit(edit,info.frames);
  const interval=Math.max(1,Math.round(info.durationMs/motionFrames/speed));
  if(interval>99999)throw Error('Цикл HUD длиннее 40 минут. Увеличьте скорость или выберите короткий GIF.');
  return interval;
}

// Both the preview and the package sample source time, not an evenly spaced
// set of GIF indices. The selected still is also the first sample of the loop.
export function motionPlan(info,edit){
  const interval=motionInterval(info,edit);
  const {frame}=validateGifEdit(edit,info.frames),start=info.endTimes[frame-1]||0;
  const indices=Array.from({length:motionFrames},(_,i)=>{
    if(!i)return frame;
    const t=(start+(i+.5)*info.durationMs/motionFrames)%info.durationMs;
    return info.endTimes.findIndex(end=>end>t);
  });
  return {interval,indices};
}

export function drawGifFrame(ctx,info,i,x=0){
  const s=motionSide;
  ctx.clearRect(x,0,s,s);
  ctx.drawImage(info.sheet,i%info.cols*s,Math.floor(i/info.cols)*s,s,s,x,0,s,s);
}

// Static spell icons have their own dimensions, sometimes non-square.
export async function abilityFramePng(gif,row,frame){
  const decoder=new ImageDecoder({data:await gif.arrayBuffer(),type:'image/gif',preferAnimation:true});
  try{
    await decoder.tracks.ready;
    const {image}=await decoder.decode({frameIndex:frame});
    try{
      const {width,height}=row,canvas=new OffscreenCanvas(width,height);
      const ctx=canvas.getContext('2d'),scale=Math.max(width/image.displayWidth,height/image.displayHeight);
      const w=image.displayWidth*scale,h=image.displayHeight*scale;
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(image,(width-w)/2,(height-h)/2,w,h);
      return await canvas.convertToBlob({type:'image/png'});
    }finally{image.close()}
  }finally{decoder.close()}
}

export function assignAnimation(media,key,enable,replace){
  const {animations,gifs,icons}=media;
  if(!enable){delete animations[key];return}
  if(!gifs[key]||!icons[key])throw Error('Сначала выберите GIF.');
  if(replace && (!animations[replace]||replace===key))throw Error('Список анимаций изменился. Выберите место ещё раз.');
  if(!animations[key]&&!replace&&Object.keys(animations).length>=motionLimit)
    throw Error('Выберите одну из восьми анимаций для замены.');
  if(replace)delete animations[replace];
  animations[key]=true;
}

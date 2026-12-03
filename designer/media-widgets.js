import {readGif,eachFrame} from './panel-motion.js';
import {pngTexture} from './items-pack.js';

export function validateMediaWidget(w){
  if(!w||!/^[-a-f0-9]{36}$/.test(w.id)||!(w.media instanceof Blob)||w.media.size>8*1024*1024||
    !['image/png','image/gif','image/webp','image/jpeg'].includes(w.media.type)||
    typeof w.caption!=='string'||w.caption.length>80||typeof w.visible!=='boolean'||
    ![w.x,w.y,w.w,w.h].every(Number.isInteger)||w.w<24||w.w>1920||w.h<24||w.h>1080||
    w.x<0||w.y<0||w.x+w.w>1920||w.y+w.h>1080)throw Error('Проверьте размер, координаты и файл виджета.');
}
export async function prepareWidgetFile(media){
  if(media.size>8*1024*1024)throw Error('Выберите изображение до 8 МиБ.');
  if(media.type==='image/gif')await readGif(media);
  const bitmap=await createImageBitmap(media);
  try{
    if(bitmap.width*bitmap.height>16000000)throw Error('Изображение больше 16 мегапикселей.');
    const ratio=Math.min(1,320/bitmap.width,240/bitmap.height);
    const w={id:crypto.randomUUID(),caption:'',media,visible:true,x:760,y:420,w:Math.max(24,Math.round(bitmap.width*ratio)),h:Math.max(24,Math.round(bitmap.height*ratio))};
    validateMediaWidget(w);return w;
  }finally{bitmap.close()}
}
export function mediaInspector(pane,heading,w,change,remove){
  heading.textContent='Картинка или GIF';
  for(const [key,title,max] of [['caption','Подпись',80],['w','Ширина',1920],['h','Высота',1080],['x','X',1920-w.w],['y','Y',1080-w.h]]){
    const l=document.createElement('label'),n=document.createElement('input');l.textContent=title;n.id='mediaWidget-'+key;
    if(key==='caption'){n.type='text';n.maxLength=max}else{n.type='number';n.required=true;n.min=['w','h'].includes(key)?24:0;n.max=max}
    n.value=w[key];n.onchange=()=>{
      if(!n.reportValidity())return;
      const val=key==='caption'?n.value:n.valueAsNumber,patch={[key]:val};
      if(key==='w')patch.x=Math.min(w.x,1920-val);if(key==='h')patch.y=Math.min(w.y,1080-val);
      change(patch);
    };l.append(n);pane.append(l);
  }
  const visible=document.createElement('input'),label=document.createElement('label');visible.type='checkbox';visible.checked=w.visible;
  visible.onchange=()=>change({visible:visible.checked});label.append(visible,' Показывать в этой сцене');pane.append(label);
  const del=document.createElement('button');del.textContent='Удалить виджет со сцены';del.onclick=remove;pane.append(del);
}
export async function packMediaWidgets(rows,files,scene=0){
  const list=[];
  for(const [i,w] of (rows||[]).entries()){
    validateMediaWidget(w);if(!w.visible)continue;
    const frameNames=[],times=[],prefix='widget_'+scene+'_'+i+'_';
    async function add(frame,index){
      const fw=frame.displayWidth||frame.width,fh=frame.displayHeight||frame.height;
      const scale=Math.min(1,w.w/fw,w.h/fh,640/fw,480/fh);
      const canvas=new OffscreenCanvas(Math.max(1,Math.round(fw*scale)),Math.max(1,Math.round(fh*scale)));
      canvas.getContext('2d').drawImage(frame,0,0,canvas.width,canvas.height);
      const key=prefix+index;
      files.push(['vtex_c','panorama/images/dota_studio',key,await pngTexture(await canvas.convertToBlob(),canvas.width,canvas.height)]);
      frameNames.push(key);
    }
    if(w.media.type==='image/gif'){
      const gif=await readGif(w.media);times.push(...gif.times);await eachFrame(gif,add);
    }else{
      const bitmap=await createImageBitmap(w.media);try{await add(bitmap,0)}finally{bitmap.close()}
    }
    list.push({x:w.x,y:w.y,w:w.w,h:w.h,caption:w.caption,frames:frameNames,times});
  }
  return list;
}

// Saved backgrounds are independent from scene snapshots and from shared themes.
import {themeTransaction} from './theme-parts.js';
import {wallpaperKey,presetNames} from './lobby-presets.js';
const index='shelf:backgrounds';
export function makeBackgroundShelf({storage,status,apply}){
  let open;
  const dialog=document.createElement('dialog');dialog.id='backgroundShelf';dialog.className='studio-pop';
  dialog.innerHTML='<div class="compare-head"><h2>Избранные фоны</h2><button type="button" aria-label="Закрыть">×</button></div><div class="shelf-grid"></div><output role="status"></output>';
  document.body.append(dialog);dialog.querySelector('button').onclick=()=>dialog.close();
  const list=dialog.querySelector('.shelf-grid'),note=dialog.querySelector('output');
  function clear(){
    for(const node of list.querySelectorAll('img,video'))if(node.src.startsWith('blob:'))URL.revokeObjectURL(node.src);
    list.replaceChildren();
  }
  dialog.onclose=()=>{clear();open=null};
  async function draw(){
    const token=open={};const rows=await storage('readonly',s=>s.get(index))||[];
    if(!dialog.open||token!==open)return;
    clear();note.textContent=rows.length?'':'Добавьте фон из редактора лобби. Его можно будет использовать в любой сцене.';
    for(const row of rows){
      const card=document.createElement('section'),preview=document.createElement('button'),remove=document.createElement('button');
      preview.type=remove.type='button';remove.textContent='Убрать из избранного';
      preview.textContent=row.title;preview.title='Использовать в текущей сцене';card.append(preview,remove);list.append(card);
      preview.onclick=async()=>{
        try{
          const value=await storage('readonly',s=>s.get(row.key));
          if(open===token&&value){apply(value);dialog.close();status('Фон выбран. Доступна отмена.')}
        }catch{note.textContent='Не удалось открыть сохранённый фон.'}
      };
      remove.onclick=async()=>{
        try{
          await themeTransaction(storage,'readwrite',[index],(s,v)=>{
            s.put((v[index]||[]).filter(r=>r.key!==row.key),index);s.delete(row.key);
          });await draw();
        }catch{note.textContent='Не удалось обновить избранное.'}
      };
      const img=document.createElement('img');img.alt='';preview.prepend(img);
      if(row.cover?.image)img.src=URL.createObjectURL(row.cover.image);
      else img.src='assets/'+wallpaperKey(row.preset)+'.webp';
    }
  }
  function mount(pane,scene){
    const row=document.createElement('div'),save=document.createElement('button'),show=document.createElement('button');
    save.type=show.type='button';row.className='shelf-tools';save.textContent='☆ В избранное';show.textContent='Избранные фоны';
    save.disabled=!scene.media&&scene.preset==='stock';
    show.onclick=()=>{dialog.showModal();draw().catch(()=>{note.textContent='Не удалось открыть избранное.'})};
    save.onclick=async()=>{
      save.disabled=true;
      try{
        const {preset,media,loop}=scene;
        const key='shelf:file:'+crypto.randomUUID(),title=media?.name||presetNames[preset]||'Мой фон';
        const cover=media?await thumbnail(media,loop):null;
        const identity=[title,media?.size,media?.lastModified,loop?.start,loop?.end].join('|');
        await themeTransaction(storage,'readwrite',[index],(s,v)=>{
          const rows=v[index]||[];
          if(rows.some(r=>r.identity===identity))throw Error('Этот фон уже в избранном.');
          s.put({preset,media,loop},key);s.put([{key,title,identity,cover,preset},...rows],index);
        });
        save.textContent='★ В избранном';status('Фон добавлен в избранное.');
      }catch(e){status(e.name==='QuotaExceededError'?'Недостаточно места для фона.':e.message)}
      finally{save.disabled=false}
    };
    row.append(save,show);pane.append(row);
  }
  return {mount};
}
async function thumbnail(file,loop){
  const video=file.type.startsWith('video/'),el=document.createElement(video?'video':'img'),url=URL.createObjectURL(file);
  let timer;
  try{
    await new Promise((ok,fail)=>{
      timer=setTimeout(()=>fail(Error('Не удалось прочитать обложку.')),10000);
      el.onerror=()=>fail(Error('Не удалось прочитать файл.'));
      if(video){
        el.muted=true;
        el.onloadeddata=()=>{if(loop?.start>0){el.onseeked=ok;el.currentTime=loop.start}else ok()};
      }else el.onload=ok;
      el.src=url;
    });
    const ctx=new OffscreenCanvas(320,180).getContext('2d');
    const w=el.videoWidth||el.naturalWidth,h=el.videoHeight||el.naturalHeight,k=Math.max(320/w,180/h);
    ctx.drawImage(el,(320-w*k)/2,(180-h*k)/2,w*k,h*k);
    return {image:await ctx.canvas.convertToBlob({type:'image/webp',quality:.8})};
  }finally{clearTimeout(timer);el.removeAttribute('src');if(video)el.load();URL.revokeObjectURL(url)}
}

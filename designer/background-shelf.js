import {thumbnail} from './background-media.js';
// Saved backgrounds are independent from scene snapshots and from shared themes.
import {themeTransaction} from './theme-parts.js';
import {wallpaperKey,presetNames} from './lobby-presets.js';
const index='shelf:backgrounds';
export function makeBackgroundShelf({storage,status,apply}){
  let open,picker;
  const dialog=document.createElement('dialog');dialog.id='backgroundShelf';dialog.className='studio-pop';
  dialog.innerHTML='<div class="compare-head"><h2>Избранные фоны</h2><button type="button" aria-label="Закрыть">×</button></div><div class="shelf-grid"></div><output role="status"></output>';
  document.body.append(dialog);dialog.querySelector('button').onclick=()=>dialog.close();
  const list=dialog.querySelector('.shelf-grid'),note=dialog.querySelector('output');
  const add=document.createElement('button');add.type='button';add.className='accent';add.hidden=true;
  const footer=document.createElement('div');footer.className='bg-shelf-footer';footer.append(note,add);dialog.append(footer);
  add.onclick=()=>dialog.close('add');
  function updateCount(){
    const count=picker.rows.size;
    add.disabled=!count||count>picker.limit;
    add.textContent='Добавить в меню ('+count+')';
    note.textContent=count>picker.limit?'Свободных мест — '+picker.limit+'. Снимите часть отметок.':
      'Свободных мест — '+picker.limit+'. Фоны добавятся в порядке выбора.';
  }
  function clear(){
    for(const node of list.querySelectorAll('img,video'))if(node.src.startsWith('blob:'))URL.revokeObjectURL(node.src);
    list.replaceChildren();
  }
  dialog.onclose=()=>{
    clear();open=null;
    if(picker){
      picker.resolve(dialog.returnValue==='add'?[...picker.rows.values()]:[]);
      picker=null;add.hidden=true;dialog.querySelector('h2').textContent='Избранные фоны';
    }
  };
  function openShelf(){
    dialog.returnValue='';dialog.showModal();
    draw().catch(()=>{note.textContent='Не удалось открыть избранное.'});
  }
  function choose(limit){
    return new Promise(resolve=>{
      picker={limit,resolve,rows:new Map()};
      dialog.querySelector('h2').textContent='Добавить из избранного';
      add.hidden=false;updateCount();openShelf();
    });
  }
  async function draw(){
    const token=open={};const rows=await storage('readonly',s=>s.get(index))||[];
    if(!dialog.open||token!==open)return;
    clear();
    if(!rows.length)note.textContent='В лобби выберите свой фон и нажмите «В избранное».';
    else if(picker)updateCount();else note.textContent='';
    for(const row of rows){
      const card=document.createElement('section'),preview=document.createElement('button'),remove=document.createElement('button');
      preview.type=remove.type='button';remove.textContent='Убрать из избранного';
      preview.textContent=row.title;preview.title='Использовать в текущей сцене';card.append(preview,remove);list.append(card);
      if(picker){
        remove.remove();preview.title='Отметить «'+row.title+'»';preview.setAttribute('aria-pressed','false');
      }
      preview.onclick=async()=>{
        if(picker){
          if(!picker.rows.delete(row.key))picker.rows.set(row.key,row);
          preview.setAttribute('aria-pressed',String(picker.rows.has(row.key)));updateCount();return;
        }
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
    show.onclick=openShelf;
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
  return {mount,choose};
}

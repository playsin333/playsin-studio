import {updateBackgroundLibrary} from './background-library.js';

export function bindScenes({storage,features,model,active,restore,status}){
  const $=id=>document.getElementById(id);
  const index='sceneLibraryIndex';
  const names={normal:'Обычное лобби',win:'После победы',loss:'После поражения'};
  const feedback=$('sceneFeedback');
  let pending=false;
  function button(title,action){
    const b=document.createElement('button');b.type='button';b.textContent=title;
    b.onclick=()=>run(action);return b;
  }
  async function run(action){
    if(pending)return;
    pending=true;
    try{await action()}catch(err){feedback.textContent=err?.name==='QuotaExceededError'?'Для снимка не хватает места. Удалите один из прежних снимков.':err?.name==='Error'&&err.message||'Не удалось открыть или сохранить снимок.'}
    finally{pending=false}
  }
  async function updateList(change){
    // Both records are committed in the same transaction, including edits from other windows.
    await storage('readwrite',store=>{
      const req=store.get(index);
      req.onsuccess=()=>{const rows=req.result||[];store.put(change(rows,store),index)};
      return req;
    });
  }
  async function draw(){
    const list=$('savedScenes');const rows=await storage('readonly',s=>s.get(index))||[];list.replaceChildren();
    if(!rows.length){list.textContent='Здесь появятся сохранённые сцены.';return}
    let awaiting;
    for(const row of rows){
      const item=document.createElement('div');item.className='scene-entry';
      const label=document.createElement('div'),title=document.createElement('b'),meta=document.createElement('small');
      title.textContent=row.name;meta.textContent=[names[row.scene],new Date(row.time).toLocaleDateString('ru-RU'),row.media].filter(Boolean).join(' · ');
      label.append(title,meta);item.append(label);
      item.append(button('Загрузить',async()=>{
        const state=await storage('readonly',s=>s.get(row.key));if(!state)throw Error();
        await restore(state);$('sceneDialog').close();status('Снимок загружен. Доступна отмена.');
      }));
      const remove=button('Удалить',async()=>{
        const result=await updateBackgroundLibrary(storage,features,{remove:[row.key],confirm:({message,signature})=>{
          const accepted=awaiting?.button===remove&&awaiting.signature===signature;
          if(awaiting)awaiting.button.textContent='Удалить';
          awaiting=null;
          if(accepted)return true;
          awaiting={button:remove,signature};remove.textContent='Точно удалить?';feedback.textContent=message;
          return false;
        }});
        if(!result)return;
        document.dispatchEvent(new Event('studio-scene-change'));
        await draw();feedback.textContent='Снимок удалён. Удалено правил — '+result.ruleCount+'. Чтобы обновить меню в Dota, примените сборку.';
      });item.append(remove);list.append(item);
    }
  }
  $('sceneLibrary').onclick=()=>{
    feedback.textContent='';$('sceneDialog').showModal();run(draw);
  };
  $('closeScenes').onclick=()=>$('sceneDialog').close();
  $('nameScene').onsubmit=e=>{e.preventDefault();run(async()=>{
    const name=$('sceneName').value.trim();if(!name){$('sceneName').focus();return}
    const state=structuredClone(model());
    const row={key:'scene:'+crypto.randomUUID(),name,time:Date.now(),scene:active(),media:state.media?.name||''};
    await updateList((rows,s)=>{s.put(state,row.key);return [row,...rows]});
    $('sceneName').value='';await draw();feedback.textContent='Снимок сохранён';
  })};
}

// An interrupted transaction keeps its predecessor. A durable staging entry also
// covers the interval between a completed edit and the main project commit.
export const pendingKey='workspace:pending';
const lastScreen='studio.resume.page';
const pages=['home','themes','mods','mixer','lobby','widgets','features','heroes','items','sounds','portrait','fonts','labels'];
export function validDraft(entry){
  return typeof entry?.id==='string'&&['normal','win','loss'].includes(entry.scene)&&
    ['normal','win','loss'].every(slot=>Array.isArray(entry.scenes?.[slot]?.cards)&&entry.scenes[slot].cards.length===3);
}
export function promote(store,entry){
  if(!validDraft(entry))throw Error('Не удалось прочитать черновик.');
  store.put(entry.scenes,'scenes');
  store.put({scene:entry.scene},'workspaceView');
  if(entry.widgets){
    const req=store.get('features');
    req.onsuccess=()=>store.put({...req.result,...entry.widgets},'features');
  }
  store.delete(pendingKey);
}
export function finishDraft(storage,id){
  return storage('readwrite',s=>{
    const req=s.get(pendingKey);
    req.onsuccess=()=>{
      if(!req.result||id&&req.result.id!==id)return;
      if(validDraft(req.result))promote(s,req.result);
    };
    return req;
  });
}
export async function saveDraft(storage,project,scene,features){
  const id=crypto.randomUUID();
  const entry={id,scene,scenes:project};
  if(features)entry.widgets={clock:features.clock,widgets:features.widgets};
  await storage('readwrite',s=>s.put(entry,pendingKey));
  await finishDraft(storage,id);
}
export function resumeEditing({status,recovered}){
  let page;
  try{page=localStorage.getItem(lastScreen)}catch{}
  const crashed=!!window.studioInterrupted;
  if((crashed||recovered)&&!document.querySelector('dialog[open]')){
    const target=recovered?'lobby':pages.includes(page)?page:'home';
    document.querySelector('.sections [data-page="'+target+'"]')?.click();
    status(recovered?'Незавершённое редактирование восстановлено.':'Studio открыла последнее автосохранение после прерывания.');
  }
  document.querySelector('.sections')?.addEventListener('click',e=>{
    const key=e.target.closest('[data-page]')?.dataset.page;
    if(pages.includes(key))try{localStorage.setItem(lastScreen,key)}catch{}
  });
}

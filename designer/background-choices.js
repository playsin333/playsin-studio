const maximum=8;
const validKey=/^(?:normal|win|loss|scene:[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i;
export function backgroundKeys(raw){
  return [...new Set(Array.isArray(raw)?raw:[])].filter(k=>typeof k==='string'&&validKey.test(k)).slice(0,maximum);
}
export function bindBackgroundChoices({storage,features,project,validKeys,title,note,addRows,refresh}){
  const byId=id=>document.getElementById(id);
  const field=byId('backgroundChoices'),list=byId('backgroundList'),files=byId('backgroundFiles');
  let saving=false;
  function selected(){
    const available=validKeys();
    return backgroundKeys(features.backgroundButtons).filter(k=>available.has(k));
  }
  async function save(keys,imports=[]){
    if(saving)return;
    saving=true;field.disabled=true;
    const patch={backgroundButtons:keys};
    if(keys.length){patch.sceneRulesLive=true;patch.sceneRulesAtBuild=false;}
    try{
      await storage('readwrite',store=>{
        const req=store.get('sceneLibraryIndex');
        req.onsuccess=()=>{
          if(imports.length){
            for(const {row,state} of imports)store.put(state,row.key);
            store.put([...imports.map(i=>i.row),...(req.result||[])],'sceneLibraryIndex');
          }
          store.put({...features,...patch},'features');
        };
        return req;
      });
      Object.assign(features,patch);addRows(imports.map(i=>i.row));
      note(keys.length?'Список сохранён. Соберите и примените общий игровой ZIP.':'Кнопка скрыта в следующей сборке.');
    }catch{note('Не удалось сохранить список. Проверьте свободное место.');}
    finally{saving=false;field.disabled=false;refresh();}
  }
  byId('backgroundAdd').onclick=()=>files.click();
  files.onchange=async()=>{
    const batch=Array.from(files.files),keys=selected();files.value='';
    if(!batch.length)return;
    if(keys.length+batch.length>maximum){note('Можно добавить ещё фонов: '+(maximum-keys.length)+'.');return;}
    if(batch.some(f=>!f.size||!['image/png','image/jpeg','image/webp','image/gif','video/webm','video/mp4'].includes(f.type))){
      note('Выберите непустой PNG, JPEG, WebP, GIF, MP4 или WebM.');return;
    }
    const imports=batch.map(media=>{
      const name=media.name.replace(/\.[^.]+$/,'').trim().slice(0,60)||'Фон';
      const row={key:'scene:'+crypto.randomUUID(),name,time:Date.now(),scene:'normal',media:media.name};
      const state={...project.normal,media};delete state.loop;return {row,state};
    });
    await save([...keys,...imports.map(i=>i.row.key)],imports);
  };
  return function draw(){
    const keys=selected();
    list.replaceChildren();
    for(const key of new Set([...keys,...validKeys()])){
      const index=keys.indexOf(key),label=document.createElement('label'),box=document.createElement('input');
      box.type='checkbox';box.checked=index>=0;box.disabled=index<0&&keys.length>=maximum;
      box.onchange=()=>save(box.checked?[...keys,key]:keys.filter(k=>k!==key));
      label.append(box,document.createTextNode((index>=0?(index+1)+'. ':'')+title(key)));list.append(label);
    }
    byId('backgroundAdd').disabled=keys.length>=maximum;
    byId('backgroundCount').textContent=keys.length+' / '+maximum+(keys.length&&!features.sceneRulesLive?' · список сохранён, игровой режим выключен':'');
  };
}

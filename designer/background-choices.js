import {gridFile,gridId} from './gridstudio.js';
const maximum=8;
const keyGroups=[
  ['Функциональные клавиши',Array.from({length:12},(_,i)=>'F'+(i+1))],
  ['Буквы',Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ')],
  ['Цифры',Array.from('0123456789')]
];
const pickerKeys=new Set(['',...keyGroups.flatMap(([,keys])=>keys)]);
export function pickerSettings(settings){
  return {pickerKey:pickerKeys.has(settings?.pickerKey)?settings.pickerKey:'F8',pickerHidden:settings?.pickerHidden===true,musicBackground:settings?.musicBackground!==false};
}
const validKey=/^(?:normal|win|loss|scene:[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i;
export function backgroundKeys(raw){
  return [...new Set(Array.isArray(raw)?raw:[])].filter(k=>typeof k==='string'&&validKey.test(k)).slice(0,maximum);
}
export function bindBackgroundChoices({storage,features,project,validKeys,title,note,addRows,refresh}){
  const byId=id=>document.getElementById(id);
  const field=byId('backgroundChoices'),list=byId('backgroundList'),files=byId('backgroundFiles');
  const hotkey=byId('pickerKey'),hidden=byId('pickerHidden'),music=byId('musicBackground');
  for(const [name,keys] of keyGroups){
    const group=document.createElement('optgroup');group.label=name;
    for(const key of keys)group.append(new Option(key,key));
    hotkey.append(group);
  }
  let saving=false,downloading=false;
  function selected(){
    const available=validKeys();
    return backgroundKeys(features.backgroundButtons).filter(k=>available.has(k));
  }
  async function save(keys,imports=[],settings=null){
    if(saving)return;
    saving=true;field.disabled=true;
    const patch=settings||{backgroundButtons:keys};
    if(!settings&&keys.length){patch.sceneRulesLive=true;patch.sceneRulesAtBuild=false;}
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
      note(settings?'Настройки кнопки сохранены. Соберите и примените общий игровой ZIP.':keys.length?'Список сохранён. Соберите и примените общий игровой ZIP.':'Кнопка скрыта в следующей сборке.');
      return true;
    }catch{note('Не удалось сохранить список. Проверьте свободное место.');}
    finally{saving=false;field.disabled=false;refresh();}
  }
  hidden.onchange=hotkey.onchange=music.onchange=()=>save(selected(),[],pickerSettings({pickerHidden:hidden.checked,pickerKey:hotkey.value,musicBackground:music.checked}));
  byId('backgroundAdd').onclick=()=>files.click();
  files.onchange=async()=>{
    const batch=Array.from(files.files),keys=selected();files.value='';
    if(!batch.length)return;
    if(keys.length+batch.length>maximum){note('Можно добавить ещё фонов: '+(maximum-keys.length)+'.');return;}
    if(batch.some(f=>!f.size||!['image/png','image/jpeg','image/webp','image/gif','video/webm','video/mp4'].includes(f.type))){
      note('Выберите непустой PNG, JPEG, WebP, GIF, MP4 или WebM.');return;
    }
    await addMedia(batch,keys);
  };
  function addMedia(batch,keys){
    const imports=batch.map(media=>{
      const name=media.name.replace(/\.[^.]+$/,'').trim().slice(0,60)||'Фон';
      const row={key:'scene:'+crypto.randomUUID(),name,time:Date.now(),scene:'normal',media:media.name};
      const state={...project.normal,media};delete state.loop;return {row,state};
    });
    return save([...keys,...imports.map(i=>i.row.key)],imports);
  }
  byId('gridBatchAdd').onclick=async()=>{
    if(downloading||saving)return;
    const input=byId('gridBatch'),message=byId('gridBatchStatus');
    const keys=selected();
    let ids;
    try{ids=[...new Set(input.value.trim().split(/[\s,;]+/).map(gridId))]}
    catch{message.textContent='Введите номера или ссылки GridStudio через запятую.';return}
    if(keys.length+ids.length>maximum){message.textContent='Свободных мест в меню: '+(maximum-keys.length)+'.';return}
    downloading=true;field.disabled=true;
    const controller=new AbortController(),dialog=field.closest('dialog');
    const cancel=()=>controller.abort();
    dialog?.addEventListener('close',cancel,{once:true});
    let current;
    try{
      const batch=[];
      for(const id of ids){
        current=id;
        message.textContent='Загрузка '+(batch.length+1)+' из '+ids.length+' · №'+id;
        batch.push(await gridFile(id,controller.signal));
        if(controller.signal.aborted)return;
      }
      if(await addMedia(batch,keys)){
        input.value='';message.textContent='Добавлено фонов: '+batch.length+'. Соберите общий ZIP.';
      }else message.textContent='Не удалось сохранить подборку.';
    }catch(error){message.textContent=controller.signal.aborted?'Загрузка отменена.':'Фон №'+current+': '+error.message}
    finally{dialog?.removeEventListener('close',cancel);downloading=false;field.disabled=false;refresh()}

  };
  return function draw(){
    const keys=selected();
    const settings=pickerSettings(features);
    hidden.checked=settings.pickerHidden;
    music.checked=settings.musicBackground && !!globalThis.playsinMusicAddress;
    music.disabled=!globalThis.playsinMusicAddress;
    hotkey.value=settings.pickerKey;
    list.replaceChildren();
    for(const key of new Set([...keys,...validKeys()])){
      const index=keys.indexOf(key),label=document.createElement('label'),box=document.createElement('input');
      box.type='checkbox';box.checked=index>=0;box.disabled=index<0&&keys.length>=maximum;
      box.onchange=()=>save(box.checked?[...keys,key]:keys.filter(k=>k!==key));
      label.append(box,document.createTextNode((index>=0?(index+1)+'. ':'')+title(key)));list.append(label);
    }
    byId('backgroundAdd').disabled=byId('gridBatchAdd').disabled=keys.length>=maximum;
    byId('backgroundCount').textContent=keys.length+' / '+maximum+(keys.length&&!features.sceneRulesLive?' · список сохранён, игровой режим выключен':'');
  };
}

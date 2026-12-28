import {backgroundInfo,mediaKey,releaseInfo} from './background-media.js';
import {gridFile,gridId} from './gridstudio.js';
import {checkFile} from './background-library.js';

export function localEntries(files){
  return Array.from(files,media=>({name:media.name,read:()=>({media})}));
}
export function gridEntries(text,download=gridFile){
  const ids=new Set();
  return text.split(/[\s,;]+/).filter(Boolean).map(value=>{
    let id;
    try{id=gridId(value)}catch{return {name:value,error:'Неверная ссылка или номер GridStudio.'}}
    const name='GridStudio '+id;
    if(ids.has(id))return {name,error:'повтор номера'};
    ids.add(id);
    return {name,read:async signal=>({media:await download(id,signal)})};
  });
}
export function favoriteEntries(rows,storage){
  return rows.map(({key,title})=>({name:title,read:async()=>{
    const value=await storage('readonly',s=>s.get(key));
    if(!value)throw Error('Фон больше не в избранном.');
    return value;
  }}));
}

// Keep the successful subset in memory until the user accepts. A failed
// transaction, an aborted download or a declined prompt must leave no previews.
export async function importBackgrounds({entries,base,left,seen,signal,progress,approve,commit,cache,inspect=backgroundInfo}){
  if(!left)throw Error('Свободных мест в меню — 0. Уберите один фон или замените файл.');
  if(!entries.length)throw Error('Введите номера или ссылки GridStudio через запятую.');
  const imports=[],skipped=[],previews=new Map();
  try{
    for(const [i,entry] of entries.entries()){
      signal.throwIfAborted();
      const {name}=entry;
      if(entry.error){skipped.push(name+' — '+entry.error);continue}
      if(imports.length===left){skipped.push(name+' — нет места в меню');continue}
      progress('Проверяем '+(i+1)+' из '+entries.length+' · '+name);
      try{
        const {media,preset,loop}=await entry.read(signal);
        signal.throwIfAborted();
        if(media||!preset)checkFile(media);
        const state={...base,media:media||null,preset:preset||base.preset};
        if(loop)state.loop=loop;else delete state.loop;
        const digest=await mediaKey(state);
        if(seen.has(digest)){skipped.push(name+' — повтор «'+seen.get(digest)+'»');continue}
        const label=name.replace(/\.[^.]+$/,'').trim().slice(0,60)||'Фон';
        const row={key:'scene:'+crypto.randomUUID(),name:label,time:Date.now(),scene:'normal',media:media?.name||''};
        let preview;
        try{preview=await inspect(state)}
        catch{throw Error('Не удалось прочитать фон.')}
        previews.set(row.key,preview);
        imports.push({row,state});seen.set(digest,label);
      }catch(error){
        signal.throwIfAborted();
        skipped.push(name+' — '+(error.message||'ошибка загрузки'));
      }
    }
    signal.throwIfAborted();
    if(!imports.length)return {added:0,message:'Фоны не добавлены. '+skipped.join('\n')};
    if(skipped.length&&!await approve(imports.length,skipped.join('\n')))
      return {added:0,message:'Добавление отменено. Список не изменён.'};
    signal.throwIfAborted();
    await commit(imports);
    if(!signal.aborted){
      for(const [key,info] of previews)cache.set(key,info);
      previews.clear();
    }
    return {added:imports.length,message:'Добавлено фонов — '+imports.length+'.'+(skipped.length?' Пропущено — '+skipped.length+'.':'')};
  }finally{for(const info of previews.values())releaseInfo(info)}
}

import {isMoving,normaliseLoop} from './loop-media.js';

const index='sceneLibraryIndex';
const sceneKey=/^scene:[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const mediaTypes=new Set(['image/png','image/jpeg','image/webp','image/gif','video/webm','video/mp4']);
export function checkFile(file){
  if(!(file instanceof Blob)||!file.size||!mediaTypes.has(file.type))
    throw Error('Выберите непустой PNG, JPEG, WebP, GIF, MP4 или WebM.');
}

function removalPlan(rows,settings,selected){
  const scenes=rows.filter(row=>selected.has(row.key));
  const buttons=settings.backgroundButtons??[],rules=settings.sceneRules??[];
  if(!Array.isArray(buttons)||!Array.isArray(rules))throw Error('Не удалось проверить связи снимков с правилами.');
  const linked=rules.filter(rule=>selected.has(rule?.target));
  const signature=JSON.stringify([scenes,linked,buttons.filter(key=>selected.has(key))]);
  const target=scenes.length===1?'снимок «'+scenes[0].name+'»':'выбранные снимки ('+scenes.length+')';
  const message='Удалить '+target+' из «Моих сцен» и меню фонов? '+(linked.length?'Вместе со снимками будут удалены связанные правила ('+linked.length+'). ':'Связанных правил нет. ')+'Исходные файлы останутся на диске.';
  return {message,signature,ruleCount:linked.length};
}

// Confirmation may be asynchronous. Re-read the index and rule references inside
// the write transaction, without holding a transaction open across the prompt.
export async function updateBackgroundLibrary(storage,features,change){
  const {remove,rename,replace,trim}=change||{};
  const key=rename?.key??replace?.key??trim?.key;
  const keys=remove===undefined?[key]:Array.isArray(remove)?[...new Set(remove)]:[];
  if([remove,rename,replace,trim].filter(Boolean).length!==1||!keys.length||
      keys.some(k=>typeof k!=='string'||!sceneKey.test(k)))
    throw Error('Выберите сохранённые снимки. Основные сцены менять здесь нельзя.');
  const selected=new Set(keys);
  const name=typeof rename?.name==='string'?rename.name.trim():'';
  if(rename&&(!name||name.length>60))throw Error('Введите название длиной от 1 до 60 символов.');
  const media=replace?.media;
  const loop=trim&&normaliseLoop(trim.loop);
  if(replace)checkFile(media);

  async function transact(mode,confirmed){
    let result,error;
    await storage(mode,store=>{
      const list=store.get(index),record=store.get(remove?'features':key);
      // IndexedDB completes the two reads in request order.
      record.onsuccess=()=>{
        const rows=list.result||[];
        const matches=rows.filter(row=>selected.has(row.key));
        if(matches.length!==keys.length||new Set(matches.map(row=>row.key)).size!==keys.length||
            (!remove&&!record.result)){
          error=Error('Снимок недоступен. Откройте список заново.');return;
        }
        if(remove){
          const settings=record.result??features;
          let plan;
          try{plan=removalPlan(rows,settings,selected)}catch(err){error=err;return}
          if(mode==='readonly'){result=plan;return}
          if(confirmed!==plan.signature){
            error=Error('Снимки или связанные правила изменились. Проверьте список и подтвердите удаление заново.');return;
          }
          const patch={};
          if(settings.backgroundButtons||features.backgroundButtons)
            patch.backgroundButtons=(settings.backgroundButtons||[]).filter(k=>!selected.has(k));
          if(settings.sceneRules||features.sceneRules)
            patch.sceneRules=(settings.sceneRules||[]).filter(rule=>!selected.has(rule?.target));
          if(settings.backgroundDurations||features.backgroundDurations)
            patch.backgroundDurations=Object.fromEntries(Object.entries(settings.backgroundDurations||{}).filter(([id])=>!selected.has(id)));
          for(const k of keys)store.delete(k);
          if(Object.keys(patch).length)store.put({...settings,...patch},'features');
          result={rows:rows.filter(row=>!selected.has(row.key)),removed:keys,ruleCount:plan.ruleCount,patch};
        }else{
          const current=matches[0];
          const updated=rename?{name}:{time:Math.max(Date.now(),(current.time||0)+1)};
          if(replace||trim){
            const state={...record.result};
            if(trim&&(current.time!==trim.time||(state.media&&!isMoving(state.media)))){
              error=Error('Фон изменился. Откройте монтаж заново.');return;
            }
            if(replace){state.media=media;updated.media=media.name||'Фон'}
            if(loop)state.loop=loop;else delete state.loop;
            store.put(state,key);
          }
          result={rows:rows.map(row=>row.key===key?{...row,...updated}:row),removed:[],ruleCount:0};
        }
        store.put(result.rows,index);
      };
      return record;
    });
    if(error)throw error;
    return result;
  }
  let plan;
  if(remove){
    plan=await transact('readonly');
    const confirm=change.confirm??(p=>globalThis.confirm(p.message));
    if(await confirm({...plan,keys:[...keys]})!==true)return null;
  }
  const {patch,...result}=await transact('readwrite',plan?.signature);
  if(patch)Object.assign(features,patch);
  globalThis.document?.dispatchEvent(new CustomEvent('studio-background-library-change',{detail:result}));
  return result;
}

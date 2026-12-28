import {updateBackgroundLibrary} from './background-library.js';
import {backgroundInfo,backgroundUsage,mediaKey,mib,releaseInfo} from './background-media.js';

import {gridFile,gridId} from './gridstudio.js';
export const maximum=20;
const keyGroups=[
  ['Функциональные клавиши',Array.from({length:12},(_,i)=>'F'+(i+1))],
  ['Буквы',Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ')],
  ['Цифры',Array.from('0123456789')]
];
const pickerKeys=new Set(['',...keyGroups.flatMap(([,keys])=>keys)]);
export function pickerSettings(settings){
  return {
    pickerKey:pickerKeys.has(settings?.pickerKey)?settings.pickerKey:'F8',
    pickerHidden:settings?.pickerHidden===true,musicBackground:settings?.musicBackground!==false,
    randomOnStart:settings?.randomOnStart===true,shuffleBackgrounds:settings?.shuffleBackgrounds===true,
    rotationMinutes:[5,10,15,30].includes(settings?.rotationMinutes)?settings.rotationMinutes:0
  };
}
const validKey=/^(?:normal|win|loss|scene:[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i;
export function backgroundKeys(raw){
  return [...new Set(Array.isArray(raw)?raw:[])].filter(k=>typeof k==='string'&&validKey.test(k)).slice(0,maximum);
}

const $=id=>document.getElementById(id);
const supported=new Set(['image/png','image/jpeg','image/webp','image/gif','video/webm','video/mp4']);
const isSnapshot=key=>key.startsWith('scene:');
const hint='Примените сборку в Dota, чтобы увидеть изменения.';
function el(tag,cls,text){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!==undefined)node.textContent=text;
  return node;
}
function button(text,label,action,cls=''){
  const b=el('button',cls,text);b.type='button';b.onclick=action;
  b.title=b.ariaLabel=label;return b;
}
function ask(title,text,apply,value){
  const dialog=$('bgPrompt'),field=$('bgPromptValue'),ok=$('bgPromptOK');
  $('bgPromptTitle').textContent=title;$('bgPromptText').textContent=text;
  ok.textContent=apply;field.hidden=value===undefined;field.required=!field.hidden;
  field.value=value||'';dialog.returnValue='';
  const form=dialog.querySelector('form');
  field.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing){e.preventDefault();form.requestSubmit(ok)}
  };
  form.onsubmit=e=>{
    if(e.submitter===ok&&!field.hidden&&!field.value.trim()){e.preventDefault();field.focus()}
  };
  return new Promise(resolve=>{
    dialog.onclose=()=>resolve(dialog.returnValue==='apply'?(field.hidden?true:field.value.trim()):null);
    dialog.showModal();
    if(!field.hidden){field.focus();field.select()}
    else form.querySelector('button').focus();
  });
}

export function reorder(keys,from,to){
  const copy=keys.slice();
  if(from>=0&&from<keys.length&&to>=0&&to<keys.length)copy.splice(to,0,...copy.splice(from,1));
  return copy;
}
export function bindBackgroundChoices({storage,features,project,validKeys,title,note,addRows,refresh,replaceSlot}){
  const field=$('backgroundChoices'),list=$('backgroundList'),files=$('backgroundFiles');
  const dialog=$('sceneRulesDialog'),hotkey=$('pickerKey'),hidden=$('pickerHidden'),music=$('musicBackground');
  const start=$('randomOnStart'),rotation=$('rotationMinutes'),shuffle=$('shuffleBackgrounds');
  for(const [name,keys] of keyGroups){
    const group=el('optgroup');group.label=name;
    for(const key of keys)group.append(new Option(key,key));
    hotkey.append(group);
  }
  let busy=false,bulk=false,dragged='',replaceKey='',controller,revision=0,queue=Promise.resolve();
  const marked=new Set(),cache=new Map();
  const name=key=>(!isSnapshot(key)&&features.backgroundNames?.[key])||title(key);
  function selected(){
    const available=validKeys();
    return backgroundKeys(features.backgroundButtons).filter(k=>available.has(k));
  }
  const stateFor=key=>project[key]||storage('readonly',s=>s.get(key));
  function invalidate(key){
    revision++;releaseInfo(cache.get(key));cache.delete(key);
  }
  dialog.addEventListener('close',()=>{
    controller?.abort();revision++;
    for(const info of cache.values())releaseInfo(info);
    cache.clear();marked.clear();bulk=false;replaceKey='';list.replaceChildren();
    $('gridBatchStatus').textContent='';
  });
  async function run(fn){
    if(busy)return;
    busy=true;field.disabled=true;$('showRules').disabled=true;
    const current=controller=new AbortController();
    try{
      const result=await fn(current.signal);
      if(result&&!current.signal.aborted)note(result);
    }catch(error){
      note(current.signal.aborted?'Загрузка отменена.':error.name==='QuotaExceededError'?'Недостаточно места для фонов.':error.message||'Не удалось сохранить изменения.');
    }finally{
      controller=null;busy=false;field.disabled=false;$('showRules').disabled=false;
      if(dialog.open)refresh();
    }
  }
  // Commit a whole import and its ordered menu together. A failed import leaves no snapshots.
  async function save(patch,imports=[]){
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
    document.dispatchEvent(new Event('studio-scene-change'));
  }
  async function saveKeys(keys,imports=[]){
    if(keys.length>maximum)throw Error('В меню помещается до '+maximum+' фонов.');
    const patch={backgroundButtons:keys};
    if(keys.length&&!features.sceneRulesLive)Object.assign(patch,{sceneRulesLive:true,sceneRulesAtBuild:false});
    await save(patch,imports);
  }
  for(const control of [start,rotation,shuffle,hotkey,hidden,music]){
    control.onchange=()=>run(async()=>{
      const patch=pickerSettings({pickerKey:hotkey.value,pickerHidden:hidden.checked,
        musicBackground:music.disabled?features.musicBackground:music.checked,randomOnStart:start.checked,
        rotationMinutes:Number(rotation.value),shuffleBackgrounds:shuffle.checked});
      await save(patch);return hint;
    });
  }
  $('backgroundEnable').onclick=()=>run(async()=>{
    await save({sceneRulesLive:true,sceneRulesAtBuild:false,includeLobby:true});return hint;
  });
  function sizeLimit(count){
    const left=maximum-selected().length;
    if(count>left)throw Error('Свободных мест в меню — '+left+'. Выберите меньше файлов.');
  }
  function checkFile(file){
    if(!file?.size||!supported.has(file.type))throw Error('Выберите непустой PNG, JPEG, WebP, GIF, MP4 или WebM.');
  }
  async function identities(except){
    const result=new Map();
    for(const key of selected()){
      if(key===except)continue;
      const digest=cache.get(key)?.key||await mediaKey(await stateFor(key));
      result.set(digest,name(key));
    }
    return result;
  }
  async function inspect(file){
    try{return await backgroundInfo({media:file})}
    catch{throw Error('Не удалось прочитать «'+file.name+'». Проверьте файл или выберите другой. Список сохранён без изменений.')}
  }
  async function addMedia(batch,signal){
    if(batch.length>maximum)sizeLimit(batch.length);
    batch.forEach(checkFile);
    const keys=selected(),seen=await identities(),imports=[],skipped=[];
    for(const media of batch){
      signal.throwIfAborted();
      const digest=await mediaKey({media});
      if(seen.has(digest)){skipped.push(media.name);continue}
      const label=media.name.replace(/\.[^.]+$/,'').trim().slice(0,60)||'Фон';
      const row={key:'scene:'+crypto.randomUUID(),name:label,time:Date.now(),scene:'normal',media:media.name};
      const state={...project.normal,media};delete state.loop;
      imports.push({row,state});seen.set(digest,label);
    }
    signal.throwIfAborted();sizeLimit(imports.length);
    if(imports.length){
      const previews=new Map();
      try{
        for(const {row,state} of imports){
          note('Проверяем файл '+(previews.size+1)+' из '+imports.length+' · '+row.media);
          previews.set(row.key,await inspect(state.media));signal.throwIfAborted();
        }
        await saveKeys([...keys,...imports.map(i=>i.row.key)],imports);
        if(!signal.aborted){
          for(const [key,info] of previews)cache.set(key,info);
          previews.clear();
        }
      }finally{for(const info of previews.values())releaseInfo(info)}
    }
    return 'Добавлено фонов — '+imports.length+'. '+(skipped.length?'Пропущено повторов — '+skipped.length+'. ':'')+(imports.length?hint:'');
  }
  $('backgroundAdd').onclick=()=>files.click();
  files.onchange=()=>{
    const batch=Array.from(files.files);files.value='';
    if(batch.length)return run(signal=>addMedia(batch,signal));
  };
  $('gridBatchAdd').onclick=()=>run(async signal=>{
    const input=$('gridBatch'),status=$('gridBatchStatus');
    status.textContent='';
    let ids;
    try{ids=[...new Set(input.value.trim().split(/[\s,;]+/).map(gridId))]}
    catch{throw Error('Введите номера или ссылки GridStudio через запятую.')}
    sizeLimit(ids.length);
    const batch=[];
    try{
      for(const id of ids){
        signal.throwIfAborted();status.textContent='Загрузка '+(batch.length+1)+' из '+ids.length+' · №'+id;
        batch.push(await gridFile(id,signal));
      }
      const result=await addMedia(batch,signal);input.value='';return result;
    }finally{status.textContent=''}
  });
  function linked(key){
    return (features.sceneRules||[]).filter(r=>r.enabled!==false&&r.target===key).length;
  }
  function unpin(keys,all=false){
    return run(async()=>{
      const keep=selected().filter(k=>!keys.includes(k));
      const used=keys.some(k=>linked(k)||k==='normal');
      const warning=used?' Обычная сцена и действующие правила продолжат использовать свои фоны.':'';
      if(all&&!await ask('Убрать все фоны из меню?','Снимки останутся в библиотеке. Кнопка «Фон» исчезнет после применения сборки.'+warning,'Убрать все'))return;
      await save({backgroundButtons:keep});bulk=false;marked.clear();
      return (keep.length?'Убрано из меню.':'Меню фонов отключено.')+warning+' '+hint;
    });
  }
  function remove(keys){
    return run(async()=>{
      const result=await updateBackgroundLibrary(storage,features,{remove:keys,
        confirm:async({message})=>!!await ask('Удалить из библиотеки?',message,'Удалить')});
      if(!result)return;
      keys.forEach(invalidate);marked.clear();bulk=false;
      return 'Удалено снимков — '+keys.length+'. '+hint;
    });
  }
  function rename(key){
    return run(async()=>{
      const value=await ask('Название фона','До 60 символов. Название будет видно в меню Dota.','Сохранить',name(key));
      if(!value||value===name(key))return;
      if(isSnapshot(key))await updateBackgroundLibrary(storage,features,{rename:{key,name:value}});
      else await save({backgroundNames:{...features.backgroundNames,[key]:value}});
      return hint;
    });
  }
  const replacement=$('backgroundReplaceFile');
  replacement.onchange=()=>{
    const key=replaceKey,file=replacement.files[0];replacement.value='';replaceKey='';
    if(!key||!file)return;
    return run(async signal=>{
      checkFile(file);
      const seen=await identities(key),duplicate=seen.get(await mediaKey({media:file}));
      const question=(duplicate?'Этот файл уже есть в меню под именем «'+duplicate+'». ':'')+
        'Новый файл — «'+file.name+'». Место в списке, название и правила сохранятся. Интервал видео сбросится.'+
        (!isSnapshot(key)?' Изменится и сцена «'+title(key)+'».':'');
      signal.throwIfAborted();
      if(!await ask('Заменить «'+name(key)+'»?',question,'Заменить'))return;
      const preview=await inspect(file);
      try{
        signal.throwIfAborted();
        if(isSnapshot(key))await updateBackgroundLibrary(storage,features,{replace:{key,media:file}});
        else await replaceSlot(key,file);
        invalidate(key);
        if(!signal.aborted)cache.set(key,preview);
        return 'Фон заменён. '+hint;
      }finally{if(cache.get(key)!==preview)releaseInfo(preview)}
    });
  };
  $('backgroundClear').onclick=()=>unpin(selected(),true);
  $('backgroundSelect').onclick=()=>{bulk=!bulk;marked.clear();draw()};
  $('backgroundUnpin').onclick=()=>unpin(selected().filter(key=>marked.has(key)));
  $('backgroundDelete').onclick=()=>remove([...marked]);
  function updateBulk(keys){
    $('backgroundTotal').textContent='Выбрано · '+marked.size;
    $('backgroundUnpin').disabled=!keys.some(key=>marked.has(key));
    const fixed=[...marked].some(key=>!isSnapshot(key));
    $('backgroundDelete').disabled=!marked.size||fixed;
    $('backgroundDelete').title=fixed?'Основные сцены можно только убрать из меню.':'Удалить выбранные снимки';
  }
  function move(from,to){
    return run(async()=>{
      await saveKeys(reorder(selected(),from,to));return 'Порядок сохранён. '+hint;
    });
  }
  function rowFor(key,keys){
    const index=keys.indexOf(key),active=index>=0,label=name(key);
    const row=el('div','bg-item'+(active?' in-game':''));
    row.dataset.key=key;
    const box=el('input');box.type='checkbox';box.checked=bulk?marked.has(key):active;
    box.disabled=!bulk&&!active&&keys.length>=maximum;
    box.ariaLabel=(bulk?'Отметить ':active?'Убрать из меню ':'Добавить в меню ')+label;
    box.onchange=()=>{
      if(bulk){
        if(box.checked)marked.add(key);else marked.delete(key);
        row.classList.toggle('marked',box.checked);updateBulk(keys);return;
      }
      if(!box.checked)return unpin([key]);
      return run(async()=>{await saveKeys([...keys,key]);return hint});
    };
    const image=el('img');image.alt='';image.draggable=false;
    const body=el('label','bg-choice'),text=el('span'),detail=el('small');
    const rules=linked(key),role=(!isSnapshot(key)?title(key):'Снимок')+(rules?' · правил — '+rules:'');
    detail.textContent=role;
    const line=el('b','',label);line.title=label;
    text.append(line,detail);
    body.append(box,el('span','bg-position',active?String(index+1):'–'),image,text);row.append(body);
    const paint=info=>{
      if(info?.src){
        image.src=info.src;
        detail.textContent=role+' · '+(info.estimated?'≈ ':'')+mib(info.size);
      }else detail.textContent=role+' · нет превью';
    };
    if(bulk){row.classList.toggle('marked',marked.has(key));return {row,paint}}
    const controls=el('div','bg-actions');
    if(active){
      row.draggable=true;
      row.ondragstart=e=>{
        dragged=key;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',key);
      };
      row.ondragend=()=>{dragged='';list.querySelectorAll('.drop-target').forEach(n=>n.classList.remove('drop-target'))};
      row.ondragover=e=>{
        if(!dragged||dragged===key)return;
        e.preventDefault();row.classList.add('drop-target');e.dataTransfer.dropEffect='move';
      };
      row.ondragleave=e=>{if(!row.contains(e.relatedTarget))row.classList.remove('drop-target')};
      row.ondrop=e=>{
        if(!dragged||dragged===key)return;
        e.preventDefault();const from=keys.indexOf(dragged);dragged='';move(from,index);
      };
      const up=button('↑','Поднять «'+label+'»',()=>move(index,index-1));
      const down=button('↓','Опустить «'+label+'»',()=>move(index,index+1));
      up.disabled=index===0;down.disabled=index===keys.length-1;
      controls.append(up,down);
    }
    const edit=button('','Переименовать «'+label+'»',()=>rename(key));
    edit.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16 12-12 4 4L8 20H4zM14 6l4 4"/></svg>';
    controls.append(edit,button('Заменить','Заменить файл «'+label+'»',()=>{replaceKey=key;replacement.click()}));
    if(active)controls.append(button('×','Убрать «'+label+'» из меню',()=>unpin([key]),'bg-remove'));
    if(isSnapshot(key)){
      const del=button('','Удалить «'+label+'» из библиотеки',()=>remove([key]),'bg-danger');
      del.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/></svg>';
      controls.append(del);
    }
    row.append(controls);return {row,paint};
  }
  function paintBudget(keys,needed){
    const {size,estimated,missing,duplicates}=backgroundUsage(keys,needed,cache);
    const meter=$('backgroundMeter'),budget=$('backgroundBudget');
    $('backgroundSize').textContent=(missing?'от ':estimated?'≈ ':'')+mib(size)+' / 512 МиБ';
    meter.value=size/1048576;
    const warnings=[];
    if(duplicates.length)warnings.push('Совпадают фоны '+duplicates.map(pair=>pair.join(' и ')).join(', ')+'.');
    if(size>512*1048576)warnings.push('Сократите видео или уберите часть фонов.');
    if(missing)warnings.push('Размер некоторых фонов пока неизвестен.');
    budget.classList.toggle('bg-warning',!!warnings.length);
    budget.textContent=warnings.join(' ')||'Учтены обычная сцена и правила. Лимит общий для всех ресурсов сборки.';
  }
  function previews(keys,rows){
    const version=++revision;
    const needed=new Set(['normal',...keys,...(features.sceneRules||[]).filter(r=>r.enabled!==false).map(r=>r.target).filter(k=>rows.has(k))]);
    for(const [key,item] of rows)if(cache.has(key))item.paint(cache.get(key));
    paintBudget(keys,needed);
    // A single decoder at a time, shared across redraws. Release object URLs on close.
    queue=queue.then(async()=>{
      for(const key of new Set([...needed,...rows.keys()])){
        if(version!==revision)return;
        if(cache.has(key))continue;
        let info;
        try{info=await backgroundInfo(await stateFor(key))}
        catch{info=null}
        if(version!==revision){releaseInfo(info);return}
        cache.set(key,info);rows.get(key)?.paint(info);
        if(needed.has(key))paintBudget(keys,needed);
      }
    });
  }
  function draw(){
    const keys=selected(),settings=pickerSettings(features),full=keys.length>=maximum;
    hidden.checked=settings.pickerHidden;hotkey.value=settings.pickerKey;
    music.disabled=!globalThis.playsinMusicAddress;music.checked=!music.disabled&&settings.musicBackground;
    $('musicHint').textContent=music.disabled?'Доступно в приложении с музыкальным виджетом.':'Отдельный режим вне лимита. Оставьте Studio в трее и включите музыку.';
    $('pickerHint').hidden=!hidden.checked;
    start.checked=settings.randomOnStart;rotation.value=String(settings.rotationMinutes);
    shuffle.checked=settings.shuffleBackgrounds;shuffle.disabled=!settings.rotationMinutes;
    $('rotationHint').textContent=!keys.length?'Добавьте фоны, чтобы включить смену.':
      settings.rotationMinutes?(keys.length<2?'Для смены нужны хотя бы два разных фона.':
        (settings.shuffleBackgrounds?'Каждый фон появится один раз за круг.':'Фоны идут по порядку в списке.')+
        (settings.randomOnStart?' Первый выбирается случайно.':'')):
      settings.randomOnStart?'Один случайный фон на весь запуск игры.':'Без подходящего правила откроется обычное лобби.';
    $('backgroundMode').hidden=!keys.length||features.sceneRulesLive&&features.includeLobby!==false;
    $('backgroundMode').firstElementChild.textContent=features.includeLobby===false?'Оформление лобби выключено.':'Меню не попадёт в сборку. Включите смену в игре.';
    $('backgroundAdd').disabled=$('gridBatchAdd').disabled=full||bulk;
    $('backgroundClear').disabled=!keys.length||bulk;
    $('backgroundCount').textContent=keys.length+' / '+maximum;
    $('backgroundBulk').hidden=!bulk;
    $('backgroundSelect').textContent=bulk?'Готово':'Выбрать несколько';
    $('backgroundHelp').textContent=bulk?'Отметьте строки. Основные сцены можно только убрать из меню.':
      full?'Все места заняты. Замените файл или уберите фон из меню.':
      'Галочка добавляет фон в меню. Перетащите строку, чтобы изменить порядок.';
    updateBulk(keys);
    const rows=new Map(),previous=list.scrollTop;
    list.replaceChildren();
    if(!keys.length)list.append(el('p','bg-empty','Выберите сцены ниже или добавьте файлы. Пока список пуст, кнопка «Фон» в Dota скрыта.'));
    for(const key of new Set([...keys,...validKeys()])){
      if(rows.size===keys.length)list.append(el('h4','','Доступные сцены'));
      const item=rowFor(key,keys);rows.set(key,item);list.append(item.row);
    }
    list.scrollTop=previous;
    if(!field.hidden)previews(keys,rows);
    else revision++;
  }
  return draw;
}

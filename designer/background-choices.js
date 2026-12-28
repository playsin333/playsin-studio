import {brightness} from './backdrop-contrast.js';
import {checkFile,updateBackgroundLibrary} from './background-library.js';
import {backgroundInfo,backgroundUsage,mediaKey,mib,releaseInfo} from './background-media.js';

import {favoriteEntries,gridEntries,importBackgrounds,localEntries} from './background-batch.js';
import {editLoop} from './loop-editor.js';
import {isMoving,loopSummary} from './loop-media.js';
import {wallpaperKey} from './lobby-presets.js';
export const maximum=20;
const keyGroups=[
  ['Функциональные клавиши',Array.from({length:12},(_,i)=>'F'+(i+1))],
  ['Буквы',Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ')],
  ['Цифры',Array.from('0123456789')]
];
const pickerKeys=new Set(['',...keyGroups.flatMap(([,keys])=>keys)]);
export const pickerFields=['pickerKey','pickerHidden','musicBackground','randomOnStart','shuffleBackgrounds',
  'rotationMinutes','rotationSeconds','afterClip','visibleOnly','finishLoop','fadeBackground','sceneHoldSeconds','backgroundDurations'];
const presets=[5,10,15,30];
const seconds=value=>Number.isSafeInteger(value)&&value>=1&&value<=86400?value:0;
export function rotationTime(settings){
  return seconds(settings?.rotationSeconds)||(presets.includes(settings?.rotationMinutes)?settings.rotationMinutes*60:0);
}
export function pickerSettings(settings){
  const time=settings?.afterClip===true?0:rotationTime(settings),minutes=presets.includes(time/60)?time/60:0;
  const durations=Object.entries(settings?.backgroundDurations||{}).filter(([id,value])=>validKey.test(id)&&seconds(value));
  return {
    pickerKey:pickerKeys.has(settings?.pickerKey)?settings.pickerKey:'F8',
    pickerHidden:settings?.pickerHidden===true&&settings?.pickerKey!=='',musicBackground:settings?.musicBackground!==false,
    randomOnStart:settings?.randomOnStart===true,shuffleBackgrounds:settings?.shuffleBackgrounds===true,
    rotationMinutes:minutes,
    ...(!minutes&&time?{rotationSeconds:time}:{}),
    ...(seconds(settings?.sceneHoldSeconds)?{sceneHoldSeconds:settings.sceneHoldSeconds}:{}),
    ...(durations.length?{backgroundDurations:Object.fromEntries(durations)}:{}),
    ...Object.fromEntries(['afterClip','visibleOnly','finishLoop','fadeBackground'].filter(key=>settings?.[key]===true).map(key=>[key,true]))
  };
}
const validKey=/^(?:normal|win|loss|scene:[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i;
function formatTime(n){
  return n%60?n+' с':n%3600?n/60+' мин':n/3600+' ч';
}
function durationEditor(title,description,value,reset){
  const dialog=$('durationDialog'),field=$('durationValue'),unit=$('durationUnit'),clear=$('durationReset');
  $('durationTitle').textContent=title;$('durationDescription').textContent=description;
  clear.hidden=!reset;clear.textContent=reset||'';
  unit.value=String(value%60?1:value%3600?60:3600);
  field.value=value/Number(unit.value);
  unit.onchange=()=>{field.max=86400/Number(unit.value)};
  unit.onchange();dialog.returnValue='';
  return new Promise(resolve=>{
    dialog.onclose=()=>resolve(dialog.returnValue==='apply'?seconds(field.valueAsNumber*Number(unit.value)):
      dialog.returnValue==='reset'?0:null);
    dialog.showModal();field.focus();field.select();
  });
}
export function backgroundKeys(raw){
  return [...new Set(Array.isArray(raw)?raw:[])].filter(k=>typeof k==='string'&&validKey.test(k)).slice(0,maximum);
}

const $=id=>document.getElementById(id);
const isSnapshot=key=>key.startsWith('scene:');
const loopSource=state=>state.media||'assets/'+wallpaperKey(state.preset)+'.webm';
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
export function bindBackgroundChoices({storage,features,project,validKeys,title,note,addRows,refresh,replaceSlot,snapshotTime,chooseFavorites}){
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
    cache.clear();marked.clear();bulk=false;replaceKey='';list.replaceChildren();list.classList.remove('receiving');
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
  const visible=$('visibleOnly'),finish=$('finishLoop'),fade=$('fadeBackground'),light=$('bgLight'),dim=$('bgDim');
  light.oninput=()=>{$('bgLightAmount').textContent=light.value+'%'};
  for(const control of [start,shuffle,hotkey,hidden,music,visible,finish,fade,light,dim]){
    control.onchange=()=>run(async()=>{
      let feedback=hint;
      if(!hotkey.value&&hidden.checked){
        if(control===hidden){hotkey.value='F8';feedback='Кнопка скрыта. Для открытия меню назначена F8. '+hint}
        else{hidden.checked=false;feedback='Без клавиши кнопка «Фон» останется видимой. '+hint}
      }
      const patch={pickerKey:hotkey.value,pickerHidden:hidden.checked,
        musicBackground:music.disabled?features.musicBackground:music.checked,randomOnStart:start.checked,
        visibleOnly:visible.checked,finishLoop:finish.checked,fadeBackground:fade.checked,shuffleBackgrounds:shuffle.checked};
      if(control===light||control===dim)Object.assign(patch,{backgroundDim:dim.checked,backgroundBrightness:Number(light.value)});
      await save(patch);return feedback;
    });
  }
  rotation.onchange=$('editRotation').onclick=()=>run(async()=>{
    const custom=rotation.value==='custom',afterClip=rotation.value==='clip';
    const time=custom?await durationEditor('Свой интервал','Как долго показывать каждый фон по умолчанию?',rotationTime(features)||60):
      afterClip?0:Number(rotation.value)*60;
    if(time===null)return;
    const preset=presets.includes(time/60);
    await save({rotationMinutes:preset?time/60:0,rotationSeconds:preset?0:time,afterClip});return hint;
  });
  $('sceneHold').onclick=()=>run(async()=>{
    const value=await durationEditor('Сцена после матча','Сколько показывать сцену по герою или исходу матча? Затем снова сработают правила времени или «Авто».',
      features.sceneHoldSeconds||120,'Без ограничения');
    if(value===null)return;
    await save({sceneHoldSeconds:value});return hint;
  });
  function durationButton(key,label){
    const own=seconds(features.backgroundDurations?.[key]),base=rotationTime(features);
    const enabled=base||features.afterClip;
    const text=own?formatTime(own):features.afterClip?'Ролик':base?formatTime(base):'Таймер';
    const edit=button(text,enabled?'Время показа «'+label+'»'+(own?'':' · общий интервал'):'Сначала включите смену фона',()=>run(async()=>{
      const value=await durationEditor('Время показа','Фон «'+label+'». Настройка действует только в режиме «Авто».',own||base||5,'Как у всех');
      if(value===null)return;
      const times={...features.backgroundDurations};
      if(value)times[key]=value;else delete times[key];
      await save({backgroundDurations:times});return hint;
    }),'bg-duration');
    edit.disabled=!enabled;edit.dataset.custom=String(!!own);return edit;
  }
  $('backgroundEnable').onclick=()=>run(async()=>{
    await save({sceneRulesLive:true,sceneRulesAtBuild:false,includeLobby:true});return hint;
  });
  async function identities(except){
    const result=new Map();
    for(const key of selected()){
      if(key===except)continue;
      const digest=cache.get(key)?.key||await mediaKey(await stateFor(key));
      result.set(digest,name(key));
    }
    return result;
  }
  async function previewInfo(state){
    const info=await backgroundInfo(state);
    return {...info,moving:!state.media||isMoving(state.media),loop:state.loop};
  }
  async function inspect(file){
    try{return await previewInfo({media:file})}
    catch{throw Error('Не удалось прочитать «'+file.name+'». Проверьте файл или выберите другой. Список сохранён без изменений.')}
  }
  async function addMedia(entries,signal,grid=false){
    const keys=selected(),status=$('gridBatchStatus');
    try{
      const result=await importBackgrounds({
        entries,signal,cache,base:project.normal,left:maximum-keys.length,seen:await identities(),inspect:previewInfo,
        progress:text=>{if(grid)status.textContent=text;else note(text)},
        approve:(count,details)=>ask('Добавить остальные фоны?','Часть файлов пропущена.\n\n'+details,'Добавить ('+count+')'),
        commit:imports=>saveKeys([...keys,...imports.map(i=>i.row.key)],imports)
      });
      if(result.added&&grid)$('gridBatch').value='';
      return result.message+(result.added?' '+hint:'');
    }finally{if(grid)status.textContent=''}
  }
  $('backgroundAdd').onclick=()=>files.click();
  function addFiles(batch){
    if(!batch.length)return;
    if(bulk){note('Завершите выбор фонов перед загрузкой.');return}
    return run(signal=>addMedia(localEntries(batch),signal));
  }
  files.onchange=()=>{
    const batch=Array.from(files.files);files.value='';
    return addFiles(batch);
  };
  field.addEventListener('studio-background-files',e=>addFiles(e.detail));
  field.addEventListener('dragover',e=>{
    if(!e.dataTransfer.types.includes('Files'))return;
    e.preventDefault();e.dataTransfer.dropEffect=busy||bulk?'none':'copy';
    if(!busy&&!bulk)list.classList.add('receiving');
  });
  field.addEventListener('dragleave',e=>{if(!field.contains(e.relatedTarget))list.classList.remove('receiving')});
  field.addEventListener('drop',e=>{
    list.classList.remove('receiving');
    if(!e.dataTransfer.files.length)return;
    e.preventDefault();addFiles(Array.from(e.dataTransfer.files));
  });
  $('backgroundFavorites').onclick=()=>run(async signal=>{
    const rows=await chooseFavorites(maximum-selected().length);
    if(rows.length)return addMedia(favoriteEntries(rows,storage),signal);
  });
  $('gridBatchAdd').onclick=()=>run(signal=>addMedia(gridEntries($('gridBatch').value),signal,true));

  async function preview(key){
    if(busy)return;
    try{
      const time=snapshotTime(key),state=await stateFor(key);
      if(!dialog.open)return;
      if(!state)throw Error('Снимок недоступен. Откройте список заново.');
      const source=loopSource(state);
      await editLoop({source,loop:state.loop,title:name(key),save:async loop=>{
        if(!dialog.open)throw Error('Откройте список заново.');
        if(isSnapshot(key)){
          await updateBackgroundLibrary(storage,features,{trim:{key,time,loop}});
          document.dispatchEvent(new Event('studio-scene-change'));
        }else{
          if(project[key]!==state||loopSource(state)!==source)
            throw Error('Фон изменился. Откройте монтаж заново.');
          await replaceSlot(key,state.media,loop);
        }
        invalidate(key);refresh();
        note((loop?loopSummary(loop)+' сохранена.':'Выбран весь ролик.')+' '+hint);
      }});
    }catch(error){note(error.message||'Не удалось открыть фон.')}
  }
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
    const body=el('div','bg-choice'),text=el('label'),detail=el('small');
    box.id='backgroundChoice-'+key;text.htmlFor=box.id;
    const cover=bulk?el('label'):button('','Открыть «'+label+'»',()=>preview(key),'bg-preview');
    if(bulk)cover.htmlFor=box.id;
    cover.append(image);
    const rules=linked(key),role=[isSnapshot(key)?'Снимок':title(key)!==label?title(key):'',rules?'правил — '+rules:''].filter(Boolean).join(' · ');
    detail.textContent=role;
    const line=el('b','',label);line.title=label;
    text.append(line,detail);
    const position=el('label','bg-position',active?String(index+1):'–');position.htmlFor=box.id;
    body.append(box,position,cover,text);row.append(body);
    const paint=info=>{
      if(info?.src){
        image.src=info.src;
        const size=info.size<102400?Math.ceil(info.size/1024)+' КиБ':mib(info.size);
        detail.textContent=[role,info.loop&&loopSummary(info.loop),(info.estimated?'≈ ':'')+size]
          .filter(Boolean).map(part=>part.replaceAll(' ','\u00a0')).join(' · ');
        detail.classList.toggle('has-loop',!!info.loop);
        detail.title=detail.textContent;
        if(!bulk){
          cover.title=cover.ariaLabel=(info.moving?'Смотреть и обрезать':'Посмотреть')+' «'+label+'»';
          cover.dataset.moving=String(info.moving);
          if(!info.moving&&active&&features.afterClip&&!seconds(features.backgroundDurations?.[key]))
            row.querySelector('.bg-duration').textContent='5 с';
        }
      }else detail.textContent=(role?role+' · ':'')+'Нет превью';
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
      controls.append(durationButton(key,label),up,down);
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
        try{info=await previewInfo(await stateFor(key))}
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
    $('pickerSummary').textContent=hotkey.value||'Без клавиши';
    music.disabled=!globalThis.playsinMusicAddress;music.checked=!music.disabled&&settings.musicBackground;
    $('musicHint').textContent=music.disabled?'Доступно в приложении с музыкальным виджетом.':'Отдельный режим вне лимита. Оставьте Studio в трее и включите музыку.';
    $('pickerHint').hidden=!hidden.checked&&!!hotkey.value;
    $('pickerHint').textContent=hotkey.value?'Меню открывается по '+hotkey.value+'.':'Если скрыть кнопку, для меню будет назначена F8.';
    const timed=!!(rotationTime(settings)||settings.afterClip);
    start.checked=settings.randomOnStart;
    rotation.value=settings.afterClip?'clip':settings.rotationSeconds?'custom':String(settings.rotationMinutes);
    $('editRotation').hidden=!settings.rotationSeconds;
    $('editRotation').textContent=settings.rotationSeconds?'Каждые '+formatTime(settings.rotationSeconds)+' · Изменить':'';
    shuffle.checked=settings.shuffleBackgrounds;shuffle.disabled=!timed;
    visible.checked=!!settings.visibleOnly;visible.disabled=!timed;
    finish.checked=!!settings.finishLoop;finish.disabled=!timed;$('finishLoopLine').hidden=!!settings.afterClip;
    fade.checked=!!settings.fadeBackground;
    dim.checked=!!features.backgroundDim;light.value=brightness(features);light.disabled=!dim.checked;
    $('bgLightAmount').textContent=dim.checked?light.value+'%':'Выкл.';
    $('sceneHold').textContent=settings.sceneHoldSeconds?formatTime(settings.sceneHoldSeconds):'Без ограничения';
    $('holdHint').textContent=settings.sceneHoldSeconds?'Через '+formatTime(settings.sceneHoldSeconds)+' правила по герою и исходу перестанут действовать.':
      'Правила по герою и исходу могут остановить таймер до следующего матча.';
    $('rotationHint').textContent=!keys.length?'Добавьте фоны, чтобы включить смену.':
      timed?(keys.length<2?'Для смены нужны хотя бы два разных фона.':
        (settings.afterClip?'Один показ ролика, для картинок — 5 с. ':'')+
        'Нажмите время в строке, чтобы задать интервал для одного фона.'):
      settings.randomOnStart?'Один случайный фон на весь запуск игры.':'Ручной выбор закрепляет фон до возврата в «Авто».';
    $('backgroundMode').hidden=!keys.length||features.sceneRulesLive&&features.includeLobby!==false;
    $('backgroundMode').firstElementChild.textContent=features.includeLobby===false?'Оформление лобби выключено.':'Меню не попадёт в сборку. Включите смену в игре.';
    $('backgroundFavorites').disabled=$('backgroundAdd').disabled=$('gridBatchAdd').disabled=full||bulk;
    $('backgroundClear').disabled=!keys.length||bulk;
    $('backgroundCount').textContent=keys.length+' / '+maximum;
    $('backgroundBulk').hidden=!bulk;
    $('backgroundSelect').textContent=bulk?'Готово':'Выбрать несколько';
    $('backgroundHelp').textContent=bulk?'Отметьте строки. Основные сцены можно только убрать из меню.':
      full?'Мест нет. Уберите или замените фон. Нажмите миниатюру для просмотра и монтажа.':
      'Перетащите сюда файлы. Строки можно менять местами. Нажмите миниатюру для просмотра и монтажа.';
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

// All positions refer to the original source, in milliseconds on a 25 fps timeline.
export function timecode(ms){
  const minutes=Math.floor(ms/60000),seconds=((ms%60000)/1000).toFixed(2);
  return minutes+':'+seconds.padStart(5,'0');
}
export const alignStart=(ms,limit)=>Math.max(0,Math.min(limit,Math.round(ms/40)*40));
export function introMessage(dark,start,limit){
  if(dark===null)return {text:'Яркость не удалось проверить. Посмотри начало фрагмента.',next:null};
  if(!dark)return {text:'8 секунд без звука. Проверь переход от конца к началу.',next:null};
  const text=dark===8000?'Весь фрагмент очень тёмный.':'Тёмное начало длится '+(dark/1000).toFixed(2)+' с.';
  const next=alignStart(start+dark,limit);
  return {text:text+(limit?' Можно оставить как есть или выбрать другое начало.':' Проверь ролик перед добавлением.'),next:next>start?next:null};
}

export async function pickClip({q,rpc,paint,info}){
  const dialog=q('#clipPicker'),video=q('#clipMovie'),bar=q('#clipStart'),field=q('#clipSeconds');
  const note=q('#clipNote'),accept=q('#clipAccept'),skip=q('#clipSkip'),retry=q('#clipRetry');
  const limit=info.limitMs;
  const controller=new AbortController();
  const on=(element,name,fn)=>element.addEventListener(name,fn,{signal:controller.signal});
  let start=0,ready=-1,timer,active=null,url='',next=null,accepted=false,revision=0;
  q('#clipName').textContent=info.name;
  q('#clipDuration').textContent=!info.durationMs?'Длительность неизвестна. Доступно начало ролика.':
    timecode(info.durationMs)+(info.durationMs<=8000?' · По кругу до 8 с':' · 25 кадров/с');
  bar.max=limit;field.max=limit/1000;
  q('#clipAdjust').hidden=!limit;
  q('#clipBack').onclick=()=>select(start-1000);
  q('#clipForward').onclick=()=>select(start+1000);
  function release(){
    video.pause();video.removeAttribute('src');video.load();
    if(url)URL.revokeObjectURL(url);
    url='';
  }
  async function load(){
    if(active||!dialog.open||ready===start)return;
    const request=revision;
    active=rpc('previewMedia',{startMs:start});
    try{
      const {video:encoded,darkMs}=await active;
      if(!dialog.open||request!==revision)return;
      const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
      url=URL.createObjectURL(new Blob([bytes],{type:'video/mp4'}));
      video.src=url;video.muted=true;
      video.play().catch(()=>{});
      const hint=introMessage(darkMs,start,limit);
      next=hint.next;skip.hidden=next===null;
      skip.textContent=darkMs===8000?'Дальше по ролику':'Начать с '+timecode(next??0);
      note.textContent=hint.text;note.classList.toggle('dimIntro',!!darkMs);
      ready=start;accept.disabled=false;
    }catch(error){
      if(!dialog.open||request!==revision)return;
      note.textContent=error.message;note.classList.add('dimIntro');retry.hidden=false;
    }finally{
      active=null;
      if(dialog.open&&request!==revision)schedule();
    }
  }
  function schedule(delay=250){
    clearTimeout(timer);
    timer=setTimeout(load,delay);
  }
  function select(ms,typing=false,delay=250){
    if(!Number.isFinite(ms))return;
    start=alignStart(ms,limit);
    bar.value=start;if(limit)paint(bar);
    if(!typing)field.value=(start/1000).toFixed(2);
    const end=start+8000;
    const wraps=info.durationMs&&end>info.durationMs;
    q('#clipFrom').textContent=timecode(start)+' → '+timecode(wraps?end%info.durationMs:end)+(wraps?' ↻':'');
    q('#clipBack').disabled=start===0;q('#clipForward').disabled=start===limit;
    revision++;ready=-1;
    release();
    note.textContent='Готовлю предпросмотр…';note.classList.remove('dimIntro');
    retry.hidden=skip.hidden=accept.disabled=true;
    schedule(delay);
  }
  on(bar,'input',()=>select(+bar.value));
  on(field,'input',()=>select(field.valueAsNumber*1000,true));
  on(field,'change',()=>{field.value=(start/1000).toFixed(2)});
  on(skip,'click',()=>select(next,false,0));
  on(retry,'click',()=>select(start,false,0));
  on(video,'error',()=>{
    if(url&&dialog.open){
      note.textContent='Не удалось показать фрагмент в WebView2. Можно повторить предпросмотр или добавить фон.';
      note.classList.add('dimIntro');retry.hidden=false;
    }
  });
  on(accept,'click',()=>{if(ready===start){accepted=true;dialog.close()}});
  on(q('#clipCancel'),'click',()=>dialog.close());
  const closed=new Promise(resolve=>on(dialog,'close',resolve));
  dialog.showModal();
  try{
    select(0,false,0);
    await closed;
    return accepted?start:null;
  }finally{
    clearTimeout(timer);controller.abort();release();
    q('#clipBack').onclick=q('#clipForward').onclick=null;
    if(active)await active.catch(()=>{});
  }
}

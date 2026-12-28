import {timelineSource,normaliseLoop,paintFrame,seconds,isMoving} from './loop-media.js';

export async function editLoop({source,loop,title,crop,save}){
  if(document.getElementById('loopEditor'))return;
  const dialog=document.createElement('dialog');dialog.id='loopEditor';dialog.setAttribute('aria-labelledby','loopHeading');
  dialog.innerHTML='<div class="dialog-heading"><h2 id="loopHeading">Монтаж петли</h2><button type="button" data-close aria-label="Закрыть">×</button></div><p class="loop-source"></p><div class="loop-monitor"><canvas aria-label="Предпросмотр игрового кадра"></canvas></div><fieldset disabled><div class="loop-time"><span>Время источника</span><output data-time>0 с</output></div><div class="loop-rail"><i></i><input type="range" data-cursor min="0" step="0.001" value="0" aria-label="Текущий кадр исходника"><button type="button" data-pin="start" role="slider" aria-label="Начало петли" aria-orientation="horizontal"></button><button type="button" data-pin="end" role="slider" aria-label="Конец петли" aria-orientation="horizontal"></button></div><div class="loop-fields"><label>Начало, с<input type="number" data-start min="0" step="0.001"></label><button data-mark="start">Начало по кадру</button><label>Конец, с<input type="number" data-end min="0" step="0.001"></label><button data-mark="end">Конец по кадру</button></div><div class="loop-actions"><button data-play>Воспроизвести</button><button data-seam>Проверить стык</button><button data-full>Весь ролик</button></div></fieldset><div class="loop-bottom"><output data-status role="status">Открываем исходник…</output><button data-save class="accent" disabled>Сохранить петлю</button></div>';
  document.body.append(dialog);dialog.showModal();
  const q=selector=>dialog.querySelector(selector),canvas=q('canvas'),cursor=q('[data-cursor]');
  const start=q('[data-start]'),end=q('[data-end]'),status=q('[data-status]'),apply=q('[data-save]');
  const rail=q('.loop-rail'),play=q('[data-play]'),seam=q('[data-seam]');
  const still=typeof source!=='string'&&!isMoving(source);
  if(still){
    q('#loopHeading').textContent='Просмотр фона';
    q('fieldset').hidden=true;apply.hidden=true;
  }
  canvas.width=crop?477:640;canvas.height=crop?435:360;q('.loop-source').textContent=title;
  let media=null,duration=0,point=0,raf=0,mode='',playingSince=0,painted=false,painting=false,pending=null,closed=false,saving=false;
  function stop(){
    mode='';cancelAnimationFrame(raf);raf=0;play.textContent='Воспроизвести';seam.textContent='Проверить стык';
  }
  dialog.addEventListener('close',()=>{closed=true;stop();media?.close();dialog.remove();},{once:true});
  q('[data-close]').onclick=()=>{if(!saving)dialog.close()};
  dialog.oncancel=e=>{if(saving)e.preventDefault()};
  function range(){return normaliseLoop({start:start.valueAsNumber,end:end.valueAsNumber},duration);}
  function showRange(){
    let chosen;
    try{chosen=range();}catch(e){apply.disabled=true;play.disabled=seam.disabled=true;status.textContent=e.message;return null;}
    play.disabled=seam.disabled=false;apply.disabled=saving;
    rail.style.setProperty('--loop-start',(chosen.start/duration*100)+'%');rail.style.setProperty('--loop-end',(chosen.end/duration*100)+'%');
    for(const [key,t] of [['start',chosen.start],['end',chosen.end]]){
      const handle=q('[data-pin='+key+']');handle.setAttribute('aria-valuemin','0');handle.setAttribute('aria-valuemax',duration.toFixed(3));handle.setAttribute('aria-valuenow',String(t));handle.setAttribute('aria-valuetext',seconds(t)+' с');
    }
    status.textContent='Длина петли '+seconds(chosen.end-chosen.start)+' с';return chosen;
  }
  async function paint(time){
    pending=time;point=time;cursor.value=time;q('[data-time]').textContent=seconds(time)+' / '+seconds(duration)+' с';
    if(painting||!media)return;
    painting=true;
    try{
      while(pending!==null&&!closed){
        const at=pending;pending=null;
        const frame=await media.frameAt(at);
        if(!closed){paintFrame(canvas,frame,crop);painted=true;}
      }
    }catch(e){if(!closed){stop();status.textContent=e.message;}}
    finally{painting=false;}
  }
  function run(next){
    if(mode===next){stop();showRange();return;}
    stop();const r=showRange();if(!r)return;
    mode=next;playingSince=performance.now();const span=r.end-r.start,edge=Math.min(.8,span/2);
    const base=next==='seam'?0:(point>=r.start&&point<r.end?point-r.start:0);
    (next==='seam'?seam:play).textContent='Пауза';
    function tick(now){
      if(closed||!mode)return;
      const elapsed=(now-playingSince)/1000;
      let t;
      if(mode==='seam'){
        const t0=elapsed%(2*edge);
        t=t0<edge?r.end-edge+t0:r.start+t0-edge;
        status.textContent=t0<edge?'Стык · конец петли':'Стык · начало петли';
      }else t=r.start+(base+elapsed)%span;
      if(!painting)paint(t);raf=requestAnimationFrame(tick);
    }
    tick(performance.now());
  }
  function change(key,follow){
    stop();const r=showRange();
    if(r&&follow)paint(key==='start'?r.start:Math.max(r.start,r.end-.001));
  }
  cursor.oninput=()=>{stop();showRange();paint(cursor.valueAsNumber);};
  for(const [key,input] of [['start',start],['end',end]]){
    const handle=q('[data-pin='+key+']');
    function moveTo(t){
      const min=key==='start'?0:start.valueAsNumber+.001,max=key==='start'?end.valueAsNumber-.001:duration;
      if(!Number.isFinite(min)||!Number.isFinite(max))return;
      input.value=Math.max(min,Math.min(max,t)).toFixed(3);change(key,true);
    }
    function drag(e){
      if(!handle.hasPointerCapture(e.pointerId))return;
      const rect=rail.getBoundingClientRect();moveTo((e.clientX-rect.left)/rect.width*duration);
    }
    handle.onpointerdown=e=>{if(e.button===0){e.preventDefault();handle.focus();handle.setPointerCapture(e.pointerId);drag(e);}};
    handle.onpointermove=drag;
    handle.onpointerup=e=>{if(handle.hasPointerCapture(e.pointerId)){drag(e);handle.releasePointerCapture(e.pointerId);}};
    handle.onkeydown=e=>{
      const step=e.shiftKey?.1:.01;
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();moveTo(input.valueAsNumber+(e.key==='ArrowLeft'?-step:step));}
      if(e.key==='Home'||e.key==='End'){e.preventDefault();moveTo(e.key==='Home'?0:duration);}
    };
    input.oninput=()=>change(key,true);
    q('[data-mark="'+key+'"]').onclick=()=>{input.value=point.toFixed(3);change(key,false);};
  }
  play.onclick=()=>run('play');seam.onclick=()=>run('seam');
  q('[data-full]').onclick=()=>{stop();start.value='0';end.value=duration.toFixed(3);showRange();paint(0);};
  apply.onclick=async()=>{
    if(saving||still)return;const r=showRange();if(!r)return;stop();saving=true;apply.disabled=true;
    q('fieldset').disabled=true;q('[data-close]').disabled=true;
    try{await save(r.start===0&&Math.abs(r.end-duration)<.0011?null:r);dialog.close();}
    catch(e){saving=false;apply.disabled=false;q('fieldset').disabled=false;q('[data-close]').disabled=false;status.textContent=e.message;}
  };
  try{
    const opened=await timelineSource(source);
    if(closed){opened.close();return;}
    media=opened;duration=media.duration;
    if(still){
      await paint(0);
      if(painted){status.textContent='Изображение · кадр 16:9';q('[data-close]').focus()}
      return;
    }
    const r=normaliseLoop(loop,duration)||{start:0,end:duration};
    start.max=end.max=cursor.max=duration.toFixed(3);start.value=r.start.toFixed(3);end.value=r.end.toFixed(3);
    q('fieldset').disabled=false;showRange();await paint(r.start);
    if(painted)cursor.focus();
  }catch(e){if(!closed)status.textContent=e.message;}
}

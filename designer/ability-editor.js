import {abilityByKey} from './abilities-pack.js';
import {decodeAbilityGif,drawGifFrame,motionLimit,motionPlan,validateGifEdit} from './ability-media.js';

const $=id=>document.getElementById(id);
const seconds=ms=>(ms/1000).toLocaleString('ru',{maximumFractionDigits:2})+' с';

export function bindAnimationEditor({save,toggle}){
  const host=$('abilityAnimationControls'),animate=$('abilityAnimate'),count=$('abilityAnimationCount');
  const panel=document.createElement('section');
  panel.className='gif-studio';
  panel.innerHTML=`
    <div class="gif-images">
      <figure><canvas id="gifPoster" width="64" height="64"></canvas><figcaption>Иконка</figcaption></figure>
      <figure><canvas id="gifHud" width="64" height="64"></canvas><figcaption>HUD · 64 px</figcaption></figure>
    </div>
    <div class="gif-tools">
      <div class="gif-line"><label for="gifFrame">Опорный кадр</label><output id="gifPosition" for="gifFrame"></output></div>
      <div class="gif-line">
        <button type="button" id="gifPrev" aria-label="Предыдущий кадр">‹</button>
        <input type="range" min="0" max="0" step="1" value="0" id="gifFrame">
        <button type="button" id="gifNext" aria-label="Следующий кадр">›</button>
      </div>
      <div class="gif-line gif-speed">
        <button type="button" id="gifPlay"></button><label for="gifSpeed">Скорость</label><select id="gifSpeed"></select>
        <button type="button" id="gifReset">Сбросить</button>
      </div>
      <small id="gifDuration"></small>
    </div>`;
  host.prepend(panel);
  const slots=document.createElement('details');
  slots.className='gif-slots';
  slots.innerHTML='<summary id="gifSlotsCount"></summary><div id="gifSlotsList"></div>';
  host.after(slots);
  const poster=$('gifPoster').getContext('2d'),hud=$('gifHud').getContext('2d');
  const frame=$('gifFrame'),speed=$('gifSpeed'),play=$('gifPlay'),prev=$('gifPrev'),next=$('gifNext');
  for(const v of [.25,.5,.75,1,1.25,1.5,1.75,2,2.5,3])speed.add(new Option(v.toLocaleString('ru')+'×',v));
  let state,info,request,plan,paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let visible=false,timer,step=0,started=0,problem='';
  function stop(){
    clearTimeout(timer);
    timer=null;
  }
  function tick(){
    stop();
    if(!plan||paused||!visible||document.hidden)return;
    const elapsed=performance.now()-started;
    step=Math.floor(elapsed/plan.interval)%plan.indices.length;
    drawGifFrame(hud,info,plan.indices[step]);
    timer=setTimeout(tick,Math.max(12,plan.interval-elapsed%plan.interval));
  }
  function resume(){
    started=performance.now()-step*(plan?.interval||0);
    tick();
  }
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;resume()}).observe(panel);
  document.addEventListener('visibilitychange',resume);
  function invalidate(){
    request?.abort();
    request=info=plan=null;
    problem='';
    stop();
    poster.clearRect(0,0,64,64);hud.clearRect(0,0,64,64);
  }
  window.addEventListener('pagehide',()=>{stop();request?.abort()});
  const read=()=>({frame:Number(frame.value),speed:Number(speed.value)});
  function paint(){
    const {row,animations,busy}=state;
    const edit=read(),active=!!animations[row.key],full=Object.keys(animations).length>=motionLimit;
    const disabled=busy||!info;
    prev.disabled=disabled||!edit.frame;
    next.disabled=disabled||edit.frame>=info.frames-1;
    frame.disabled=disabled||info.frames<2;
    speed.disabled=disabled||info.frames<2||!!row.cosmetic;
    $('gifReset').disabled=disabled||(!edit.frame&&edit.speed===1);
    $('gifPosition').textContent=info?(edit.frame+1)+' / '+info.frames:'';
    frame.setAttribute('aria-valuetext',$('gifPosition').textContent);
    plan=null;step=0;stop();
    let message=problem||'Читаем кадры GIF…';
    if(info){
      drawGifFrame(poster,info,edit.frame);
      drawGifFrame(hud,info,edit.frame);
      if(row.cosmetic)message='Для варианта предмета доступен только статический кадр.';
      else try{
        plan=motionPlan(info,edit);
        message='Цикл HUD · '+seconds(plan.interval*plan.indices.length)+' · 24 кадра';
      }catch(error){message=error.message}
    }
    $('gifDuration').textContent=message;
    play.disabled=busy||!plan;
    play.textContent=paused?'Смотреть':'Пауза';
    animate.checked=active;
    animate.disabled=busy||(!active&&(!plan||full));
    count.textContent=active?'Цикл начнётся с выбранного кадра.':
      full&&plan?'Все места заняты. Выберите анимацию для замены ниже.':
      plan?'Сейчас в игре будет статическая иконка. Справа показан вариант с анимацией.':'';
    resume();
  }
  function list(){
    const {row,gif,animations,busy}=state,keys=Object.keys(animations);
    const swap=gif&&plan&&!animations[row.key]&&keys.length>=motionLimit;
    slots.hidden=!keys.length&&!gif;
    $('gifSlotsCount').textContent='Анимации HUD · '+keys.length+' из '+motionLimit;
    if(swap)slots.open=true;
    const holder=$('gifSlotsList');
    holder.replaceChildren();
    if(!keys.length){holder.textContent='Выберите GIF и включите анимацию в игровом HUD.';return}
    for(const key of keys){
      const skill=abilityByKey.get(key);
      const line=document.createElement('div'),select=document.createElement('button'),action=document.createElement('button');
      select.type=action.type='button';
      select.disabled=action.disabled=busy;
      select.textContent=skill.hero+' · '+skill.title;
      select.setAttribute('aria-current',key===row.key?'true':'false');
      select.onclick=()=>document.dispatchEvent(new CustomEvent('studio-select-ability',{detail:{key,heroKey:skill.heroKey}}));
      action.textContent=swap?'Заменить':'Выключить';
      action.setAttribute('aria-label',swap?'Вместо '+skill.title+' включить '+row.title:'Выключить анимацию '+skill.title);
      action.onclick=()=>swap?toggle(row.key,true,key,info):toggle(key,false);
      line.append(select,action);holder.append(line);
    }
  }
  function commit(){
    if(!info||state.busy)return;
    const edit=read();
    if(edit.frame===state.edit.frame&&edit.speed===state.edit.speed)return;
    state.busy=true;
    paint();list();
    save(state.row.key,edit,info);
  }
  frame.oninput=paint;
  frame.onchange=commit;
  speed.onchange=()=>{paint();commit()};
  prev.onclick=()=>{frame.stepDown();paint();commit()};
  next.onclick=()=>{frame.stepUp();paint();commit()};
  $('gifReset').onclick=()=>{frame.value='0';speed.value='1';paint();commit()};
  play.onclick=()=>{paused=!paused;play.textContent=paused?'Смотреть':'Пауза';resume()};
  animate.onchange=()=>toggle(state.row.key,animate.checked,null,info);
  function refresh(){
    if(state.gif){
      frame.max=String(info?info.frames-1:0);
      frame.value=String(state.edit.frame);
      const v=state.edit.speed;
      if(![...speed.options].some(o=>o.value===String(v)))speed.add(new Option(v.toLocaleString('ru')+'×',v));
      speed.value=String(v);
      paint();
    }
    list();
  }
  function show({row,gif,edit,animations,busy}){
    if(row.key!==state?.row.key||!gif)invalidate();
    host.hidden=!gif;
    state={row,gif,edit:validateGifEdit(edit),animations,busy};
    refresh();
    if(!gif||request)return;
    request=new AbortController();
    const {signal}=request;
    decodeAbilityGif(gif,{bank:true,signal}).then(decoded=>{
      if(signal.aborted)return;
      validateGifEdit(state.edit,decoded.frames);
      info=decoded;
      refresh();
    }).catch(error=>{
      if(!signal.aborted){problem=error.message;refresh()}
    });
  }
  return {show,invalidate};
}

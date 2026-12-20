// This board is rendered by the same native painter as the optional preview window.
export function widgetsMarkup(ico,range,toggle){
  return `<section id="widgetPanel" hidden>
    <div class="panelHead"><h2>Состав</h2><button class="link" id="widgetReset">Сбросить</button></div>
    <div class="widgetList">
      ${toggle('widgetClock','Часы')}
      ${toggle('widgetDate','Дата')}
      ${toggle('widgetTimer','Время в лобби')}
      ${toggle('widgetTrack','Сейчас играет','Трек и обложка из Windows')}
    </div>
    <button id="widgetKit" class="outline wide">${ico('plus',17)}Часы и музыка</button>
    <div id="widgetLook" hidden>
      <div class="widgetStyle"><h2>Вид</h2><label>Акцент<input type="color" aria-label="Цвет акцента виджета" id="widgetTint"></label></div>
      <div class="widgetDims">
        ${range('widgetScale','Размер',75,140)}
        ${range('widgetOpacity','Плотность фона',30,100)}
      </div>
      <p class="hint">Перетащи карточку на фоне. Стрелки помогут поставить её точнее.</p>
    </div>
    <div class="widgetChannel">
      ${toggle('widgetLive','При примерке в CS2','Отдельное окно Windows · Тест')}
      <div id="widgetModes" class="segments" hidden>
        <button id="widgetStock" aria-pressed="true">Фон CS2</button>
        <button id="widgetCustom" aria-pressed="false">Фон Studio</button>
      </div>
      <p class="hint" id="widgetPolicy">Включи виджет, чтобы увидеть его в Studio.</p>
    </div>
  </section>`;
}

const defaults={clock:false,date:false,timer:false,track:false,live:false,x:0,y:8,scale:105,opacity:82,tint:'#69e4c2'};
const key='cs2.widgets.r2';
const flags=['clock','date','timer','track'];
const limits={scale:[75,140],opacity:[30,100],x:[0,100],y:[0,100]};
const cap=s=>s[0].toUpperCase()+s.slice(1);
const valid=v=>/^#[a-f0-9]{6}$/i.test(v);
function read(){
  const o={...defaults};
  try{
    const saved=JSON.parse(localStorage.getItem(key));
    if(!saved)return o;
    for(const k of flags)if(typeof saved[k]==='boolean')o[k]=saved[k];
    for(const [k,[min,max]] of Object.entries(limits)){
      if(Number.isInteger(saved[k])&&saved[k]>=min&&saved[k]<=max)o[k]=saved[k];
    }
    if(valid(saved.tint))o.tint=saved.tint;
  }catch{}
  return o;
}

export function bindWidgets({q,rpc,notify,paint,visible,changed}){
  let o=read(),stock=true,editing=false,drag=null,wait=0,rendering=false,dirty=false,failed=false;
  const art=q('#widgetArt'),box=q('#visual');
  const field=k=>q('#widget'+cap(k));
  const any=()=>flags.some(k=>o[k]);
  // The live switch is deliberately per launch of Studio.
  const save=()=>localStorage.setItem(key,JSON.stringify({...o,live:false}));
  function position(){
    const top=o.clock||o.timer||o.date;
    const h=(top?100:0)+(o.track?104:0)+(top&&o.track?10:0);
    const w=386*o.scale/1920,height=h*o.scale/1080;
    art.style.width=w+'%';
    art.style.left=(16+(79-w)*o.x/100)+'%';
    art.style.top=(8.5+(85.5-height)*o.y/100)+'%';
    return {w,height};
  }
  function tick(delay=0){
    clearTimeout(wait);
    if(any()&&visible())wait=setTimeout(render,delay);
  }
  async function render(){
    if(!any()||!visible())return;
    if(rendering){dirty=true;return}
    rendering=true;
    const input={...o};
    try{
      const data=await rpc('widgetPreview',input);
      if(!visible()||!any())return;
      if(flags.some(k=>o[k]!==input[k])||o.tint!==input.tint||o.opacity!==input.opacity){dirty=true;return}
      if(data?.png){
        art.src='data:image/png;base64,'+data.png;
        art.hidden=false;failed=false;
      }
    }catch(e){
      art.hidden=true;
      if(!failed)notify(e.message,true);
      failed=true;
    }finally{
      rendering=false;
      tick(dirty?0:failed?5000:o.timer||o.track?1000:Math.min(60000,60100-Date.now()%60000));
      dirty=false;
    }
  }
  function refresh(removeCover=false){
    const active=any();
    if(!active)o.live=false;
    if(removeCover||!active){art.hidden=true;art.removeAttribute('src')}
    for(const k of [...flags,'live'])field(k).checked=o[k];
    for(const k of ['scale','opacity']){
      field(k).value=o[k];paint(field(k));
      field(k+'Value').textContent=o[k]+'%';
    }
    field('tint').value=o.tint;
    field('kit').hidden=active;
    field('look').hidden=!active;
    field('live').disabled=!active;
    field('modes').hidden=!o.live;
    field('stock').setAttribute('aria-pressed',String(stock));
    field('custom').setAttribute('aria-pressed',String(!stock));
    field('policy').textContent=!active?'Включи виджет, чтобы увидеть его в Studio.':o.live?
      stock?'В CS2 останется обычный фон игры. Studio добавит временный CFG для связи с меню.':
      'Показать поверх твоей сцены Studio. Нужна временная замена Ancient и CFG для связи с меню.':
      'Сейчас виджеты видны только в Studio. Они сохраняются отдельно от фона.';
    position();save();tick();queueMicrotask(changed);
  }
  field('stock').onclick=()=>{stock=true;refresh()};
  field('custom').onclick=()=>{stock=false;refresh()};
  for(const k of [...flags,'live'])field(k).onchange=e=>{o[k]=e.target.checked;refresh(k==='track'&&!o.track)};
  for(const k of ['scale','opacity'])field(k).oninput=e=>{
    o[k]=+e.target.value;paint(e.target);field(k+'Value').textContent=o[k]+'%';
    position();save();if(k==='opacity')tick(35);
  };
  field('tint').oninput=e=>{if(valid(e.target.value)){o.tint=e.target.value;save();tick(35)}};
  field('kit').onclick=()=>{o.clock=o.date=o.track=true;refresh()};
  field('reset').onclick=()=>{o={...defaults};stock=true;refresh()};
  const clamp=n=>Math.min(100,Math.max(0,Math.round(n)));
  art.onpointerdown=e=>{
    if(!editing||e.button!==0||!e.isPrimary)return;
    const {w,height}=position(),bounds=box.getBoundingClientRect();
    art.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,ox:o.x,oy:o.y,dx:bounds.width*(79-w)/10000,dy:bounds.height*(85.5-height)/10000};
    art.classList.add('moving');
  };
  art.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    o.x=clamp(drag.ox+(e.clientX-drag.x)/drag.dx);o.y=clamp(drag.oy+(e.clientY-drag.y)/drag.dy);
    position();
  };
  art.onlostpointercapture=()=>{drag=null;art.classList.remove('moving');save()};
  art.onkeydown=e=>{
    const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!d||!editing)return;
    e.preventDefault();
    const step=e.shiftKey?5:1;o.x=clamp(o.x+d[0]*step);o.y=clamp(o.y+d[1]*step);
    position();save();
  };
  function show(on=editing){
    editing=on;
    q('.inspector').classList.toggle('editingWidgets',on);
    field('panel').hidden=!on;
    art.classList.toggle('editable',on);
    art.tabIndex=on?0:-1;
    if(!visible()){art.hidden=true;art.removeAttribute('src')}
    tick();
  }
  refresh();
  return {show,only:()=>stock&&o.live,get:(isPage=false)=>({...o,live:o.live&&(isPage||!stock)})};
}

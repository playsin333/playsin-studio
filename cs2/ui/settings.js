import {mixer} from './mixer.js';
import {audioValues,audioSlider,audioGain} from './audio-model.js';
import {gameMarkup,attachPlate,paintPlate} from './gameplay.js';
import {drawReticle} from './reticle.js';
import {range,toggle} from './view.js';
import {extras,aimExtras,hudExtras,cameraValues,videoValues,scopePanel,hudPanelExtra,aimShapes} from './extra.js';


const channels=['cl_crosshaircolor_r','cl_crosshaircolor_g','cl_crosshaircolor_b'];
const outlineChannels=['cl_crosshairoutline_r','cl_crosshairoutline_g','cl_crosshairoutline_b'];
const hudColors=[
  ['Цвет команды','#ffda7d'],['Белый','#ebedf0'],['Белоснежный','#ffffff'],['Голубой','#7cc7fc'],
  ['Синий','#5478f5'],['Фиолетовый','#bf80ed'],['Красный','#f65c67'],['Оранжевый','#ff9850'],
  ['Жёлтый','#ffda5a'],['Зелёный','#91da62'],['Аквамарин','#41ebd2'],['Розовый','#f88cc0'],['Цвет союзника','#d889cd']
];
const aimColors=['#00ff20','#5de4cd','#00ceff','#fef66b','#ff6727','#ff729a','#c986ff','#ffffff'];
const groups={
  aim:{cl_crosshair_length:3,cl_crosshair_gap:1,cl_crosshair_thickness:1,cl_crosshaircolor_r:0,cl_crosshaircolor_g:255,cl_crosshaircolor_b:32,cl_crosshaircolor_a:255,cl_crosshair_drawoutline:2,cl_crosshairdot:0,cl_crosshair_t:0},
  hud:{cl_hud_color:0,hud_scaling:1,cl_hud_radar_scale:1,cl_radar_scale:.7,cl_hud_radar_background_alpha:.65,cl_radar_rotate:1,cl_radar_always_centered:1,cl_radar_square_always:0,cl_prefer_lefthanded:0,cl_showloadout:1,cl_hud_telemetry_frametime_show:1,cl_hud_telemetry_ping_show:1},
  sound:audioValues
};
const telemetry=['Никогда','При проблемах','Всегда'];
const option=(id,title,items)=>`<label class="option">${title}<select id="${id}">${items.map((x,i)=>`<option value="${i}">${x}</option>`).join('')}</select></label>`;
const palette=(items)=>`<div class="swatches">${items.map(([name,color],i)=>`<button class="swatch" title="${name}" aria-label="${name}" data-index="${i}" style="--chip:${color}"></button>`).join('')}</div>`;
Object.assign(groups.aim,aimExtras);Object.assign(groups.hud,hudExtras);
Object.assign(groups,{pros:{},video:videoValues,camera:cameraValues});
const aimPanel=`<h2>Форма прицела</h2>
  ${aimShapes}
  ${range('cl_crosshair_length','Длина',0,20)}
  ${range('cl_crosshair_thickness','Толщина',0,10)}
  ${range('cl_crosshair_gap','Зазор',0,20)}
  ${range('cl_crosshair_dynamic_spread_limit','Предел разброса',0,255)}
  ${range('cl_crosshair_dynamic_splitdist','Расстояние разделения',0,127)}
  ${range('cl_crosshair_dynamic_maxdist_splitratio','Доля внешней части',0,1,.01)}
  ${range('cl_crosshair_dynamic_splitalpha_innermod','Внутренняя часть',0,1,.01)}
  ${range('cl_crosshair_dynamic_splitalpha_outermod','Внешняя часть',.3,1,.01)}
  <label class="option">Цвет<input id="aimColor" type="color"></label>
  ${palette(aimColors.map(c=>[c,c]))}
  ${range('cl_crosshaircolor_a','Непрозрачность',0,255)}
  ${option('cl_crosshair_drawoutline','Обводка',['Нет','Полная','Сверху и слева'])}
  <label class="option">Цвет обводки<input id="outlineColor" type="color"></label>
  ${range('cl_crosshairoutline_a','Непрозрачность обводки',0,255)}
  ${toggle('cl_crosshairdot','Точка в центре')}
  ${toggle('cl_crosshair_t','Т-образный прицел')}
  ${scopePanel}
  <p class="hint">Прицел показан в покое. Режим 1:1 сохраняет размер в пикселях. «В кадре» учитывает высоту превью. Масштаб просмотра в CFG не входит.</p>`;
const hudPanel=`<h2>Интерфейс</h2>
  <div class="hudColors">${option('cl_hud_color','Цвет HUD',hudColors.map(v=>v[0]))}${palette(hudColors)}</div>
  ${range('hud_scaling','Масштаб HUD',.9,1.1,.01)}
  ${toggle('cl_teamcounter_playercount_instead_of_avatars','Число игроков вместо аватаров')}
  ${toggle('cl_showloadout','Всегда показывать снаряжение')}
  ${toggle('cl_prefer_lefthanded','Оружие слева')}
  <div class="hudSection"><h2>Радар</h2>
  ${range('cl_hud_radar_scale','Размер радара',.8,1.3,.01)}
  ${range('cl_radar_scale','Основной масштаб карты',.25,1,.01)}
  ${range('cl_radar_scale_alternate','Второй масштаб карты',.25,1,.01)}
  ${toggle('cl_radar_rotate','Вращать карту')}
  ${toggle('cl_radar_always_centered','Игрок в центре')}
  ${toggle('cl_radar_square_always','Всегда квадратный')}
  ${toggle('cl_radar_square_with_scoreboard','Квадрат при открытом табло')}
  <p class="hint" id="shapeHint"></p>
  ${range('cl_hud_radar_background_alpha','Непрозрачность фона',0,1,.01)}
  ${hudPanelExtra}
  </div>
  <div class="hudSection"><h2>Телеметрия</h2>
  ${option('cl_hud_telemetry_frametime_show','Время кадра и FPS',telemetry)}
  ${option('cl_hud_telemetry_ping_show','Пинг',telemetry)}
  ${option('cl_hud_telemetry_net_misdelivery_show','Потери пакетов',telemetry)}
  ${option('cl_hud_telemetry_net_detailed','Подробности сети',telemetry)}
  <p class="hint">Показатели в примере условные. Для режима «При проблемах» показано стабильное соединение.</p>
  </div>`;
const percent=n=>Math.round(n*100)+'%';
const getHex=(v,keys=channels)=>'#'+keys.map(k=>v[k].toString(16).padStart(2,'0')).join('');

export function settings({q,all,rpc,notify,paint,navigate}){
  let loaded={}, changes={}, section='', rollback=false, bg='map', zoom=1, originalMap='';
  try{changes=JSON.parse(localStorage.getItem('cs2.parameters.v2')||'{}')||{}}catch{}
  const original=()=>({...groups.camera,...groups.aim,...groups.hud,...groups[section],...loaded});
  const current=()=>({...original(),...changes});
  const here=()=>Object.keys(groups[section]||{});
  // A picked preset can be copied to another profile. Include its complete
  // sight even when part of it already matches this PC's saved CS2 values.
  let aimKeys=[];
  function applyAim(preset){
    aimKeys=Object.keys(preset);
    for(const [key,value] of Object.entries(preset))update(key,value);
  }
  function keys(){
    if(section==='pros')return Object.keys(extra.values());
    const base=original();
    return here().filter(k=>(section==='aim'&&aimKeys.includes(k))||(Object.hasOwn(changes,k)&&changes[k]!==base[k]));
  }
  const extra=extras({q,all,rpc,notify,navigate,update,current,applyAim,hudColors,loaded:()=>loaded,draw,rerender:()=>render(section)});
  const mix=mixer({q,all,update,current,draw,notify});
  let history=[];
  try{
    const saved=JSON.parse(localStorage.getItem('cs2.cfgHistory')||'[]');
    history=saved.filter(row=>/^exec playsin_[0-9a-f]{10}$/.test(row.cmd)&&(!row.undo||row.undo===row.cmd+'_undo')).slice(0,5);
  }catch{}
  function showHistory(){
    q('#cfgHistory').hidden=!history.length;
    const list=q('#recentFiles');list.replaceChildren();
    for(const entry of history){
      const row=document.createElement('div'),heading=document.createElement('small');
      heading.textContent=entry.title+' · Откат '+entry.known+' из '+entry.count;
      row.append(heading);
      for(const cmd of [entry.cmd,entry.undo].filter(Boolean)){
        const b=document.createElement('button');b.textContent=cmd;b.className='outline';
        b.onclick=async()=>{try{await rpc('execCopy',{cmd});notify('Команда скопирована')}catch(e){notify(e.message,true)}};
        row.append(b);
      }
      list.append(row);
    }
  }
  showHistory();
  function register(result,title){
    history=[{...result,title},...history.filter(row=>row.cmd!==result.cmd)].slice(0,5);
    localStorage.setItem('cs2.cfgHistory',JSON.stringify(history));showHistory();
  }
  function payload(){
    if(section==='pros'&&!rollback)return extra.values();
    const source=rollback?loaded:current();
    return Object.fromEntries(keys().filter(key=>Object.hasOwn(source,key)).map(key=>[key,source[key]]))
  }
  async function read(reset=false){
    const target=section;
    try{
      const [data]=await Promise.all([rpc('settings'),extra.readVideo(reset&&target==='video')]);
      loaded=data.values;originalMap=data.background;
      q('#activeMap').textContent=originalMap==='de_ancient'?'Ancient · день':originalMap||'Не определена';
      if(reset){
        if(target==='sound'&&section===target)mix.reset();
        if(target==='aim')aimKeys=[];
        for(const key of Object.keys(groups[target]||{}))delete changes[key];
        save();render(section);
        notify('Параметры раздела прочитаны из последнего профиля CS2.');
      }else if(section)render(section);
    }catch(error){notify(error.message,true)}
  }
  function save(){localStorage.setItem('cs2.parameters.v2',JSON.stringify(changes))}
  function update(key,value){
    if(value===original()[key])delete changes[key];else changes[key]=value;
    q('#installedCfg').hidden=true;rollback=false;save();
  }
  function color(rgb,keys=channels){keys.forEach((key,i)=>update(key,parseInt(rgb.slice(1+i*2,3+i*2),16)))}
  const resizePlate=new ResizeObserver(()=>paintSight(current()));
  function paintSight(v){
    const node=q('#reticle');
    if(node)drawReticle(node,v,section==='aim'?zoom:0);
    const hud=q('.matchHUD');
    if(hud&&hud.parentNode.clientWidth)hud.style.transform='scale('+hud.parentNode.getBoundingClientRect().width/1920+')';
  }
  function render(key){
    resizePlate.disconnect();mix.stop();
    if(section!==key)zoom=1;
    section=key;rollback=false;
    q('#readCfg').hidden=key==='pros';
    q('#configPage').classList.toggle('isSound',key==='sound');
    q('#configPage').classList.toggle('isHud',key==='hud');
    q('#configPage').classList.toggle('isPros',key==='pros');
    q('#configPage').classList.toggle('isVideo',key==='video');
    q('#fields').oninput=q('#fields').onclick=q('#sim').onclick=q('#sim').oninput=null;
    q('#installedCfg').hidden=true;
    q('#fields').innerHTML=key==='aim'?aimPanel:key==='hud'?hudPanel:'';
    if(key==='sound'){
      mix.show();
    }else if(['camera','hud','aim'].includes(key)){
      q('#sim').innerHTML=gameMarkup(key,bg);
      attachPlate({q,draw,changeBackground:x=>bg=x,notify});
      resizePlate.observe(q('.livePlate'));
      if(key==='aim'){
        q('#aimZoom').value=String(zoom);
        q('#aimZoom').onchange=e=>{zoom=Number(e.target.value);paintSight(current())};
      }
    }
    extra.show(key);
    const fields=q('#fields');
    fields.oninput=e=>{
      const el=e.target;
      if(el.id==='aimColor')color(el.value);
      else if(el.id==='outlineColor')color(el.value,outlineChannels);
      else if(here().includes(el.id)){
        if(el.type==='number'&&(el.value===''||!Number.isFinite(el.valueAsNumber)||el.validity.rangeUnderflow||el.validity.rangeOverflow||
          (el.id.startsWith('fps_max')&&+el.value!==0&&(+el.value<64||!Number.isInteger(+el.value))))){
          el.classList.add('invalid');return
        }
        el.classList.remove('invalid');
        if(section==='sound')mix.stop();
        update(el.id,el.type==='checkbox'?Number(el.checked):section==='sound'&&el.type==='range'?audioGain(el.id,el.value):Number(el.value));
        if(el.id==='cl_crosshairstyle'&&el.value!=='2'&&current().cl_crosshair_gap<0)update('cl_crosshair_gap',0);
      }
      else return;
      draw();
    };
    for(const input of all('#fields input[type=number]'))input.onblur=()=>{
      if(input.id==='dpi')return;
      if(input.classList.contains('invalid')){input.classList.remove('invalid');notify('Значение вне диапазона. Сохранено предыдущее.',true)}
      draw()
    };
    fields.onclick=e=>{
      const chip=e.target.closest('.swatch');if(!chip)return;
      if(section==='aim')color(aimColors[+chip.dataset.index]);else update('cl_hud_color',+chip.dataset.index);
      draw();
    };
    q('#sim').onclick=e=>{
      const button=e.target.closest('button');
      if(!button?.dataset.bg)return;
      bg=button.dataset.bg;
      draw();
    };
    draw();
  }
  function aimFields(v){
    // Match the style-specific controls in the client's settings_crosshair layout.
    const style=v.cl_crosshairstyle,classic=style===2,bars=[0,2,4,5,7].includes(style);
    const show=(id,on)=>q('#'+id).closest('label').hidden=!on;
    show('cl_crosshair_length',bars);show('cl_crosshair_t',bars);
    show('cl_crosshairdot',style!==6);show('cl_crosshair_gap',style!==6&&style!==1);
    q('#cl_crosshair_gap').min=classic?-10:0;
    show('cl_crosshair_dynamic_spread_limit',[0,1,7].includes(style));
    show('cl_crosshair_dynamic_maxdist_splitratio',classic||style===9);
    for(const key of ['splitdist','splitalpha_innermod','splitalpha_outermod'])show('cl_crosshair_dynamic_'+key,classic);
    show('outlineColor',v.cl_crosshair_drawoutline);show('cl_crosshairoutline_a',v.cl_crosshair_drawoutline);
    q('#outlineColor').value=getHex(v,outlineChannels);
  }
  function draw(){
    const v=current();
    if(section==='aim')aimFields(v);
    for(const key of here()){
      const el=q('#'+key);if(!el)continue;
      if(el.type==='checkbox')el.checked=!!v[key];
      else if(el.type==='range'){
        if(v[key]>+el.max)el.max=v[key];
        el.value=section==='sound'?audioSlider(key,v[key]):v[key];paint(el);
        if(section==='sound')el.title='CFG · '+v[key];
        q('#'+key+'Value').textContent=section==='sound'?el.value+'%':section==='hud'?percent(v[key]):(key==='cl_crosshaircolor_a'||key==='cl_crosshairoutline_a')?percent(v[key]/255):v[key];
      }else if(rootActive(el)===false)el.value=v[key];
    }
    if(section==='hud'){
      const color=hudColors[v.cl_hud_color]?.[1]||hudColors[0][1];
      q('.simBody').style.setProperty('--hud',color);q('#tintColor').setAttribute('flood-color',color);
    }
    if(['camera','hud','aim'].includes(section)){
      paintPlate(q,v,section);
      paintSight(v);
    }
    if(section==='aim'){
      const hex=getHex(v);
      q('#aimColor').value=hex;
      all('.swatch').forEach((el,i)=>el.classList.toggle('active',aimColors[i]===hex));
      all('button[data-bg]').forEach(b=>b.classList.toggle('active',b.dataset.bg===bg));
      q('.simBody').dataset.bg=bg;
      q('#aimZoom').title='Масштаб прицела · исходная высота '+v.cl_crosshair_screen_height+' пикс.';
    }else if(section==='hud'){
      const hue=v.cl_hud_color;
      all('.swatch').forEach((el,i)=>el.classList.toggle('active',i===hue));
      const square=q('#cl_radar_square_with_scoreboard');
      square.disabled=!!v.cl_radar_square_always;
      square.closest('label').classList.toggle('depends',square.disabled);
      q('#shapeHint').textContent=square.disabled?'Карта останется квадратной и в раунде, и на табло.':
        v.cl_radar_square_with_scoreboard?'В раунде радар круглый. При открытии табло он станет квадратным.':'Радар остаётся круглым даже с открытым табло.';
    }else if(section==='sound'){
      mix.refresh(v,keys());
    }
    for(const chip of all('.swatch')){
      chip.setAttribute('aria-pressed',String(chip.classList.contains('active')));
      const rgb=chip.style.getPropertyValue('--chip').replace('#','');
      const [r,g,b]=[0,2,4].map(i=>parseInt(rgb.slice(i,i+2),16));
      chip.style.setProperty('--ink',.299*r+.587*g+.114*b<140?'white':'#142025');
    }
    extra.refresh(section);
    const lines=Object.entries(payload()).map(([key,v])=>key+' "'+v+'"');
    q('#code').textContent=lines.join('\n')||(rollback?'У изменённых параметров нет сохранённых значений в профиле.':section==='pros'?'Выбери, что включить в CFG.':'Измени настройки, чтобы увидеть команды.');
    q('#saveCfg').disabled=q('#copyCfg').disabled=q('#quickCfg').disabled=!lines.length;
    q('#rollback').disabled=!keys().length;
    q('#rollback').textContent=rollback?'Показать изменения':'Команды для отката';
  }
  async function exportCfg(mode){
    try{
      const result=await rpc(mode,payload());if(!result)return;
      if(mode==='quick'){
        const note=q('#installedCfg');note.hidden=false;note.replaceChildren();
        const line=document.createElement('span');line.textContent='Вставь в консоль CS2 · '+result.cmd+'   ';
        const back=document.createElement('small');back.textContent=result.undo?'Откат '+result.known+' из '+result.count+' параметров · '+result.undo:'Старые значения не найдены в профиле.';
        note.append(line,back);
        const title=section==='pros'?q('.proCard h2').textContent:q('#pageTitle').textContent;
        register(result,title);
        notify('CFG создан. Команды для запуска и отката — в «Настройки → CS2 → История CFG».');
      }else notify(mode==='cfg'?'CFG сохранён':'Команды в буфере обмена');
    }catch(e){notify(e.message,true)}
  }
  q('#readCfg').onclick=()=>read(true);
  q('#copyCfg').onclick=()=>exportCfg('copy');
  q('#saveCfg').onclick=()=>exportCfg('cfg');
  q('#quickCfg').onclick=()=>exportCfg('quick');
  q('#rollback').onclick=()=>{rollback=!rollback;draw()};
  return {render,read,register,selectPlayer:extra.selectPlayer,stop:mix.stop,map:()=>originalMap}
}
function rootActive(el){return el.type==='number'&&el.getRootNode().activeElement===el}

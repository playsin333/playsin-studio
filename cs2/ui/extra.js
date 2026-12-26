import {ico,range,toggle} from './view.js';
import {players} from './profiles.js';
import {fromPlayer,pair,savedPlayer} from './player-data.js';
import {paintLeaders,playerCard,showCurrentAim} from './catalog.js';

export const aimExtras={cl_crosshairstyle:4,cl_crosshair_recoil:0,cl_crosshairoutline_r:0,cl_crosshairoutline_g:0,cl_crosshairoutline_b:0,cl_crosshairoutline_a:255,
  cl_crosshair_dynamic_spread_limit:255,cl_crosshair_dynamic_splitdist:7,cl_crosshair_dynamic_maxdist_splitratio:.35,
  cl_crosshair_dynamic_splitalpha_innermod:1,cl_crosshair_dynamic_splitalpha_outermod:.5,
  cl_crosshair_screen_height:1080,cl_crosshair_sniper_width:1,cl_ironsight_dot_scale:1,cl_ironsight_usecrosshaircolor:0,
  cl_grenadecrosshair_flash:0,cl_grenadecrosshair_explosive:0,cl_grenadecrosshair_smoke:0,cl_grenadecrosshair_fire:0,
  cl_grenadecrosshair_decoy:0,cl_grenadecrosshair_keepusercrosshair:1};
export const hudExtras={cl_teamcounter_playercount_instead_of_avatars:0,cl_hud_telemetry_net_misdelivery_show:1,cl_hud_telemetry_net_detailed:0,cl_radar_square_with_scoreboard:1,cl_hud_radar_blur_background:1,cl_hud_radar_map_additive:1,cl_radar_scale_alternate:1,cl_radar_scale_dynamic:0};
export const cameraValues={sensitivity:1,zoom_sensitivity_ratio:1,viewmodel_fov:68,viewmodel_offset_x:2.5,viewmodel_offset_y:0,viewmodel_offset_z:-1.5,cl_prefer_lefthanded:0};
export const videoValues={fps_max:400,fps_max_ui:120,r_player_visibility_mode:1,r_fullscreen_gamma:2.2,cl_allow_animated_avatars:1,r_drawtracers_firstperson:1};
const options=(id,title,items)=>`<label class="option">${title}<select id="${id}">${items.map(([v,x])=>`<option value="${v}">${x}</option>`).join('')}</select></label>`;
const num=(id,label,min,max,step=.01)=>`<label class="option">${label}<input type="number" id="${id}" min="${min}" max="${max}" step="${step}"></label>`;
export const aimShapes=options('cl_crosshairstyle','Стиль',[[4,'Крест'],[3,'Круг'],[8,'Квадрат'],[6,'Точка'],[9,'Уголки'],[0,'Дин. крест'],[1,'Дин. круг'],[2,'Дин. классика'],[5,'Крест с отдачей'],[7,'Дин. уголки']]);
export const scopePanel=`<details><summary>Оптика и гранаты</summary>
  ${toggle('cl_crosshair_recoil','Следовать за отдачей')}
  ${range('cl_crosshair_sniper_width','Линии снайперской оптики',1,6)}
  ${range('cl_ironsight_dot_scale','Масштаб точки в оптике',.1,2,.01)}
  ${toggle('cl_ironsight_usecrosshaircolor','Цвет прицела в оптике')}
  <h3>Линии для броска</h3>
  ${toggle('cl_grenadecrosshair_smoke','Дымовая')}
  ${toggle('cl_grenadecrosshair_flash','Световая')}
  ${toggle('cl_grenadecrosshair_explosive','Осколочная')}
  ${toggle('cl_grenadecrosshair_fire','Зажигательная')}
  ${toggle('cl_grenadecrosshair_decoy','Ложная')}
  ${toggle('cl_grenadecrosshair_keepusercrosshair','Сохранить основной прицел')}
</details>`;
export const hudPanelExtra=`<details class="radarMore"><summary>Фон и автоматический масштаб</summary>
  ${toggle('cl_hud_radar_blur_background','Размытие под картой')}
  ${toggle('cl_hud_radar_map_additive','Прозрачное наложение')}
  ${toggle('cl_radar_scale_dynamic','Динамический масштаб')}
</details>`;
const cameraPanel=`<h2>Положение оружия</h2>
  ${range('viewmodel_fov','Поле зрения оружия',54,68,1)}
  ${range('viewmodel_offset_x','Вправо / влево',-2.5,2.5,.1)}
  ${range('viewmodel_offset_y','Камера / вдаль',-2,2,.1)}
  ${range('viewmodel_offset_z','Ниже / выше',-2,2,.1)}
  ${toggle('cl_prefer_lefthanded','Оружие слева')}
  <div class="segments" id="hands"><button data-hand="0">Классика</button><button data-hand="1">По центру</button><button data-hand="2">Ниже</button></div>
  <h2>Мышь</h2>
  ${num('dpi','Твой DPI',100,64000,50)}
  ${num('sensitivity','Чувствительность',.1,8,.000001)}
  ${num('zoom_sensitivity_ratio','В оптике',.1,3,.001)}
  <p class="hint">DPI нужен только для расчёта. Studio не меняет настройки самой мыши.</p>`;
const videoPanel=`<h2>Команды для CFG</h2>
  ${num('fps_max','Лимит FPS в игре',0,1000,1)}
  ${num('fps_max_ui','Лимит FPS в меню',0,1000,1)}
  <p class="hint">0 снимает лимит. Диапазон игры от 64 до 1000.</p>
  ${range('r_fullscreen_gamma','Гамма на полном экране',1,4,.01)}
  ${toggle('r_player_visibility_mode','Повысить контраст игроков')}
  ${toggle('cl_allow_animated_avatars','Анимация аватаров')}
  ${toggle('r_drawtracers_firstperson','Показывать свои трассеры')}
  <p class="hint">Лимиты и гамма применяются через CFG. Качество графики сохраняется отдельно.</p>`;
const proGroups=[['aim','Прицел'],['camera','Положение оружия'],['hud','HUD и радар'],['mouse','Чувствительность'],['fps','Лимит FPS и контраст']];
const videoFields=[
 ['mat_vsync','Вертикальная синхронизация',['Выкл.','Вкл.']],
 ['msaa_samples','Сглаживание',{0:'Нет',2:'MSAA 2×',4:'MSAA 4×',8:'MSAA 8×'}],
 ['videocfg_shadow_quality','Детализация теней',['Низкая','Средняя','Высокая','Очень высокая']],
 ['videocfg_dynamic_shadows','Динамические тени',['Только солнце','Все']],
 ['videocfg_texture_detail','Модели и текстуры',['Низкие','Средние','Высокие']],
 ['r_texturefilteringquality','Фильтрация текстур',['Билинейная','Трилинейная','Анизотропная 2×','Анизотропная 4×','Анизотропная 8×','Анизотропная 16×']],
 ['shaderquality','Шейдеры',['Низкие','Высокие']],
 ['videocfg_particle_detail','Частицы',['Низкие','Средние','Высокие','Очень высокие']],
 ['videocfg_ao_detail','Затенение поверхности',{0:'Выкл.',2:'Среднее',3:'Высокое'}],
 ['videocfg_hdr_detail','HDR',{3:'Производительность','-1':'Качество'}],
 ['videocfg_fsr_detail','Масштабирование FSR',['Выкл.','Ультракачество','Качество','Баланс','Производительность']],
 ['videocfg_parallax_detail','Параллакс',['Выкл.','Вкл.']]
];
const modes=[
 ['Больше FPS',[0,0,0,0,0,0,0,0,0,3,3,0],0,90,'Низкие детали и FSR «Баланс». Меньше нагрузка на графику, мелкие детали могут потерять резкость.'],
 ['Баланс',[0,0,0,1,1,3,0,0,0,3,2,0],null,90,'Все динамические тени и FSR «Качество». Лимит кадров в игре равен частоте экрана.'],
 ['Чёткость',[0,2,1,1,1,4,0,0,0,-1,0,0],0,120,'Без FSR, со сглаживанием 2×. На низком разрешении изображение может стать чётче ценой FPS.'],
 ['Тихое меню',null,undefined,64,'Только лимит кадров в меню и статичные аватары. Видеофайл и лимит в матче не меняются.']
];
const hasVideo=p=>p.video.some(Number.isFinite);
export function extras({q,all,rpc,notify,navigate,update,current,loaded,draw,rerender,applyAim,hudColors}){
  let picked=savedPlayer(localStorage.getItem('cs2.pro.id'),localStorage.getItem('cs2.pro'));
  localStorage.setItem('cs2.pro.id',picked.id);
  let chosen=new Set(['aim']),dpi=Number(localStorage.getItem('cs2.dpi'))||800,mode=-1,vid=null,draft={},saving=false,proVideo=false;
  const player=()=>picked;
  const allChosen=()=>proGroups.every(([k])=>chosen.has(k)||!Object.keys(fromPlayer(picked)[k]).length);
  const values=()=>Object.assign({},...[...chosen].map(k=>fromPlayer(player())[k]));
  const set=object=>{for(const [k,v] of Object.entries(object))update(k,v)};
  function resetVideoCommands(keys){
    for(const k of keys)update(k,loaded()[k]??videoValues[k]);
  }
  function selectPlayer(id,compact=false){
    const next=players.find(x=>x.id===id);
    if(!next)return;
    if(next!==picked&&mode===4){
      resetVideoCommands(['fps_max','r_player_visibility_mode']);mode=-1;draft={};
    }
    picked=next;localStorage.setItem('cs2.pro.id',next.id);
    if(compact)applyAim(fromPlayer(next).aim);
    rerender();
  }
  function proPage(compact=false){
    const p=player(),cfg=fromPlayer(p);
    paintLeaders({q,all,p,compact,select:id=>selectPlayer(id,compact)});
    if(compact)return;
    const available=k=>Object.keys(cfg[k]).length;
    const fpsLabel=p.fps==null&&p.contrast!=null?'Контраст игроков':p.fps!=null&&p.contrast==null?'Лимит FPS':'Лимит FPS и контраст';
    function note(k){
      if(!available(k))return 'Нет данных';
      if(k==='camera')return 'FOV '+p.camera[0]+'° · '+p.camera.slice(1).join(' / ');
      if(k==='hud'){
        const [hue,scale,,map]=p.hud;
        const percent=n=>Math.round(n*100)+'%';
        return [hudColors[hue]?.[0],scale!=null?'HUD '+percent(scale):'',map!=null?'Карта '+percent(map):'',
          available(k)<7?available(k)+' из 7':''].filter(Boolean).join(' · ');
      }
      if(k==='fps')return [p.fps!=null?(p.fps?p.fps+' FPS':'Без лимита'):'',p.contrast!=null?(p.contrast?'Контраст вкл.':'Контраст выкл.'):''].filter(Boolean).join(' · ');
      return '';
    }
    q('#fields').innerHTML=`<div class="panelHead"><h2>Включить в CFG</h2><button class="link" id="allPro">Выбрать всё</button></div>
      ${proGroups.map(([k,t])=>toggle('pack_'+k,k==='fps'?fpsLabel:t,note(k))).join('')}
      <p class="hint" id="packNote"></p>
      <button class="outline wide" id="openAim">${ico('aim',16)}Изменить прицел</button>
      <button class="outline wide" id="openPicture">${ico('video',16)}${hasVideo(p)?'Видеонастройки игрока':'Нет данных о видео'}</button>
      <p class="hint">DPI, разрешение и клавиши останутся твоими. Недоступные значения пропускаются.${p.reportedHud?' Масштаб HUD вне диапазона Studio.':''}</p>`;
    for(const [k] of proGroups){
      const el=q('#pack_'+k);el.disabled=!available(k);el.checked=chosen.has(k)&&!el.disabled;
      el.onchange=()=>{el.checked?chosen.add(k):chosen.delete(k);q('#installedCfg').hidden=true;draw()};
    }
    q('#allPro').onclick=()=>{chosen=new Set(allChosen()?['aim']:proGroups.map(x=>x[0]));rerender()};
    q('#openAim').onclick=()=>{applyAim(cfg.aim);navigate('aim')};
    q('#openPicture').disabled=!hasVideo(p);
    q('#openPicture').onclick=()=>{proVideo=true;navigate('video')};
    q('#sim').innerHTML=playerCard(p);
  }
  async function readVideo(reset=false){
    if(!reset&&Object.keys(draft).length)return vid;
    const before=draft;
    const latest=await rpc('video');
    // Keep an edited draft tied to its original token. The native bridge refuses stale saves.
    if(!reset&&(before!==draft||Object.keys(draft).length))return vid;
    vid=latest;
    if(reset){draft={};mode=-1}
    return vid;
  }
  const freq=()=>vid?.values?Math.round(vid.values.refreshrate_numerator/Math.max(1,vid.values.refreshrate_denominator))||144:144;
  function setMode(i){
    const item=modes[i],p=player();mode=i;
    const setVideo=i===4?p.video:item[1];
    draft={};
    if(setVideo&&vid?.available){
      const cmaa=i===4&&p.cmaa===1;
      const supportsCmaa=Object.hasOwn(vid.values,'r_csgo_cmaa_enable');
      setVideo.forEach((v,j)=>{
        if(!Number.isFinite(v)||j===1&&cmaa&&!supportsCmaa)return;
        draft[videoFields[j][0]]=v;
      });
      if(Number.isFinite(draft.msaa_samples)&&supportsCmaa)draft.r_csgo_cmaa_enable=Number(cmaa);
    }
    // A missing value on a new profile must never keep another player's FPS or contrast.
    resetVideoCommands(i===4?['fps_max','r_player_visibility_mode']:Object.keys(videoValues));
    if(i===4)set(fromPlayer(p).fps);
    else{
      if(item[2]!==undefined)update('fps_max',item[2]??Math.max(64,Math.min(1000,freq())));
      update('fps_max_ui',item[3]);update('cl_allow_animated_avatars',0);
      if(i!==3)update('r_player_visibility_mode',1);
    }
    rerender();
  }
  function videoPage(){
    if(proVideo){proVideo=false;setMode(4);return}
    const x=vid?.values||{},available=vid?.available;
    const source=available?`${x.defaultres} × ${x.defaultresheight} · ${freq()} Гц · ${x.fullscreen?'Полный экран':'Оконный режим'}`:'Нет cs2_video.txt';
    q('#videoPage').innerHTML=`<div class="panel modes"><div class="panelHead"><h2>Профили производительности</h2><small>${source}</small></div>
      <div class="modeBtns">${[...modes.map(m=>m[0]),player().name].map((x,i)=>`<button data-mode="${i}" aria-pressed="${i===mode}">${x}</button>`).join('')}</div>
      <p>${mode===4?'Видео по профилю '+player().name+'. Разрешение и частоту оставим твоими.':mode>=0?modes[mode][4]:available?'Настройки прочитаны из последнего профиля. Выбери вариант и сравни изменения перед записью.':'Открой и закрой CS2, затем обнови данные.'}</p></div>`;
    for(const b of all('[data-mode]')){
      b.disabled=b.dataset.mode==='4'&&!hasVideo(player());
      b.onclick=()=>setMode(+b.dataset.mode);
    }
    q('#fields').innerHTML=videoPanel;
    if(!available){q('#sim').innerHTML='<div class="details">Не удалось прочитать файл видео. Доступны команды CFG.</div>';return}
    q('#sim').innerHTML=`<div class="graphics"><div class="panelHead"><h2>Качество изображения</h2><span id="videoCount"></span></div>
      <div class="videoGrid">${videoFields.map(([key,title,choices])=>{
        if(!Object.hasOwn(x,key)||!(x[key] in choices))return '';
        const values=Object.entries(choices);
        if(key==='msaa_samples'&&Object.hasOwn(x,'r_csgo_cmaa_enable'))values.push(['cmaa','CMAA2']);
        return options('v_'+key,title,values);
      }).join('')}</div>
      <div id="differences"></div>
      <div class="videoActions"><button class="link" id="resetPic">Сбросить выбор</button>
      <button class="outline" id="undoPic">${ico('reset',16)}Откат видео</button>
      <button class="accent" id="savePic">Сохранить видео</button></div>
      <p>Изменения графики сохраняются в cs2_video.txt при закрытой игре. Перед записью Studio делает копию. Разрешение, частота и драйвер остаются прежними.</p></div>`;
    function selected(){
      const result={};
      for(const [key,val] of Object.entries(draft))if(Object.hasOwn(x,key)&&x[key]!==val&&
        (key==='r_csgo_cmaa_enable'||q('#v_'+key)))result[key]=val;
      return result
    }
    function videoDraw(){
      const diff=selected(),lines=[];
      for(const [key,title,choices] of videoFields){
        const el=q('#v_'+key);if(!el)continue;
        if(key==='msaa_samples'&&Object.hasOwn(x,'r_csgo_cmaa_enable')){
          const old=x.r_csgo_cmaa_enable?'cmaa':x[key];
          const next=(draft.r_csgo_cmaa_enable??x.r_csgo_cmaa_enable)?'cmaa':(draft[key]??x[key]);
          const label=v=>v==='cmaa'?'CMAA2':choices[v];
          el.value=next;el.disabled=saving;
          el.closest('label').classList.toggle('dirty',old!==next);
          if(old!==next)lines.push(title+' · '+label(old)+' → '+label(next));
          continue;
        }
        el.value=key in diff?diff[key]:x[key];el.disabled=saving;
        el.closest('label').classList.toggle('dirty',key in diff);
        if(key in diff)lines.push(title+' · '+choices[x[key]]+' → '+choices[diff[key]]);
      }
      q('#videoCount').textContent=lines.length?('Изменений · '+lines.length):'Как в CS2';
      q('#differences').textContent=vid.conflict?'После предыдущей записи графика изменилась вне Studio. Автоматический откат приостановлен.':lines.join('\n');
      q('#savePic').disabled=saving||lines.length===0;q('#undoPic').disabled=saving||!vid.undo;
    }
    for(const el of all('.videoGrid select'))el.onchange=()=>{
      const k=el.id.slice(2);draft[k]=el.value==='cmaa'?0:+el.value;
      if(k==='msaa_samples')draft.r_csgo_cmaa_enable=Number(el.value==='cmaa');
      videoDraw()
    };
    async function apply(undo){
      if(saving)return;
      saving=true;videoDraw();
      try{
        const result=await rpc(undo?'videoUndo':'videoSave',{token:vid.token,values:selected()});
        if(result){
          vid=result;draft={};mode=-1;
          notify(undo?'Видеонастройки восстановлены':'Видео сохранено. Лимиты FPS применяются отдельно через CFG.');
        }
      }catch(e){notify(e.message,true)}
      finally{saving=false;rerender()}
    }
    q('#savePic').onclick=()=>apply(false);q('#undoPic').onclick=()=>apply(true);
    q('#resetPic').onclick=()=>{draft={};mode=-1;rerender()};
    videoDraw()
  }
  function show(k){
    q('#profilesPage').hidden=!['pros','aim'].includes(k);
    q('#videoPage').hidden=k!=='video';
    if(k==='pros'||k==='aim')proPage(k==='aim');
    if(k==='camera'){
      q('#fields').innerHTML=cameraPanel;
      q('#dpi').value=dpi;
      q('#dpi').oninput=e=>{if(e.target.valueAsNumber>=100&&e.target.valueAsNumber<=64000){dpi=+e.target.value;localStorage.setItem('cs2.dpi',dpi);draw()}};
      for(const b of all('[data-hand]'))b.onclick=()=>{
        set(pair(['viewmodel_fov','viewmodel_offset_x','viewmodel_offset_y','viewmodel_offset_z'],[[68,2.5,0,-1.5],[60,0,1,-1],[68,2.5,2,-2]][+b.dataset.hand]));draw();
      }
    }
    if(k==='video')videoPage()
  }
  function refresh(k){
    if(k==='pros'){
      q('#packNote').textContent=chosen.has('mouse')?'При '+player().dpi+' DPI чувствительность будет как у игрока. Проверь DPI своей мыши.':'Чувствительность останется твоей.';
      q('#allPro').textContent=allChosen()?'Только прицел':'Выбрать всё';
    }
    if(k==='camera'){
      const v=current();
      q('#edpi').textContent='eDPI  '+Number((v.sensitivity*dpi).toFixed(2));
      const selected=[[68,2.5,0,-1.5],[60,0,1,-1],[68,2.5,2,-2]].findIndex(row=>row.every((n,i)=>n===v[['viewmodel_fov','viewmodel_offset_x','viewmodel_offset_y','viewmodel_offset_z'][i]]));
      all('[data-hand]').forEach((el,i)=>el.classList.toggle('active',i===selected));
    }
    if(k==='aim')showCurrentAim(q,all,player(),current());
  }
  return {show,refresh,values,readVideo,selectPlayer,reset:()=>{draft={};mode=-1},state:()=>vid}
}

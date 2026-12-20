import {radarView,project} from './hud-model.js';
import {showWeapon} from './viewmodel.js';
import {ico} from './view.js';

// Stock crosshair and overhead assets are read locally by prepare_views.py. Coordinates
// are fractions of the uncropped minimap. Team markers are illustrative, never live.
const maps={
  mirage:['Mirage',54,76,23,28,47,63,26,34,40,47,58,66,34,25],
  dust2:['Dust II',80,16,21,12,52,48,30,31,37,48,64,59,76,30],
  ancient:['Ancient',31,25,80,40,48,45,33,34,46,57,65,57,76,44],
  inferno:['Inferno',81,69,49,22,57,60,44,59,64,63,44,36,73,71],
  anubis:['Anubis',75,25,33,49,53,54,33,53,56,40,71,49,49,62],
  nuke:['Nuke',58,48,58,58,50,53,34,43,70,43,56,63,41,57],
  cache:['Cache',32,26,34,79,49,51,43,30,52,41,40,69,43,76]
};
const models={classic:'AK-47',ak:'АК · цветной',off:'Без оружия'};
const base='https://cs2-studio.local/';
const choices=table=>Object.entries(table).map(([v,n])=>`<option value="${v}">${Array.isArray(n)?n[0]:n}</option>`).join('');
export const previewOptions={maps:choices(maps),models:choices(models)};
export function selection(){
  const map=localStorage.getItem('cs2.previewMap'),model=localStorage.getItem('cs2.previewWeapon');
  return {map:Object.hasOwn(maps,map)?map:'mirage',model:Object.hasOwn(models,model)?model:'classic'};
}
const locations={mirage:'Точка закладки A',dust2:'Центр',ancient:'Центр',inferno:'Второй центр',nuke:'Улица',anubis:'Центр',cache:'Центр'};
const badge=(name,cls='')=>`<img draggable="false" alt="" class="hudGlyph ${cls}" src="${base}hud-${name}.svg">`;
const allies=['#74c5f8','#74d69f','#ffdb5b','#ff993c','#da88e4'];
const avatar=(n,small=false)=>`<img alt="" draggable="false" src="${base}avatar-${n+1}.png" style="--ally:${allies[n%5]}" class="${small?'rowPhoto':'topPhoto'}">`;
const team=(n)=>`<div class="topTeam">${Array.from({length:5},(_,i)=>`<div>${avatar(i+n)}${n?'<i></i>':''}</div>`).join('')}</div>`;
const names=['Morgan','Charlie','Max','Elliot','Ari','Вы','Иван','Саша','Крис','Юрий'];
const rows=[[14,19,3,8,1980],[25,14,2,9,1476],[31,12,4,10,1240],[16,8,5,12,974],[21,7,3,14,855],
  [26,16,6,9,1772],[33,14,3,12,1526],[19,12,4,10,1394],[28,9,5,13,1055],[42,8,3,12,991]];
function table(terr){
  const start=terr?5:0;
  return `<section class="boardTeam ${terr?'tSide':'ctSide'}">
    <div class="sideScore">${badge(terr?'t':'ct')}<strong>${terr?'9':'7'}</strong></div>
    <div class="boardRows"><div class="boardRow headings"><span>мс</span><strong>${terr?'ТЕРРОРИСТЫ':'СПЕЦНАЗ'}</strong><span>Деньги</span><span>У</span><span>П</span><span>С</span><span>Урон</span></div>
    ${rows.slice(start,start+5).map(([ping,k,a,d,damage],i)=>`<div class="boardRow${start+i===5?' self':''}">
    <span>${ping}</span><strong>${avatar(start+i,true)}${names[start+i]}</strong><span>${terr?'$'+[4850,2100,3450,500,1300][i]:''}</span>
    <span>${k}</span><span>${a}</span><span>${d}</span><span>${damage}</span></div>`).join('')}</div>
  </section>`;
}
const boardMarkup=`<div class="scoreShade" hidden><div class="scoreCard">
  <div class="scoreTitle"><b>Соревновательный • <span id="boardName"></span></b><span>Раунд 17 / 24</span><b>1:32</b></div>
  ${table(false)}
  <div class="scoreHistory">${[1,0,1,1,0,0,1,1,0,1,1,0,0,0,1,1].map((t,i)=>`<i class="${t?'tWin':'ctWin'}${i===12?' half':''}">${i+1}</i>`).join('')}</div>
  ${table(true)}
  <div class="scoreHint">Демонстрационные данные</div>
  </div></div>`;
const gear=`<div class="equipment">
  <div class="activeSlot">${badge('ak47')}<b>1</b><span>AK-47</span></div>
  <div>${badge('glock')}<b>2</b></div>
  <div>${badge('knife')}<b>3</b></div>
  <div>${badge('flash')}${badge('smoke')}<b>4</b></div>
</div>`;
const miniHUD=`<div class="matchHUD" aria-hidden="true">
  <svg class="tintKey" width="0" height="0"><defs><filter id="hudInk" color-interpolation-filters="sRGB"><feFlood id="tintColor" flood-color="#ffdc82"/><feComposite in2="SourceAlpha" operator="in"/></filter></defs></svg>
  <div class="miniMap">
    <div id="radar"><div class="mapContents"><img alt="" class="radarMap" draggable="false"></div>
      <strong>A</strong><strong>B</strong><i class="localPlayer"></i>
      <i style="--ally:#70d8ff"></i><i style="--ally:#83e398"></i>
      <i style="--ally:#d79bff"></i><i style="--ally:#ff912b"></i>
    </div><span class="location"></span>
  </div>
  <div class="buyAmount">$4850</div>
  <div class="matchScore">
    ${team(0)}<div class="scoreCore"><time>1:32</time><b>7<small>5</small></b><b>9<small>5</small></b></div>${team(5)}
  </div>
  <div class="vitals">
    <div class="life"><span class="armor">${badge('vest')}<b>100</b></span><strong>100</strong></div>
    <div class="insignia">${badge('t')}</div>
    <div class="mag"><strong>30</strong><span>3</span>${badge('clip')}</div>
  </div>
  ${gear}<div id="tele"></div>${boardMarkup}
</div>`;
const radarTools=`<button id="altRadar" class="outline" aria-pressed="false" title="Примерить второй масштаб карты без изменения её формы"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 5 5M8 10.5h5m-2.5-2.5v5"/></svg><span>Зум радара</span></button>
  <button id="showBoard" class="outline" aria-pressed="false" title="Открыть таблицу счёта в предпросмотре"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14.5h18M15 9v11"/></svg>Табло</button><button type="button" id="shapeNote" hidden></button>`;
export function gameMarkup(key,background){
  const aim=key==='aim',hud=key==='hud';
  return `<div class="simBody livePlate" data-place="${key}" data-bg="${aim?background:'map'}">
    <img class="scene-bg" draggable="false" alt="">
    ${!aim?'<div class="viewmodel"><img class="gunShot" draggable="false" alt="" hidden><canvas class="weaponFrame" hidden></canvas></div>':''}
    ${hud?miniHUD:''}
    <div id="reticle" aria-hidden="true"></div>
  </div><div class="simFoot plateFoot">
    <label class="mapChoice">${ico('map',17)}<select id="plateMap" aria-label="Карта для просмотра">${previewOptions.maps}</select></label>
    ${aim?`<div class="segments"><button data-bg="map">Карта</button><button data-bg="dark">Тёмный</button><button data-bg="light">Светлый</button></div><select id="aimZoom" aria-label="Масштаб прицела в Studio"><option value="1">1:1</option><option value="0">В кадре</option><option value="2">×2</option><option value="4">×4</option></select>`:
    `<select id="plateModel" aria-label="Вид оружия в Studio" title="Только для предпросмотра в Studio">${previewOptions.models}</select>`}
    ${hud?radarTools:''}
    ${key==='camera'?'<strong id="edpi"></strong>':''}
    <button id="plateFull" class="icon" title="Во весь экран" aria-label="Во весь экран">${ico('fullscreen',17)}</button>
  </div>`;
}
export function attachPlate({q,draw,changeBackground,notify}){
  const root=q('#sim'),layer=q('.livePlate');
  const map=q('#plateMap'),model=q('#plateModel'),alternate=q('#altRadar');
  map.value=selection().map;
  map.onchange=()=>{
    localStorage.setItem('cs2.previewMap',map.value);
    changeBackground('map');draw();
  };
  if(model){
    model.value=selection().model;
    model.onchange=()=>{localStorage.setItem('cs2.previewWeapon',model.value);draw()};
  }
  for(const button of [alternate,q('#showBoard')].filter(Boolean)){
    button.onclick=()=>{
      button.setAttribute('aria-pressed',String(button.getAttribute('aria-pressed')!=='true'));
      draw();
    };
  }
  const shape=q('#shapeNote');
  if(shape)shape.onclick=async()=>{
    // Reveal the controlling switch, leaving the game settings unchanged.
    if(document.fullscreenElement){
      try{await document.exitFullscreen()}catch{return}
    }
    if(!shape.isConnected)return;
    const control=q('#'+shape.getAttribute('aria-controls'));
    control?.focus({preventScroll:true});
    control?.closest('label')?.scrollIntoView({block:'center',behavior:'instant'});
  };
  q('#plateFull').onclick=()=>{
    const active=!!document.fullscreenElement;
    (active?document.exitFullscreen():root.requestFullscreen()).catch(()=>notify('Не удалось сменить режим окна.',true));
  };
  for(const img of layer.querySelectorAll('img'))img.onerror=()=>notify('Не хватает изображений. Открой «Настройки → CS2 → Файлы игры».',true);
}
export function paintPlate(q,v,key){
  const {map,model}=selection(),plate=q('.livePlate'),src=base+'map-'+map+'.png';
  const picture=q('.scene-bg');
  if(picture.src!==src)picture.src=src;
  picture.alt=maps[map][0]+' · CS2';
  if(key==='aim')return;
  showWeapon(q,v,model,base);
  if(key!=='hud')return;
  const hud=q('.matchHUD'),radar=q('#radar'),inner=q('.mapContents'),radarImg=q('.radarMap');
  const board=q('#showBoard').getAttribute('aria-pressed')==='true';
  const alternate=q('#altRadar').getAttribute('aria-pressed')==='true';
  const {square,size,width,scale,rotate,dynamic}=radarView(v,{board,alternate});
  hud.style.setProperty('--uiSize',v.hud_scaling);
  hud.style.setProperty('--radarPixels',width+'px');
  q('.scoreShade').hidden=!board;
  q('.equipment').hidden=!v.cl_showloadout;
  q('.matchScore').classList.toggle('headCount',!!v.cl_teamcounter_playercount_instead_of_avatars);
  q('.location').textContent=locations[map];
  q('#boardName').textContent=maps[map][0];
  q('#altRadar span').textContent=alternate?'Зум '+Math.round(size*100)+'%':'Зум радара';
  q('#altRadar').title=alternate?'Вернуть основной масштаб карты':'Второй масштаб · '+Math.round(v.cl_radar_scale_alternate*100)+'%';
  plate.classList.toggle('showScore',board);
  const note=q('#shapeNote');
  note.hidden=!board;
  note.textContent=square?'Квадратный радар':'Круглый радар';
  note.setAttribute('aria-controls',v.cl_radar_square_always?'cl_radar_square_always':'cl_radar_square_with_scoreboard');
  note.title='Перейти к настройке «'+(v.cl_radar_square_always?'Всегда квадратный':'Квадрат при открытом табло')+'»';
  note.setAttribute('aria-label',note.textContent+'. '+note.title);
  q('#showBoard').title=board?'Закрыть таблицу счёта':'Открыть таблицу счёта в предпросмотре';
  const url=base+'radar-'+map+'.png';
  if(radarImg.src!==url)radarImg.src=url;
  inner.style.mixBlendMode=v.cl_hud_radar_map_additive?'screen':'normal';
  radar.dataset.shape=square?'square':'circle';
  radar.dataset.zoom=dynamic?'dynamic':String(size);
  Object.assign(radar.style,{
    backgroundColor:'rgba(22,20,20,'+v.cl_hud_radar_background_alpha+')',
    backdropFilter:v.cl_hud_radar_blur_background?'blur(9px)':'none',
    borderRadius:square?'0px':'50%'
  });
  const [,ax,ay,bx,by,px,py,...mates]=maps[map];
  const cx=v.cl_radar_always_centered?px:50,cy=v.cl_radar_always_centered?py:50;
  inner.style.transformOrigin=cx+'% '+cy+'%';
  inner.style.transform=`translate(${50-cx}%,${50-cy}%) rotate(${rotate}deg) scale(${scale})`;
  const coords=[ax,ay,bx,by,px,py,...mates];
  [...radar.querySelectorAll('strong,i')].forEach((el,i)=>{
    const p=project(coords[i*2],coords[i*2+1],cx,cy,rotate,scale,square,i<2?.057:.037);
    const heading=i===2?(v.cl_radar_rotate?0:20):i>2&&p.edge?p.heading:0;
    el.classList.toggle('atEdge',p.edge);
    Object.assign(el.style,{left:p.x+'%',top:p.y+'%',transform:`translate(-50%,-50%) rotate(${heading}deg)`});
  });
  const metrics=[];
  if(v.cl_hud_telemetry_frametime_show===2)metrics.push('Макс.  8.3 мс | Средн.  144 к/сек');
  const ping=v.cl_hud_telemetry_ping_show===2,loss=v.cl_hud_telemetry_net_misdelivery_show===2;
  if(ping||loss)metrics.push([ping?'Пинг':'',loss?'Потеряно  Джиттер':''].filter(Boolean).join('     '),
    [ping?'26 мс':'',loss?'↓0.0%       ↓1 мс':''].filter(Boolean).join('     '));
  if(loss&&v.cl_hud_telemetry_net_detailed===2)metrics.push('↑0.0%       ↑2 мс');
  q('#tele').textContent=metrics.join('\n');
}

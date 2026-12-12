import {confirmationStatus} from './label-values.js';
import {desaturation} from './backdrop-contrast.js';
import {featureOptions} from './profile-options.js';
import {loopCanvas} from './loop-media.js';
import {portraitCrop,readPortrait} from './portrait.js';
import {englishGroups} from './english.js';
import {candySessions,candyTotal,candyDisplayTotal,candyStatusText} from './candy.js';
function el(tag,cls,value){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(value!=null)node.textContent=value;
  return node;
}
function action(text,fn,id){
  const b=el('button','sample-action',text);b.type='button';b.onclick=fn;if(id)b.id=id;return b;
}
export function openPage(name){
  document.querySelector('.sections [data-page="'+name+'"]')?.click();
}
export function openGameWidget(key){
  openPage('widgets');document.getElementById('openGameWidgets')?.click();
  if(key)document.dispatchEvent(new CustomEvent('studio-select-widget',{detail:key}));
}
function mediaElement(type,src){
  const video=type.startsWith('video/');
  const n=document.createElement(video?'video':'img');
  if(video){
    n.muted=true;n.loop=true;n.playsInline=true;n.preload='auto';
    n.autoplay=!document.body.classList.contains('low-motion')&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
  }else n.alt='';
  n.src=src;return n;
}

function gameImage(asset,alt){
  const img=new Image();img.src='assets/'+asset;img.alt=alt;img.decoding='async';return img;
}
export function viewGameImage(asset,alt){
  const dialog=el('dialog','game-reference');
  const close=action('Закрыть',()=>dialog.close());
  dialog.ariaLabel=alt;dialog.append(close,gameImage(asset,alt));
  document.body.append(dialog);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  dialog.onclick=e=>{if(e.target===dialog)dialog.close()};dialog.showModal();
}
export function bindPreviews(area,settings,{storage,persist,changeEnglish,openHistory,refreshFeatures}){
  let mode='after',retryAllowed=true,acceptResult='',generation=0,ownedUrl=null;
  let active=null,openExamples=false,countdown=0;
  function clear(){
    clearInterval(countdown);generation++;
    for(const n of area.querySelectorAll('video')){n.pause();n.removeAttribute('src');n.load()}
    area.replaceChildren();
    if(ownedUrl){URL.revokeObjectURL(ownedUrl);ownedUrl=null}
  }
  function accept(){
    const sample=el('div','accept-dialog'),options=el('label','accept-availability');
    const flag=el('input');flag.type='checkbox';flag.checked=retryAllowed;flag.id='sampleRetryAllowed';
    flag.onchange=()=>{retryAllowed=flag.checked;acceptResult='';render(active);document.getElementById(flag.id)?.focus()};
    options.append(flag,'Доступен повторный поиск');
    const title=el('strong','accept-title',acceptResult||'Матч найден'),actions=el('div','sample-actions-live');
    const marker=el('span','match-mark',acceptResult==='Матч принят'?'✓':acceptResult==='Матч отклонён'?'×':'');
    const hint=el('span','accept-hint',acceptResult?'Демонстрация завершена':'Подтвердите готовность к игре');
    sample.dataset.state=acceptResult==='Матч отклонён'?'declined':acceptResult?'done':'ready';
    title.setAttribute('aria-live','polite');
    function setState(state){acceptResult=state;render(active);document.getElementById('sampleReplay')?.focus()}
    if(!acceptResult){
      actions.append(action('Принять',()=>setState('Матч принят'),'sampleAccept'),
        retryAllowed?action('Искать заново',()=>setState('Поиск возобновлён'),'sampleRetry'):
        action('Отклонить',()=>setState('Матч отклонён'),'sampleDecline'));
    }else actions.append(action('Повторить',()=>{acceptResult='';render(active);document.getElementById('sampleAccept')?.focus()},'sampleReplay'));
    sample.append(marker,title,hint,actions);
    const top=el('div','accept-top');
    top.append(el('small','sample-caption','Пример без подключения к игре'),options);
    area.append(top,sample);
    if(!acceptResult){
      const seconds=settings.acceptDelay||3;
      const run=action('Проверить автопринятие · '+seconds+' с',()=>{
        const end=Date.now()+seconds*1000;
        run.disabled=true;
        const show=()=>{
          const left=Math.max(0,Math.ceil((end-Date.now())/1000));
          if(!sample.isConnected||document.hidden||document.body.dataset.page!=='features'){clearInterval(countdown);return}
          if(left===0){clearInterval(countdown);setState('Матч принят');return}
          hint.textContent='Автопринятие через '+left+' с';
          marker.textContent=left;
        };
        show();countdown=setInterval(show,200);
      },'testAcceptDelay');
      area.append(run);
    }
  }
  function candy(){
    const sessions=candySessions(settings),observed=candyTotal(0,settings.sessions);
    const latest=sessions.flatMap(row=>row.dates.map(date=>({date,names:row.names[date]||[]}))).sort((a,b)=>b.date-a.date)[0];
    const metrics=el('dl','candy-summary');
    for(const [label,value] of [['Всего замен',candyDisplayTotal(settings)],['Из журнала',observed],['До ведения журнала',settings.prior]]){
      const cell=el('div');cell.append(el('dt','',label),el('dd','',Number(value).toLocaleString('ru-RU')));metrics.append(cell);
    }
    const last=el('div','candy-last');
    last.append(el('small','','Последняя отмеченная аркана'),el('strong','',latest?(latest.names.join(' · ')||'Название не записано'):'Записей пока нет'));
    if(latest)last.append(el('time','',new Date(latest.date).toLocaleString('ru-RU',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'})));
    else last.append(el('span','',sessions.length?'В загруженных сеансах арканы не отмечены.':'История пуста. Загрузите console.log с событиями лавки.'));
    area.append(metrics,el('p','candy-sync',candyStatusText(settings)),last,action('Открыть историю замен',openHistory,'openCandyHistory'));
  }
  function english(){
    const control=el('div','english-mode');control.setAttribute('role','group');control.ariaLabel='Вариант подписей';
    for(const [key,title] of [['before','До'],['after','После включения']]){
      const id='sampleLang-'+key,b=action(title,()=>{mode=key;render('english');document.getElementById(id)?.focus()},id);
      b.setAttribute('aria-pressed',mode===key);control.append(b);
    }
    const list=el('div','language-fields');
    const examples=el('details','english-all');examples.open=openExamples;
    examples.append(el('summary','','Посмотреть все подписи'));examples.ontoggle=()=>{openExamples=examples.open};
    for(const [key,{title,tokens}] of Object.entries(englishGroups)){
      const row=el('label','language-row'),check=el('input');check.type='checkbox';check.id='english-'+key;
      check.checked=settings.englishGroups[key];check.ariaLabel='Перевести: '+title;
      check.onchange=()=>changeEnglish(key,check.checked);
      const pairs=[...new Map(tokens.map(([,before,after])=>[before+'|'+after,[before,after]])).values()];
      const inEnglish=mode==='after'&&check.checked;
      const value=(key==='results'?pairs.slice(0,2):pairs.slice(0,1)).map(pair=>pair[inEnglish?1:0]).join(' / ');
      const example=el('b','language-value',value);example.lang=inEnglish?'en':'ru';
      row.append(check,el('span','language-key',title),example);list.append(row);
      const group=el('section','translation-group');group.append(el('h4','',title));
      for(const [before,after] of pairs){const pair=el('div','translation-pair');pair.append(el('span','',before),el('b','',after));group.append(pair)}
      examples.append(group);
    }
    const reference=el('details','english-reference');reference.append(el('summary','','Английские подписи в клиенте'));
    const images=el('div','label-crops');images.append(gameImage('ground-results.webp','Win и Loss в истории матчей'),gameImage('ground-rating-labels.webp','Надписи MMR и Rank Confidence'));
    reference.append(images);area.append(control,list,examples,reference);
  }
  async function portrait(token){
    if(!storage){area.append(action('Открыть редактор портрета',()=>openPage('portrait')));return}
    let record;
    try{record=await readPortrait(storage)}catch(e){
      if(generation===token)area.append(el('p','sample-empty',e.message),action('Открыть редактор портрета',()=>openPage('portrait')));
      return;
    }
    if(generation!==token)return;
    if(!record){
      area.append(el('p','sample-empty','Свой портрет пока не выбран.'),action('Выбрать портрет',()=>openPage('portrait'),'openPortraitPreview'));return;
    }
    const frame=el('div','catalog-portrait'),info=el('div','catalog-portrait-info'),wrap=el('div','portrait-example');
    if(!record.loop)ownedUrl=URL.createObjectURL(record.media);
    const n=record.loop?loopCanvas(record.media,record.loop):mediaElement(record.media.type,ownedUrl);
    const crop=()=>{
      const w=n.videoWidth||n.naturalWidth||n.width,h=n.videoHeight||n.naturalHeight||n.height;
      if(!w||!h)return;
      const {sx,sy,sw,sh}=portraitCrop(w,h,159,145,record);
      Object.assign(n.style,{width:w/sw*100+'%',height:h/sh*100+'%',left:-sx/sw*100+'%',top:-sy/sh*100+'%'});
    };
    n.onload=n.onloadedmetadata=crop;n.onerror=()=>frame.replaceChildren(el('small','','Предпросмотр недоступен'));
    frame.append(n);crop();
    info.append(el('strong','',record.name),el('small','',record.enabled?'Включён в общий ZIP':'Сохранён в редакторе'),action('Открыть редактор',()=>openPage('portrait'),'openPortraitPreview'));
    wrap.append(frame,info);area.append(wrap);
  }
  function render(key){
    const savedFocus=area.contains(document.activeElement)?document.activeElement.id:'';
    const changed=active!==key;clear();active=key;area.dataset.module=key||'';
    if(changed)acceptResult='';
    if(document.hidden||document.body.dataset.page!=='features')return;
    if(key==='autoAccept'){
      const options=el('div','accept-delay-options');
      area.append(options);featureOptions(options,key,settings,persist);
      options.addEventListener('change',()=>{acceptResult='';render('autoAccept')});
    }else if(['ownRank','statSite'].includes(key))featureOptions(area,key,settings,persist);
    if(key==='confirmationMeme')area.append(el('div','confirmation-example',settings.confirmationMeme?confirmationStatus.after:confirmationStatus.before));
    if(key==='accept'||key==='autoAccept')accept();
    if(key==='candy')candy();
    if(key==='english')english();
    if(['quietLobby','backgroundMono','backgroundDim'].includes(key)){
      const figure=el('figure','effect-example');figure.dataset.effect=key;
      figure.append(gameImage('sunset.webp','Пример фона сцены'));
      if(key==='backgroundMono'){
        const label=el('label','profile-option','Обесцвечивание фона '), slider=el('input'), amount=el('output');
        slider.type='range';slider.id='backgroundDesaturation';slider.min=0;slider.max=100;slider.step=1;
        slider.value=desaturation(settings);
        function preview(){
          amount.textContent=slider.value+' %';
          figure.style.setProperty('--studio-gray',Number(slider.value)/100);
        }
        slider.oninput=preview;
        slider.onchange=async()=>{
          const previous=settings.backgroundDesaturation;
          settings.backgroundDesaturation=Number(slider.value);
          if(!await persist()){settings.backgroundDesaturation=previous;slider.value=desaturation(settings)}
          document.body.style.setProperty('--studio-gray',desaturation(settings)/100);preview();
        };
        label.append(slider,amount);area.append(label);preview();
        if(settings.backgroundDim)figure.style.setProperty('--example-brightness','.62');
        area.append(action('Тёмный монохром',async()=>{
          const before={backgroundDim:settings.backgroundDim,backgroundMono:settings.backgroundMono,backgroundDesaturation:settings.backgroundDesaturation};
          Object.assign(settings,{backgroundDim:true,backgroundMono:true,backgroundDesaturation:100});
          if(!await persist())Object.assign(settings,before);
          refreshFeatures();
        },'darkMonoPreset'));
      }
      if(key==='quietLobby'){
        const stack=el('span','effect-posters');for(const img of ['ground-patch.webp','ground-carnival.webp','ground-quartero-card.webp'])stack.append(gameImage(img,''));figure.append(stack);
      }
      const compare=action('Показать исходный вид',()=>{
        const before=figure.classList.toggle('original');
        compare.textContent=before?'Показать с эффектом':'Показать исходный вид';compare.setAttribute('aria-pressed',String(before));
      });compare.setAttribute('aria-pressed','false');
      area.append(figure,compare,action('Открыть лобби',()=>openPage('lobby')));
    }
    if(key==='portrait')portrait(generation);
    if(savedFocus)document.getElementById(savedFocus)?.focus({preventScroll:true});
  }
  const refresh=()=>{if(active)render(active)};
  new MutationObserver(refresh).observe(document.body,{attributes:true,attributeFilter:['data-page']});
  document.addEventListener('visibilitychange',refresh);
  return render;
}


import {bindBackgroundChoices} from './background-choices.js';
import {brightness,saturation} from './backdrop-contrast.js';
import {buildPanelSurface,createSkinPainter,placeGuild} from './panel-editor.js';
import {arrangement,paintWidgets,widgetConfig,widgetEntries,widgetSpecs} from './widgets.js';
import {studioLayerRect} from './lobby-layers.js';
import {activeCards} from './lobby-cards.js';
import {heroCatalog} from './abilities-pack.js';
import {visibleMatches} from './match-feed.js';
import {wallpaperKey} from './lobby-presets.js';

const slots={normal:'Обычное лобби',win:'После победы',loss:'После поражения'};
const resultNames={win:'Победа',loss:'Поражение',any:'Любой исход'};
const heroName=value=>typeof value==='string'?value.trim().replace(/\s+/g,' ').slice(0,70):'';
const heroText=value=>heroName(value).normalize('NFKC').toLocaleLowerCase('ru-RU').replace(/ё/g,'е').replace(/^npc_dota_hero_/,'').replace(/[_-]/g,' ');
const heroIds=new Map(heroCatalog.flatMap(h=>[[heroText(h.title),h.key],[heroText(h.key),h.key]]));
for(const h of heroCatalog)for(const alias of h.aliases||[]){
  const key=heroText(alias);
  if(key&&!heroIds.has(key))heroIds.set(key,h.key);
}
const heroKey=value=>heroIds.get(heroText(value))??heroText(value);
export {heroKey as ruleHeroKey};
const validTarget=key=>Object.hasOwn(slots,key)||/^scene:[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(key);
const validTime=value=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const localTime=date=>[date.getHours(),date.getMinutes()].map(v=>String(v).padStart(2,'0')).join(':');
function timeMatches(rule,minute){
  if(!rule)return true;
  if(!validTime(minute))return false;
  if(!rule.end)return minute===rule.start;
  return rule.start<rule.end?minute>=rule.start&&minute<rule.end:minute>=rule.start||minute<rule.end;
}
const timeLabel=time=>time.end?time.start+'–'+time.end+(time.end<time.start?' (через полночь)':''):'в '+time.start;
const description=r=>[r.outcome==='any'?'':resultNames[r.outcome],r.hero,r.time&&timeLabel(r.time)].filter(Boolean).join(' · ');
const $=id=>document.getElementById(id);

export function normaliseSceneRules(raw){
  const rules=[],ids=new Set();
  for(const [index,r] of (Array.isArray(raw)?raw:[]).entries()){
    if(!r||!validTarget(r.target)||!Object.hasOwn(resultNames,r.outcome))continue;
    const hero=heroName(r.hero);
    let time;
    if(r.time!=null){
      if(!validTime(r.time.start))continue;
      time={start:r.time.start};
      if(r.time.end!==undefined){
        if(!validTime(r.time.end)||r.time.end===r.time.start)continue;
        time.end=r.time.end;
      }
    }
    if(!hero&&r.outcome==='any'&&!time)continue;
    let id=typeof r.id==='string'&&/^[\w-]{1,80}$/.test(r.id)?r.id:'rule-'+index;
    while(ids.has(id))id+='-';
    ids.add(id);rules.push({id,outcome:r.outcome,hero,enabled:r.enabled!==false,target:r.target,...(time&&{time})});
  }
  return rules;
}
export function lastJournalMatch(rows,now=Math.floor(Date.now()/1000)){
  if(!Array.isArray(rows))return null;
  let stamp=0,last=[];
  for(const row of rows){
    if(!row||!Number.isSafeInteger(row.time)||row.time<=0||row.time>now||row.time<stamp)continue;
    if(row.time>stamp){stamp=row.time;last=[]}last.push(row);
  }
  if(!last.length)return null;
  const first=last[0],hero=heroName(first.hero),result=['win','loss'].includes(first.result)?first.result:null;
  return {time:stamp,hero:last.every(r=>heroKey(r.hero)===heroKey(hero))?hero:'',
    outcome:result&&last.every(r=>r.result===result)?result:null,tied:last.length>1};
}
export function sceneRuleResult(rules,match,available,minute=localTime(new Date())){
  const skipped=[],matching=[];
  for(const r of rules){
    if(!r.enabled||r.hero&&heroKey(r.hero)!==heroKey(match?.hero)||r.outcome!=='any'&&r.outcome!==match?.outcome||!timeMatches(r.time,minute))continue;
    if(available.has(r.target))matching.push(r);
    else skipped.push(r.id);
  }
  const rule=matching[0]||null;
  return {target:rule?.target||'normal',rule,skipped,matching};
}
export async function resolveJournalScene(storage,features,project){
  const now=new Date(),minute=localTime(now);
  const rules=normaliseSceneRules(features.sceneRules),match=lastJournalMatch(visibleMatches(features.matches),Math.floor(now/1000));
  const library=await storage('readonly',s=>s.get('sceneLibraryIndex'))||[];
  const available=new Set([...Object.keys(slots),...library.map(r=>r.key)]);
  for(;;){
    const {target,rule}=sceneRuleResult(rules,match,available,minute);
    const reason=rule?'Правило №'+(rules.indexOf(rule)+1)+' · '+description(rule):'Подходящего правила нет';
    if(Object.hasOwn(slots,target))return {state:project[target],slot:target,title:slots[target],reason};
    const row=library.find(r=>r.key===target),state=await storage('readonly',s=>s.get(target));
    if(state)return {state,slot:row.scene,title:row.name,reason};
    available.delete(target);
  }
}

// A library snapshot stores one scene's normalized widget configuration without journal records.
export function sceneWidgetSnapshot(raw){
  if(!raw||typeof raw!=='object'||!raw.widgets||typeof raw.widgets!=='object')return null;
  const {clock,labels,layouts,...base}=widgetConfig(raw);
  return {clock,widgets:{...base,...labels?.normal,layouts:{normal:layouts.normal||{}}}};
}
export function captureSceneWidgets(features,scene){
  const {clock,labels,layouts,...base}=widgetConfig(features);
  return {clock,widgets:{...base,...labels?.[scene],layouts:{normal:layouts[scene]||{}}}};
}
export function withSceneWidgets(features,scene,snapshot){
  const saved=sceneWidgetSnapshot(snapshot);if(!saved)return features;
  return {...features,clock:saved.clock,widgets:{...saved.widgets,layouts:{[scene]:saved.widgets.layouts.normal}}};
}
export function applySceneWidgets(features,scene,snapshot){
  const saved=sceneWidgetSnapshot(snapshot);if(!saved)return;
  const desired=widgetConfig(saved),old=widgetConfig(features);
  const w=features.widgets??={};const layouts=w.layouts??={};
  const target=layouts[scene]??={};
  for(const key of Object.keys(widgetSpecs)){
    const r=arrangement(desired,'normal',key);
    target[key]={x:r.x,y:r.y,scale:r.scale,colour:r.colour,visible:desired[key]&&r.visible};
    if(r.card)target[key].card=structuredClone(r.card);
    // A newly enabled global flag must leave the other two existing scenes untouched.
    if(desired[key]&&!old[key]){
      for(const other of Object.keys(slots))if(other!==scene){
        const row=layouts[other]??={};row[key]={...row[key],visible:false};
      }
      if(key==='clock')features.clock=true;else w[key]=true;
    }
  }
  (w.labels??={})[scene]={text:desired.text,longDate:desired.longDate};
}

function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}
function action(title,fn,aria){const n=el('button',title);n.type='button';if(aria)n.ariaLabel=aria;n.onclick=fn;return n}

export function bindSceneRules({storage,features,project,selectScene,buildScene,replaceSlot,chooseFavorites}){
  const paintPanels=createSkinPainter();
  const dialog=$('sceneRulesDialog'),form=$('ruleForm'),outcome=$('ruleOutcome'),hero=$('ruleHero'),target=$('ruleTarget');
  const timeMode=$('ruleTimeMode'),start=$('ruleStart'),end=$('ruleEnd'),demoTime=$('demoTime');
  let library=[],editing=null,rules=normaliseSceneRules(features.sceneRules),mode='journal',chosen=null,busy=false,prior=null;
  let minuteTimer;
  let thumbnailKey=null,thumbnailUrl=null,thumbnailRevision=0;
  const title=key=>slots[key]||library.find(s=>s.key===key)?.name||'Удалённый снимок';
  const note=text=>{$('rulesStatus').textContent=text};
  const closeEditor=()=>{editing=null;form.hidden=true};
  const tags=new Map();
  function targets(current){
    target.replaceChildren();
    for(const [key,name] of Object.entries(slots))target.add(new Option(name,key));
    if(library.length){const group=el('optgroup');group.label='Мои сцены';for(const row of library)group.append(new Option(row.name,row.key));target.append(group)}
    if(current&&!validKeys().has(current))target.add(new Option('Удалённый снимок',current));
    target.value=current||'win';
  }
  const validKeys=()=>new Set([...Object.keys(slots),...library.map(r=>r.key)]);
  const drawBackgrounds=bindBackgroundChoices({storage,features,project,validKeys,title,note,replaceSlot,chooseFavorites,
    snapshotTime:key=>library.find(row=>row.key===key)?.time,
    addRows:rows=>{library=[...rows,...library]},refresh:()=>draw()});
  document.addEventListener('studio-background-library-change',({detail})=>{
    library=detail.rows;
    if(detail.removed.length){
      prior=null;rules=normaliseSceneRules(features.sceneRules);
      if(editing)closeEditor();
    }
    if(dialog.open){
      if(editing)targets(target.value);
      releaseThumbnail();draw();
    }
  });
  function showPage(backgrounds){
    $('backgroundChoices').hidden=!backgrounds;$('ruleWorkspace').hidden=backgrounds;
    $('showBackgrounds').setAttribute('aria-pressed',String(backgrounds));
    $('showRules').setAttribute('aria-pressed',String(!backgrounds));
    dialog.scrollTop=0;note('');
    if(backgrounds)releaseThumbnail();
    draw();
  }
  $('showRules').onclick=()=>showPage(false);
  $('showBackgrounds').onclick=()=>showPage(true);
  function timeFields(){
    const range=timeMode.value==='range',timed=timeMode.value!=='any';
    $('ruleStartField').hidden=!timed;$('ruleEndField').hidden=!range;
    $('ruleStartLabel').textContent=range?'С (включительно)':'Время';
    $('ruleTimeHint').hidden=!timed;
    $('ruleTimeHint').textContent=range?'Например, 22:00–06:00 действует до 05:59 следующего дня.':'Правило действует до конца выбранной минуты.';
  }
  timeMode.onchange=timeFields;
  function edit(r=null){
    editing=r?.id||'new';form.hidden=false;hero.value=r?.hero||'';outcome.value=r?.outcome||'any';
    timeMode.value=r?.time?.end?'range':r?.time?'minute':'any';
    start.value=r?.time?.start||'';end.value=r?.time?.end||'';timeFields();
    $('ruleFormTitle').textContent=r?'Изменить правило':'Новое правило';targets(r?.target);
    $('ruleFormError').textContent='';hero.focus();
  }
  async function changed(next,feedback,record=true){
    if(busy)return;
    busy=true;
    const before=rules;rules=next;features.sceneRules=next;
    try{await storage('readwrite',s=>s.put(features,'features'));if(record)prior=before;else prior=null;note(feedback)}
    catch(err){rules=before;features.sceneRules=before;note('Не удалось сохранить правила на этом компьютере.')}
    finally{busy=false;draw()}
  }
  function draw(){
    const list=$('ruleList');list.replaceChildren();tags.clear();
    $('rulesAtBuild').checked=!!features.sceneRulesAtBuild;
    $('rulesLive').checked=!!features.sceneRulesLive;
    drawBackgrounds();
    $('ruleUndo').disabled=!prior;$('ruleEmpty').hidden=$('ruleDefaults').hidden=!!rules.length;
    for(const [i,r] of rules.entries()){
      const row=el('li',null,'rule-row');row.dataset.ruleId=r.id;
      const toggle=el('input');toggle.type='checkbox';toggle.checked=r.enabled;toggle.ariaLabel='Включить правило '+description(r);
      toggle.onchange=()=>changed(rules.map(v=>v.id===r.id?{...v,enabled:toggle.checked}:v),'Участие правила изменено.');
      const label=el('div',null,'rule-label');label.append(el('strong',description(r)),el('small','→ '+title(r.target)));
      const tools=el('div',null,'rule-actions');
      const shift=delta=>{const next=rules.slice();[next[i+delta],next[i]]=[next[i],next[i+delta]];changed(next,'Приоритет сохранён.')};
      const up=action('↑',()=>shift(-1),'Повысить приоритет');up.disabled=i===0;
      const down=action('↓',()=>shift(1),'Понизить приоритет');down.disabled=i===rules.length-1;
      const modify=action('Изменить',()=>edit(r));modify.dataset.ruleEdit=r.id;
      const remove=action('Удалить',()=>{if(editing===r.id)closeEditor();changed(rules.filter(v=>v.id!==r.id),'Правило удалено. Доступна отмена.')});
      tools.append(up,down,modify,remove);row.append(toggle,label,tools);list.append(row);tags.set(r.id,row);
    }
    if(!$('ruleWorkspace').hidden)renderChoice();
  }
  function renderChoice(){
    $('ruleJournal').setAttribute('aria-pressed',mode==='journal');$('ruleDemo').setAttribute('aria-pressed',mode==='demo');
    $('ruleDemoFields').hidden=mode!=='demo';
    const now=new Date(),minute=mode==='journal'?localTime(now):demoTime.value;
    const match=mode==='journal'?lastJournalMatch(visibleMatches(features.matches),Math.floor(now/1000)):{hero:heroName($('demoHero').value),outcome:$('demoOutcome').value||null};
    if(mode==='journal'){
      const journal=match?['Последний матч',new Date(match.time*1000).toLocaleString('ru-RU'),match.hero||'Герой не определён',resultNames[match.outcome]||'Исход не определён',match.tied?'Несколько записей с одним временем':''].filter(Boolean).join(' · '):'В журнале отсутствуют завершённые матчи.';
      $('ruleSource').textContent=journal+' Часы компьютера · '+minute+'.'+(features.sceneRulesLive?' Это пример по журналу. В клиенте источник матча — сама Dota.':'');
    }else $('ruleSource').textContent='Пример по введённым значениям. В игровом режиме Dota проверит собственные данные.';
    chosen=sceneRuleResult(rules,match,validKeys(),minute);
    for(const [id,row] of tags)row.classList.toggle('matches',chosen.rule?.id===id);
    $('ruleResultTitle').textContent=title(chosen.target);
    const automatic=features.sceneRulesLive&&features.backgroundButtons?.length&&(features.rotationMinutes||features.rotationSeconds||features.afterClip||features.randomOnStart);
    const reason=chosen.rule?'Сработало правило №'+(rules.indexOf(chosen.rule)+1)+' · '+description(chosen.rule)+'.':
      automatic?'Правило не сработало. Показана расстановка обычного лобби. В игре фон выберет режим «Авто».':'Подходящего правила нет. Выбрано обычное лобби.';
    const other=chosen.matching.slice(1).map(r=>'№'+(rules.indexOf(r)+1));
    const missing=[!match?.hero&&'герой',!match?.outcome&&'исход',!minute&&'время'].filter(Boolean);
    $('ruleReason').textContent=[reason,other.length?'Совпали также '+other.join(', ')+'. У них ниже приоритет.':'',missing.length?'Пропускаются условия, которым нужны отсутствующие данные ('+missing.join(', ')+').':'',chosen.skipped.length?'Пропущены правила с удалённым снимком.':''].filter(Boolean).join(' ');
    const row=library.find(r=>r.key===chosen.target);
    thumbnail(chosen.target,row);
    $('ruleOpenScene').textContent=row?'Загрузить в «'+slots[row.scene]+'»':'Открыть в конструкторе';
    $('ruleOpenScene').title=row?'Заменяет эту сцену содержимым снимка. Изменение можно отменить.':'Открывает выбранную сцену.';
  }
  function releaseThumbnail(){
    thumbnailKey=null;thumbnailRevision++;
    $('ruleThumbnail').replaceChildren();
    if(thumbnailUrl)URL.revokeObjectURL(thumbnailUrl);thumbnailUrl=null;
  }
  async function thumbnail(key,row){
    if(thumbnailKey===key)return;
    releaseThumbnail();thumbnailKey=key;const rev=thumbnailRevision,box=$('ruleThumbnail');
    try{
      const state=row?await storage('readonly',s=>s.get(row.key)):project[key];
      if(rev!==thumbnailRevision||!state)return;
      box.classList.toggle('clear-social',state.panelSkins?.profile?.transparent===true);
    box.classList.toggle('flat-search',state.panelSkins?.search?.transparent===true);
      const media=state.media,back=el(media?.type.startsWith('video/')?'video':'img');
      if(media)thumbnailUrl=URL.createObjectURL(media);
      const preset=wallpaperKey(state.preset);
      if(back.tagName==='VIDEO'){back.muted=true;back.playsInline=true;back.preload='auto'}
      back.src=thumbnailUrl||'assets/'+preset+'.webp';back.className='rule-background';box.append(back);
      back.style.filter='brightness('+(features.backgroundDim?brightness(features)/100:1)+') saturate('+saturation(features)+')';
      for(const selector of ['.native-bar','.profile','.party-layer','.guild-surface','.chat','.play']){
        const source=$('board').querySelector(selector);if(!source)continue;
        if(source.dataset.panelSkin){
          const id=source.dataset.panelSkin,node=buildPanelSurface(id,'div');paintPanels(node,state.panelSkins,features.dashboardBackground===true);
          if(id==='guild')placeGuild(node,studioLayerRect(state.studioLayers,'party'));
          box.append(node);continue;
        }
        const clone=source.matches('button')?el('div'):source.cloneNode(false);clone.className=source.className.replace(/\bselected\b/g,'').trim();
        for(const child of source.childNodes)clone.append(child.cloneNode(true));
        const layer=source.dataset.layer;
        if(layer){const r=studioLayerRect(state.studioLayers,layer);Object.assign(clone.style,{position:'absolute',left:r.x/19.2+'%',top:r.y/10.8+'%',width:r.w/19.2+'%',height:r.h/10.8+'%',padding:0,border:0})}
        box.append(clone);
      }
      if(!features.quietLobby)for(const card of activeCards(state.cards)){
        if(!card.visible)continue;const img=new Image();img.alt='';img.src=card.src;
        Object.assign(img.style,{position:'absolute',left:card.x/19.2+'%',top:card.y/10.8+'%',width:card.w/19.2+'%',height:card.h/10.8+'%',objectFit:'contain'});box.append(img);
      }
      const overlay=el('div'),slot=row?.scene||key;box.append(overlay);paintWidgets(overlay,widgetEntries(withSceneWidgets(features,slot,state.widgetSnapshot),slot));
      box.ariaLabel='Предпросмотр сцены «'+title(key)+'»';
    }catch{if(rev===thumbnailRevision)box.replaceChildren()}
  }
  async function picked(build){
    if(busy)return;busy=true;$('ruleBuild').disabled=$('ruleOpenScene').disabled=true;
    try{
      const key=chosen.target,row=library.find(r=>r.key===key),slot=row?.scene||key;
      const state=row?await storage('readonly',s=>s.get(row.key)):project[slot];
      if(!state)throw Error('Сцена больше недоступна. Откройте правила снова.');
      if(build){await buildScene(slot,state,row?.name);note('ZIP сцены «'+title(key)+'» подготовлен.')}
      else{await selectScene(slot,row?state:null);dialog.close()}
    }catch(err){note(err.message||'Не удалось открыть сцену.')}
    finally{busy=false;$('ruleBuild').disabled=$('ruleOpenScene').disabled=false}
  }
  $('sceneRules').onclick=async page=>{
    if(busy||dialog.open)return;
    try{
      const [index,keys]=await Promise.all([storage('readonly',s=>s.get('sceneLibraryIndex')),storage('readonly',s=>s.getAllKeys())]);
      const present=new Set(keys);
      library=(index||[]).filter(row=>present.has(row.key));rules=normaliseSceneRules(features.sceneRules);
      const names=new Set([...heroCatalog.map(h=>h.title),...(features.matches||[]).map(m=>heroName(m.hero)),...rules.map(r=>r.hero)]);
      $('ruleHeroNames').replaceChildren(...[...names].filter(Boolean).sort().map(n=>new Option(n)));
      if(!demoTime.dataset.initialised){demoTime.value=localTime(new Date());demoTime.dataset.initialised='true'}
      closeEditor();prior=null;showPage(page==='backgrounds'||page?.type==='click');dialog.showModal();refreshAtMinute();
    }catch{if(!dialog.open)dialog.showModal();note('Не удалось открыть список снимков.')}
  };
  function refreshAtMinute(){
    clearTimeout(minuteTimer);
    minuteTimer=setTimeout(()=>{if(dialog.open){if(mode==='journal'&&!$('ruleWorkspace').hidden)renderChoice();refreshAtMinute()}},60000-Date.now()%60000);
  }
  dialog.addEventListener('close',()=>{clearTimeout(minuteTimer);releaseThumbnail()});
  $('closeRules').onclick=()=>dialog.close();$('ruleNew').onclick=()=>edit();$('ruleCancel').onclick=closeEditor;
  $('ruleDefaults').onclick=()=>changed(['win','loss'].map(outcome=>({id:crypto.randomUUID(),enabled:true,outcome,hero:'',target:outcome})),'Добавлены два правила исхода.');
  for(const [id,key,other] of [['rulesLive','sceneRulesLive','sceneRulesAtBuild'],['rulesAtBuild','sceneRulesAtBuild','sceneRulesLive']]){
    $(id).onchange=async e=>{
      const was=[features[key],features[other]];
      features[key]=e.target.checked;
      if(features[key])features[other]=false;
      $('rulesLive').disabled=$('rulesAtBuild').disabled=true;
      try{
        await storage('readwrite',s=>s.put(features,'features'));
        note(features.sceneRulesLive?'Общий ZIP будет менять сцену в игре.':features.sceneRulesAtBuild?'Сцена выбирается при сборке.':'Для сборки используется открытая сцена.');
      }catch{[features[key],features[other]]=was;note('Выбор режима не сохранился.')}
      finally{$('rulesLive').disabled=$('rulesAtBuild').disabled=false;draw();document.dispatchEvent(new Event('studio-scene-change'))}
    };
  }
  $('ruleUndo').onclick=()=>{if(prior){closeEditor();changed(prior,'Изменение правила отменено.',false)}};
  form.onsubmit=e=>{
    e.preventDefault();const name=heroName(hero.value);
    let time;
    if(timeMode.value!=='any'){
      if(!validTime(start.value)){$('ruleFormError').textContent='Задайте местное время с точностью до минуты.';start.focus();return}
      time={start:start.value};
      if(timeMode.value==='range'){
        if(!validTime(end.value)||end.value===start.value){$('ruleFormError').textContent='Задайте конец интервала, отличный от начала.';end.focus();return}
        time.end=end.value;
      }
    }
    if(!name&&outcome.value==='any'&&!time){$('ruleFormError').textContent='Выберите героя, исход или время.';hero.focus();return}
    if(!validKeys().has(target.value)){$('ruleFormError').textContent='Выберите существующую сцену.';return}
    const original=rules.find(r=>r.id===editing);
    const row={id:original?.id||crypto.randomUUID(),enabled:original?.enabled??true,hero:name,outcome:outcome.value,target:target.value,...(time&&{time})};
    closeEditor();changed(original?rules.map(r=>r.id===row.id?row:r):[...rules,row],'Правило сохранено.');
  };
  $('ruleJournal').onclick=()=>{mode='journal';renderChoice()};$('ruleDemo').onclick=()=>{mode='demo';renderChoice()};
  $('demoHero').oninput=$('demoOutcome').onchange=demoTime.oninput=renderChoice;
  $('ruleOpenScene').onclick=()=>picked(false);$('ruleBuild').onclick=()=>picked(true);
}

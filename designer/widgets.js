import {normaliseMatchCard, latestCardMatch, matchParts, drawMatchParts, matchPartNames} from './match-card.js';
import { setupWidgetEditor } from './widget-editor.js';
import {candyDisplayTotal} from './candy.js';
import {visibleMatches} from './match-feed.js';
import {overlayKey,bindMatchOverlays} from './match-overlay.js';

// Sizes and positions use the same 1920 × 1080 coordinate system as the lobby.
export const widgetSpecs = {
  clock:     ['Часы',           'Время',     160, 54, 28],
  date:      ['Дата',           'Время',     248, 54, 24],
  utcClock:  ['Часы UTC',       'Время',     188, 54, 24],
  timer:     ['Таймер лобби',   'Время',     266, 54, 23],
  signature: ['Подпись',        'Текст',     388, 62, 24],
  lastFive:  ['Пять исходов',   'Статистика',350, 86, 23],
  lastRanked:['Последний матч',    'Статистика',464,102, 20],
  todayBalance:['Итоги дня',    'Статистика',410,82,22],
  todayHero:  ['Герой дня',    'Статистика',390,82,22],
  resultStreak:['Серия исходов','Статистика',320,82,22],
  week:      ['За неделю',      'Статистика',435, 93, 22],
  candies:   ['Счётчик лавки',  'Статистика',320, 80, 23],
  patch:     ['Обновление 7.42','Переходы',  264, 60, 22],
  shop:      ['Лавка конфет',     'Переходы',  225, 60, 22]
};
export const widgetNames = Object.fromEntries(Object.entries(widgetSpecs).filter(([key])=>key!=='clock').map(([key,[title]])=>[key,title]));
export const palette = {ivory:['Светлый','#f1eee7'],copper:['Медь','#e5b58b'],ice:['Лёд','#b4deea']};
const spots = {clock:[1310,940],date:[1250,874],timer:[1232,810],signature:[1090,732],
  todayBalance:[480,662],todayHero:[920,565],resultStreak:[931,463],utcClock:[1024,940],lastFive:[457,140],lastRanked:[937,240],week:[457,354],candies:[457,453],patch:[457,572],shop:[741,572]};
const sceneKeys = ['normal','win','loss'];
const limit = (x,min,max)=>Math.min(max,Math.max(min,x));
function finite(value,fallback){return typeof value==='number'&&Number.isFinite(value)?value:fallback}
function cleanText(value,max){return String(value??'').replace(/[\x00-\x1f\x7f]/g,' ').slice(0,max)}
function cleanLayout(raw,key){
  if(!raw||typeof raw!=='object')return {};
  const out={};
  for(const key of ['x','y','scale']){
    if(Number.isFinite(raw[key]))out[key]=limit(raw[key],key==='scale'?0.4:0,key==='x'?1920:key==='y'?1080:1.8);
  }
  if(typeof raw.visible==='boolean')out.visible=raw.visible;
  if(Object.hasOwn(palette,raw.colour))out.colour=raw.colour;
  if(key==='lastRanked'&&raw.card)out.card=normaliseMatchCard(raw.card);
  return out;
}
export function widgetConfig(settings) {
  const s=settings.widgets||{}, layouts={};
  for(const scene of sceneKeys){
    for(const key of Object.keys(widgetSpecs)){
      const overrides=cleanLayout(s.layouts?.[scene]?.[key],key);
      if(Object.keys(overrides).length)(layouts[scene]??={})[key]=overrides;
    }
  }
  const config={clock:!!settings.clock,text:cleanText(s.text??'Моё лобби',40),longDate:!!s.longDate,
    colour:Object.hasOwn(palette,s.colour)?s.colour:'ivory',position:['right','center','top'].includes(s.position)?s.position:'right',layouts};
  for(const scene of sceneKeys){
    const labels=s.labels?.[scene];if(!labels||typeof labels!=='object')continue;
    (config.labels??={})[scene]={text:cleanText(labels.text??config.text,40),longDate:!!(labels.longDate??config.longDate)};
  }
  for(const key of Object.keys(widgetNames))config[key]=!!s[key];
  return config;
}
export const widgetColour = key=>(palette[key]||palette.ivory)[1];
export function arrangement(config,scene,key){
  const raw=config.layouts?.[scene]?.[key]||{}, [, ,width,height,font]=widgetSpecs[key];
  const card=key==='lastRanked'?normaliseMatchCard(raw.card):null;
  const scale=limit(finite(raw.scale,1),0.4,1.8),w=Math.round((card?.width??width)*scale),h=Math.round((card?.height??height)*scale);
  let [sx,sy]=spots[key];
  // Old projects chose a single global anchor. Keep that anchor until a card is moved.
  if(config.position==='center'||config.position==='top'){
    sx=(1920-w)/2;
    if(config.position==='top')sy=90+(940-sy);
  }
  return {x:Math.round(limit(finite(raw.x,sx),0,1920-w)),y:Math.round(limit(finite(raw.y,sy),0,1080-h)),
    ...(card?{card}:{}),scale,w,h,font:Math.round(font*scale),colour:raw.colour||config.colour,visible:raw.visible!==false};
}
// A clean Dota lobby has none of the Studio widgets. Keep the global switch for other scenes.
export function resetWidgetLayout(settings,scene,key){
  const base=arrangement(widgetConfig({}),'normal',key),w=settings.widgets??={};
  const table=w.layouts??={},row=table[scene]??={};
  row[key]={x:base.x,y:base.y,scale:1,colour:'ivory',visible:false};
  if(key==='signature'||key==='date'){
    const labels=w.labels??={},old=labels[scene]||{};
    labels[scene]={text:old.text??w.text??'Моё лобби',longDate:old.longDate??w.longDate??false};
    if(key==='signature')labels[scene].text='Моё лобби';else labels[scene].longDate=false;
  }
}
const started=Date.now();
const pad=n=>String(n).padStart(2,'0');
const journalCache=new WeakMap();
const mmrDelta=match=>match.ranked&&Number.isSafeInteger(match.mmrBefore)&&Number.isSafeInteger(match.mmrAfter)?match.mmrAfter-match.mmrBefore:null;
const signed=n=>(n>0?'+':'')+n;
function countGames(n){
  const ten=n%10,hundred=n%100;
  if(ten===1&&hundred!==11)return n+' игра';
  if(ten>=2&&ten<=4&&(hundred<12||hundred>14))return n+' игры';
  return n+' игр';
}
function journal(rows,now){
  if(!Array.isArray(rows))rows=[];
  const day=now.toDateString(),saved=journalCache.get(rows);
  const timestamp=now.getTime()/1000;
  if(saved?.day===day&&saved.at<=timestamp&&timestamp<saved.until)return saved;
  const sorted=rows.filter(m=>m&&Number.isSafeInteger(m.time)&&m.time>0).sort((a,b)=>b.time-a.time);
  const ordered=sorted.filter(m=>m.time<=timestamp);
  const midnight=new Date(now.getFullYear(),now.getMonth(),now.getDate()-6).getTime()/1000;
  const tomorrow=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1).getTime()/1000;
  const week=ordered.filter(m=>m.time>=midnight&&m.time<tomorrow);
  const ranked=week.filter(m=>m.ranked),known=ranked.map(mmrDelta).filter(n=>n!==null);
  const today=ordered.filter(m=>m.time>=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime()/1000);
  const heroes=new Map();
  for(const m of today){
    const hero=cleanText(m.hero,70).trim(),key=hero.toLocaleLowerCase('ru-RU');if(!key)continue;
    const entry=heroes.get(key)||{hero,count:0};entry.count++;heroes.set(key,entry);
  }
  const leaderboard=[...heroes.values()].sort((a,b)=>b.count-a.count||a.hero.localeCompare(b.hero,'ru'));
  const leaders=leaderboard.filter(x=>x.count===leaderboard[0].count);
  let streak=0;
  for(let i=0;i<ordered.length;i++){
    const row=ordered[i];
    if(!['win','loss'].includes(row.result)||row.result!==ordered[0].result||row.time===ordered[i+1]?.time)break;
    streak++;
  }
  const out={day,at:timestamp,until:sorted.filter(m=>m.time>timestamp).at(-1)?.time??Infinity,
    today:{total:today.length,wins:today.filter(m=>m.result==='win').length,losses:today.filter(m=>m.result==='loss').length,leaders},
    streak,latest:ordered[0]?.result,last:ordered.slice(0,5),count:week.length,wins:week.filter(m=>m.result==='win').length,
    losses:week.filter(m=>m.result==='loss').length,rankedCount:ranked.length,knownCount:known.length,net:known.reduce((a,b)=>a+b,0)};
  journalCache.set(rows,out);return out;
}
function fromJournal(key,rows,now){
  const j=journal(rows,now);
  if(key==='todayBalance'){
    const {total,wins,losses}=j.today,unknown=total-wins-losses;
    return 'Сегодня · '+countGames(total)+'\nПобеды '+wins+'  /  Поражения '+losses+(unknown?'  /  ? '+unknown:'');
  }
  if(key==='todayHero'){
    const {leaders}=j.today;if(!leaders.length)return 'Герой дня\nНет записей';
    if(leaders.length===1)return 'Герой дня · '+countGames(leaders[0].count)+'\n'+leaders[0].hero;
    return 'Герой дня · поровну\n'+leaders.slice(0,2).map(r=>r.hero).join(' · ')+(leaders.length>2?'  +'+(leaders.length-2):'');
  }
  if(key==='resultStreak')return 'Серия исходов\n'+(j.streak?(j.latest==='win'?'Победы':'Поражения')+' подряд · '+j.streak:j.last.length?'Исход не определён':'Нет записей');
  if(key==='lastFive')return 'Последние игры\n'+(j.last.map(m=>m.result==='win'?'В':m.result==='loss'?'П':'?').join('  ·  ')||'Нет записей');
  if(key==='week'){
    const rating=j.knownCount?signed(j.net)+' MMR по '+j.knownCount+' из '+j.rankedCount:'MMR —';
    return 'За 7 дней · '+countGames(j.count)+'\nПобеды '+j.wins+'  /  Поражения '+j.losses+'\n'+rating;
  }
  return '';
}
function widgetText(key,config,s,now,isExport){
  switch(key){
  case 'clock':return pad(now.getHours())+':'+pad(now.getMinutes());
  case 'utcClock':return 'UTC  '+pad(now.getUTCHours())+':'+pad(now.getUTCMinutes());
  case 'date':return now.toLocaleDateString('ru-RU',config.longDate?{day:'numeric',month:'long'}:undefined);
  case 'timer':{
    const v=Math.max(0,Math.floor((now.getTime()-started)/1000));
    return 'В лобби  '+pad(Math.floor(v/3600))+':'+pad(Math.floor(v/60)%60)+':'+pad(v%60);
  }
  case 'signature':return config.text.trim();
  case 'patch':return 'Обновление 7.42  ›';
  case 'shop':return 'Лавка конфет  ›';
  case 'candies':{
    const n=candyDisplayTotal(s,isExport);
    return 'Лавка конфет\nКруток: '+n.toLocaleString('ru-RU');
  }
  default:return fromJournal(key,isExport?s.matches:visibleMatches(s.matches),now);
  }
}
export function widgetEntries(settings,scene='normal',placing=false,isExport=false){
  const config=widgetConfig(settings),now=new Date(),entries=[];
  if(config.labels?.[scene])Object.assign(config,config.labels[scene]);
  for(const [key,[title]] of Object.entries(widgetSpecs)){
    if(!config[key])continue;
    const rect=arrangement(config,scene,key);
    if(!rect.visible)continue;
    if(rect.card){
      const row=latestCardMatch(isExport?settings.matches:visibleMatches(settings.matches),rect.card.source);

      const parts=matchParts(rect.card,row,rect.w,rect.h);
      const summary=parts.filter(p=>p.key==='hero'||p.key==='score'||p.key==='result'||p.key==='mmr').map(p=>p.text).filter(Boolean).join(' · ');
      entries.push({key,title,text:summary,...rect,matchParts:parts,longDate:config.longDate});
    }else {
      const text=widgetText(key,config,settings,now,isExport);
      if(text)entries.push({key,title,text,...rect,longDate:config.longDate});
    }
  }
  return entries;
}
export function widgetScriptConfig(entries){
  const statsAddress=globalThis.playsinMusicAddress&&entries.some(overlayKey)?globalThis.playsinMusicAddress:undefined;
  return {v:2,...(statsAddress&&{statsAddress}),items:entries.map(entry=>{
    const {key,text,longDate,matchParts}=entry;
    if(key==='date')return {key,longDate};
    if(['clock','utcClock','timer'].includes(key))return {key};
    const item={key,text};
    if(statsAddress&&overlayKey(entry))item.statsCard=overlayKey(entry);
    if(matchParts)item.parts=Object.fromEntries(matchParts.filter(p=>p.text).map(p=>[p.key,p.text]));
    return item;
  })};
}
export function patchWidgetLayout(layout,entries,writeSlot){
  const map=new Map(entries.map(e=>[e.key,e]));
  for(const key of Object.keys(widgetSpecs)){
    const e=map.get(key),button=key==='patch'||key==='shop';
    const box=e?'horizontal-align:left;vertical-align:top;x:'+e.x+'px;y:'+e.y+'px;width:'+e.w+'px;height:'+e.h+
      'px;background-color:'+(button?'#303632f5':'#161c22ee')+';border:1px solid '+(button?'#bc946b':'#68717b')+';padding:0 '+(e.card?0:Math.round(12*e.scale))+'px;':'visibility:collapse;';
    const text=e&&!e.card?'vertical-align:center;width:100%;color:'+widgetColour(e.colour)+';font-size:'+e.font+'px;text-overflow:shrink;':'visibility:collapse;';
    if(key==='lastRanked'){
      for(const id of Object.keys(matchPartNames)){
        const p=e?.matchParts.find(part=>part.key===id);
        let style='visibility:collapse;';
        if(p&&(p.text||p.resource)){
          style='horizontal-align:left;vertical-align:top;x:'+p.x+'px;y:'+p.y+'px;width:'+p.w+'px;height:'+p.h+'px;';
          if(p.resource)style+='background-image:url("s2r://'+p.resource+'");background-size:contain;background-position:center;background-repeat:no-repeat;';
          else style+='color:'+widgetColour(e.colour)+';font-size:'+p.font+'px;text-overflow:shrink;';
        }
        writeSlot(layout,'DS_MATCH_'+id+'_',512,style);
      }
    }
    writeSlot(layout,'DS_BOX_'+key+'_',448,box);
    writeSlot(layout,'DS_TEXT_'+key+'_',320,text);
  }
}
// Nodes are reconciled by key so ticking clocks do not interrupt a pointer drag.
export function paintWidgets(node,entries,editable=false){
  if(!node)return;
  node.classList.add('studio-widget-layer');node.hidden=!entries.length;
  const active=new Set();
  for(const e of entries){
    active.add(e.key);
    let card=node.querySelector('[data-widget-key="'+e.key+'"]');
    if(!card){
      card=document.createElement(editable?'button':'div');
      if(editable){card.type='button';card.ariaLabel=e.title}
      card.className='studio-widget';card.dataset.widgetKey=e.key;node.append(card);
    }
    Object.assign(card.style,{left:e.x/19.2+'%',top:e.y/10.8+'%',width:e.w/19.2+'%',height:e.h/10.8+'%',
      fontSize:e.font/19.2+'cqw',paddingInline:12*e.scale/19.2+'cqw',color:widgetColour(e.colour)});
    if(e.matchParts){card.style.padding='0';drawMatchParts(card,e)}
    else if(card.textContent!==e.text)card.textContent=e.text;
  }
  for(const n of [...node.children])if(!active.has(n.dataset.widgetKey))n.remove();
}
export function bindGameWidgets(settings,persist,refresh){
  bindMatchOverlays(()=>sceneKeys.flatMap(scene=>widgetEntries(settings,scene)),widgetColour);
  return setupWidgetEditor(settings,persist,refresh);
}

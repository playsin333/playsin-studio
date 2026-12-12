// Automatic results are device-local. Keep them out of the project, shareable
// ZIPs and the manual journal, so changing Steam accounts is reversible.
const pref='playsin.matchFeed.enabled',prefix='playsin.matchFeed.v1.';
const maxRows=512;
let active=[],scope='',cache=new WeakMap(),message='Ручной журнал';
const none=[];
export const isAutomatic=row=>active.includes(row);
export const matchFeedStatus=()=>message;
export const matchFeedScope=()=>scope;
export const statKeys=new Set(['lastFive','lastRanked','todayBalance','todayHero','resultStreak','week']);

export function combineMatches(manual,local){
  if(!local.length)return manual;
  const ids=new Set(),times=new Set();
  const key=m=>Math.floor(m.time/60)+'|'+String(m.hero).trim().toLowerCase();
  for(const row of manual){
    if(row.matchId)ids.add(row.matchId);
    else times.add(key(row));
  }
  return manual.concat(local.filter(row=>{
    if(ids.has(row.matchId)||times.has(key(row)))return false;
    ids.add(row.matchId);
    return true;
  }));
}
export function visibleMatches(rows){
  const manual=Array.isArray(rows)?rows:none;
  if(!active.length)return manual;
  if(!cache.has(manual))cache.set(manual,combineMatches(manual,active));
  return cache.get(manual);
}
export function feedRow(raw,heroes,now=Math.floor(Date.now()/1000)){
  if(!raw||typeof raw.matchId!=='string'||!/^[1-9]\d{0,19}$/.test(raw.matchId)||
     !Number.isSafeInteger(raw.time)||raw.time<1250000000||raw.time>now||
     !['win','loss'].includes(raw.result)||typeof raw.ranked!=='boolean'||
     typeof raw.score!=='string'||!/^\d{1,4} \/ \d{1,4} \/ \d{1,4}$/.test(raw.score))return null;
  const hero=heroes.get(raw.heroId);
  if(!hero)return null;
  const {matchId,time,ranked,result,score}=raw;
  return {matchId,time,ranked,result,score,items:[],hero};
}

export function bindMatchFeed(settings,onChange){
  const host=globalThis.chrome?.webview;
  if(!host)return;
  const bar=document.createElement('div');
  bar.className='journal-sync';
  bar.innerHTML='<label><input id="autoJournal" type="checkbox"> Записывать матчи из Dota</label>'+
    '<output id="autoJournalStatus" role="status"></output><button type="button" id="syncJournal">Обновить</button>'+
    '<small>Studio читает последний завершённый матч активного игрока Steam. Оставьте её в трее после игры. Более ранние матчи можно добавить вручную или из повтора.</small>';
  document.getElementById('matchJournal').prepend(bar);
  const input=bar.querySelector('input'),status=bar.querySelector('output'),sync=bar.querySelector('button');
  let choice=null,rows=[],heroes,readAt=0,enabled=false,revision=0;
  try {choice=localStorage.getItem(pref);}catch{}
  function show(text){
    if(text===message&&status.textContent===text)return;
    message=text;status.textContent=text;
    document.dispatchEvent(new Event('studio-match-status'));
  }
  function update(nextScope,next){
    scope=nextScope;active=next;cache=new WeakMap();
    onChange();
    document.dispatchEvent(new Event('studio-widgets-change'));
  }
  function start(){
    const wanted=choice===null?[...statKeys].some(k=>settings.widgets?.[k]):choice==='1';
    if(enabled===wanted&&status.textContent)return;
    enabled=input.checked=wanted;sync.disabled=!wanted;
    ++revision;readAt=0;
    if(!wanted){
      rows=[];show('Только ручные записи');
      if(scope||active.length)update('',[]);
    }else{show('Проверяем последнюю игру…');request();}
  }
  function request(){
    if(!enabled||(readAt&&Date.now()-readAt<5000))return;
    readAt=Date.now();
    host.postMessage('matchHistory');
  }
  input.onchange=()=>{
    choice=input.checked?'1':'0';
    try {localStorage.setItem(pref,choice);}catch{}
    start();
  };
  sync.onclick=()=>{readAt=0;show('Проверяем последнюю игру…');request();};
  host.addEventListener('message',async({data})=>{
    if(!enabled||data?.type!=='matchHistory')return;
    readAt=0;
    const version=++revision;
    if(!/^[a-f0-9]{24}$/.test(data.scope||'')){
      if(scope||active.length){rows=[];update('',[]);}
      show(data.state==='offline'?'Steam не запущен. Доступен ручной журнал.':'Не удалось прочитать данные Steam.');
      return;
    }
    if(scope!==data.scope){rows=[];update(data.scope,[]);}
    if(!heroes){
      try{
        const res=await fetch(new URL('./assets/abilities/heroes.json',import.meta.url));
        if(!res.ok)throw Error();
        const values=await res.json();
        if(revision!==version)return;
        heroes=new Map(values.map(h=>[h.id,h.title]));
      }catch{if(revision===version)show('Не удалось открыть каталог героев.');return;}
    }
    const key=prefix+scope;
    if(!rows.length){
      try{
        const saved=JSON.parse(localStorage.getItem(key)||'[]');
        if(Array.isArray(saved))rows=saved.slice(0,maxRows).filter(m=>feedRow(m,heroes));
      }catch{rows=[];}
    }
    const next=feedRow(data.match,heroes);
    let warning='';
    if(next&&!rows.some(m=>m.matchId===next.matchId)){
      const {matchId,time,ranked,result,score}=next;
      rows=[{matchId,time,ranked,result,score,heroId:data.match.heroId},...rows].slice(0,maxRows);
      try {localStorage.setItem(key,JSON.stringify(rows));}
      catch {warning=' Не удалось сохранить на диск.';}
    }
    if(rows.length!==active.length||rows[0]?.matchId!==active[0]?.matchId){
      update(scope,rows.map(m=>feedRow(m,heroes)).filter(Boolean));
    }
    const last=active[0],base=last?'Из Steam · '+active.length+' · '+last.hero+' · '+new Date(last.time*1000).toLocaleDateString('ru-RU'):'Steam · Пока нет сохранённых матчей';
    show(base+(data.state==='unavailable'?' · Файл игры временно недоступен.':data.match&&!next?' · Новая запись пока недоступна.':'')+warning);
  });
  document.addEventListener('studio-widgets-change',start);
  window.addEventListener('focus',request);
  setInterval(request,15000);
  start();
}

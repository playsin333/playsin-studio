export const maxRolls = 999999999;
export const validDate = n => Number.isSafeInteger(n) && n > 0 && n <= 8640000000000000;
export const validNames = names => Array.isArray(names) && names.length <= 20 && names.every(s => typeof s === 'string' && s.trim() && s.length <= 160);

export function candySessions(settings) {
  return Object.entries(settings.sessions || {}).map(([start, row]) => ({
    start:Number(start), rolls:row.rolls, dates:[...new Set(row.dates || [])].filter(validDate).sort((a,b)=>b-a), names:row.names || {}
  })).filter(row=>validDate(row.start)).sort((a,b)=>b.start-a.start);
}
export function candyTotal(prior, sessions) {
  return Object.values(sessions || {}).reduce((n, row)=>n+row.rolls, prior || 0);
}

// The worker already includes the seed and imported sessions. The current
// Steam count is a second view of those rolls, not a second balance to add.
let counter={state:'offline',total:0};
export function candyDisplayTotal(settings,exporting=false) {
  const imported=candyTotal(settings.prior,settings.sessions);
  return exporting?imported:Math.max(imported,counter.total);
}
export function candyStatusText(settings) {
  if(!settings.candy)return 'Счётчик в игре выключен. Включите «Лавку конфет» и примените проект.';
  if(counter.state==='offline')return 'Для синхронизации войдите в Steam и примените проект.';
  if(counter.state==='error')return 'Не удалось прочитать историю замен. Показаны данные проекта.';
  return 'Счётчик текущего аккаунта Steam · '+counter.total.toLocaleString('ru-RU')+'. Совпадающие замены учитываются один раз.';
}
export function watchCandy(settings) {
  const bridge=globalThis.chrome?.webview;
  if(!bridge)return;
  let nextCheck=0;
  function refresh(){
    if(Date.now()>=nextCheck && !document.hidden && (settings.candy||settings.widgets?.candies||document.getElementById('preview')?.dataset.module==='candy')){
      nextCheck=Date.now()+1500;
      bridge.postMessage('candyStatus');
    }
  }
  bridge.addEventListener('message',({data})=>{
    if(data?.type!=='candyStatus')return;
    const total=data.state==='ready'&&Number.isInteger(data.total)&&data.total>=0&&data.total<=maxRolls?data.total:0;
    if(total===counter.total&&data.state===counter.state)return;
    counter={state:data.state,total};
    document.dispatchEvent(new Event('studio-candy-change'));
    document.dispatchEvent(new Event('studio-widgets-change'));
  });
  document.addEventListener('visibilitychange',refresh);
  document.addEventListener('studio-preview-refresh',refresh);
  refresh();
  setInterval(refresh,5000);
}

function snapshot(line) {
  const marker = 'AncientCandyV1 ';
  const position = line.indexOf(marker);
  if(position < 0) return;
  const start = line.indexOf('{', position + marker.length);
  if(start < 0) return;
  let quoted=false, escaped=false, depth=0;
  for(let i=start;i<line.length;i++){
    const c=line[i];
    if(quoted){
      if(escaped)escaped=false;
      else if(c==='\\')escaped=true;
      else if(c==='"')quoted=false;
    }else if(c==='"')quoted=true;
    else if(c==='{')depth++;
    else if(c==='}'&&--depth===0){
      try{return JSON.parse(line.slice(start,i+1))}catch{return}
    }
  }
}

export async function readCandyLog(file, existing) {
  if(file.size > 128*1024*1024) throw Error('Журнал больше 128 МиБ.');
  const sessions=structuredClone(existing || {});
  let found=0, changed=false;
  function take(line){
    const v=snapshot(line);
    if(!v||!validDate(v.start)||!Number.isSafeInteger(v.rolls)||v.rolls<0||v.rolls>maxRolls)return;
    found++;
    let row=sessions[v.start];
    if(!row){row=sessions[v.start]={rolls:0,dates:[]};changed=true}
    if(v.rolls>row.rolls){row.rolls=v.rolls;changed=true}
    // The first observation can be stamped just before the session starts. An older seed belongs to its original session.
    if(!validDate(v.last)||v.last<v.start-1000)return;
    if(!row.dates.includes(v.last)){row.dates.push(v.last);changed=true}
    const offers = v.lastOffers || v.offers;
    if(validNames(offers)&&offers.length){
      const before=row.names?.[v.last]||[];
      const keys=new Set(before.map(n=>n.toLocaleLowerCase('ru-RU'))),merged=[...before];
      for(const name of offers){const label=name.trim(),key=label.toLocaleLowerCase('ru-RU');if(!keys.has(key)&&merged.length<20){keys.add(key);merged.push(label)}}
      if(merged.length!==before.length){(row.names??={})[v.last]=merged;changed=true}
    }
  }
  let tail='',skip=false;
  const reader=file.stream().pipeThrough(new TextDecoderStream()).getReader();
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done){if(!skip)take(tail);break}
      const parts=value.split('\n');
      for(let i=0;i<parts.length;i++){
        if(!skip){tail+=parts[i];if(tail.length>65536){tail='';skip=true}}
        if(i===parts.length-1)break;
        if(!skip)take(tail);
        tail='';skip=false;
      }
    }
  }finally{reader.releaseLock()}
  return {sessions,found,changed};
}

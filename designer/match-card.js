// Positions inside a card are fractions of its own width and height.
export const matchPartNames={portrait:'Портрет',hero:'Герой',result:'Исход',score:'Счёт',mmr:'Δ MMR',
  item1:'Предмет 1',item2:'Предмет 2',item3:'Предмет 3',item4:'Предмет 4',item5:'Предмет 5',item6:'Предмет 6'};
export const matchPresets={strip:'Горизонтально',orbit:'Вокруг героя',column:'В две колонки'};
const box=(x,y,w,h)=>({x,y,w,h});
const sizes={strip:[488,200],orbit:[438,340],column:[480,250]};
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const bounded=(v,old,min,max)=>typeof v==='number'&&Number.isFinite(v)?clamp(v,min,max):old;
export function presetCard(name='strip',source='all'){
  if(!Object.hasOwn(sizes,name))name='strip';
  const [width,height]=sizes[name];
  let parts,items;
  if(name==='orbit'){
    parts={portrait:box(.29,.32,.42,.32),hero:box(.18,.04,.64,.11),result:box(.04,.84,.30,.10),score:box(.36,.84,.32,.10),mmr:box(.70,.84,.26,.10)};
    items=[[.25,.17],[.55,.17],[.755,.415],[.55,.655],[.25,.655],[.045,.415]].map(([x,y])=>box(x,y,.20,.15));
  }else if(name==='column'){
    parts={portrait:box(.04,.08,.43,.49),hero:box(.04,.61,.43,.14),result:box(.04,.78,.43,.13),score:box(.53,.65,.43,.12),mmr:box(.53,.80,.43,.12)};
    items=Array.from({length:6},(_,i)=>box(.53+(i%3)*.147,.11+Math.floor(i/3)*.24,.135,.19));
  }else{
    parts={portrait:box(.035,.075,.31,.49),hero:box(.38,.07,.58,.17),result:box(.38,.26,.29,.15),score:box(.38,.44,.33,.15),mmr:box(.69,.26,.28,.15)};
    items=Array.from({length:6},(_,i)=>box(.035+i*.156,.65,.14,.29));
  }
  items.forEach((p,i)=>parts['item'+(i+1)]=p);
  return {width,height,source:source==='all'?'all':'ranked',parts};
}
export function normaliseMatchCard(raw){
  const d=presetCard('strip',raw?.source);
  d.width=Math.round(bounded(raw?.width,d.width,260,820));
  d.height=Math.round(bounded(raw?.height,d.height,140,500));
  for(const key of Object.keys(d.parts)){
    const ref=d.parts[key],p=raw?.parts?.[key];
    if(!p)continue;
    const w=bounded(p.w,ref.w,.035,1),h=bounded(p.h,ref.h,.035,1);
    d.parts[key]=box(clamp(bounded(p.x,ref.x,0,1),0,1-w),clamp(bounded(p.y,ref.y,0,1),0,1-h),w,h);
  }
  return d;
}
let images={heroes:new Map(),items:new Map()},pending;
function token(value){return String(value||'').normalize('NFKC').toLowerCase().replace(/[\s_'’.:-]+/gu,'')}
function aliases(rows,hero){
  const index=new Map(),direct=new Map();
  for(const r of rows){
    if(hero?!/^[a-z0-9_]+$/.test(r.key):!r.uses?.some(s=>s.startsWith('item_')))continue;
    const resource=hero?'panorama/images/heroes/npc_dota_hero_'+r.key+'_png.vtex':r.path.replace(/_c$/,'');
    if(!/^panorama\/images\/(items|heroes)\/[a-z0-9_/.-]+\.vtex$/.test(resource))continue;
    const asset={icon:r.icon,resource,title:r.title};
    direct.set(token(r.key),asset);
    for(const name of [r.title,...r.aliases||[],...(hero?['npc_dota_hero_'+r.key]:r.uses||[])]){
      const id=token(name);
      if(id&&!index.has(id))index.set(id,asset);
      else if(id&&index.get(id)?.resource!==resource)index.set(id,null);
    }
  }
  return new Map([...index,...direct]);
}
export async function loadMatchImages(){
  if(!pending)pending=Promise.all(['abilities/heroes','items/catalog'].map(async name=>{
    const r=await fetch(new URL('./assets/'+name+'.json',import.meta.url));if(!r.ok)throw Error('Недоступен каталог изображений матча.');
    return r.json();
  })).then(([heroes,items])=>{images={heroes:aliases(heroes,true),items:aliases(items,false)}}).catch(err=>{pending=null;throw err});
  return pending;
}
export function latestCardMatch(rows,source,now=Date.now()/1000){
  let latest=null,tied=false;
  for(const row of Array.isArray(rows)?rows:[]){
    if(!row||!Number.isSafeInteger(row.time)||row.time<=0||row.time>now||typeof row.hero!=='string'||!row.hero.trim()||(source!=='all'&&row.ranked!==true))continue;
    if(!latest||row.time>latest.time){latest=row;tied=false}
    else if(row.time===latest.time&&row!==latest)tied=true;
  }
  return tied?null:latest;
}
const clean=(v,max)=>typeof v==='string'?v.replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,max):'';
export function matchParts(card,row,width=card.width,height=card.height,editing=false){
  const hero=clean(row?.hero,70),delta=row?.ranked===true&&Number.isSafeInteger(row.mmrAfter)&&Number.isSafeInteger(row.mmrBefore)?row.mmrAfter-row.mmrBefore:null;
  const content={portrait:{asset:images.heroes.get(token(hero))},hero:{text:row?hero:'Нет записи матча'},score:{text:clean(row?.score,40)},
    result:{text:row?.result==='win'?'Победа':row?.result==='loss'?'Поражение':''},mmr:{text:delta===null?'':(delta>0?'+':'')+delta+' MMR'}};
  for(let i=0;i<6;i++){
    const text=clean(row?.items?.[i],80),asset=images.items.get(token(text));
    content['item'+(i+1)]=asset?{asset}:{text};
  }
  if(!row&&!editing)return [{key:'hero',x:Math.round(width*.06),y:Math.round(height*.32),w:Math.round(width*.88),h:Math.round(height*.36),font:Math.max(12,Math.round(height*.14)),text:card.source==='all'?'Пока нет матчей':'Пока нет рейтинговых матчей',icon:'',resource:''}];
  if(!row)content.hero.text='';
  return Object.entries(card.parts).map(([key,p])=>{
    const x=Math.round(p.x*width),y=Math.round(p.y*height);
    const w=Math.max(1,Math.round((p.x+p.w)*width)-x),h=Math.max(1,Math.round((p.y+p.h)*height)-y);
    const data=content[key],font=Math.max(1,Math.min(Math.round((key==='hero'?26:key.startsWith('item')?14:21)*width/card.width),Math.floor(h*.75)));
    return {key,x,y,w,h,font,text:data.text||'',icon:data.asset?.icon||'',resource:data.asset?.resource||'',title:data.asset?.title||data.text||''};
  });
}
export function stylePart(node,p,width,height){
  Object.assign(node.style,{left:(p.x/width*100)+'%',top:(p.y/height*100)+'%',width:(p.w/width*100)+'%',height:(p.h/height*100)+'%',fontSize:(p.font/width*100)+'cqw'});
}
export function drawMatchParts(card,e){
  const state=JSON.stringify(e.matchParts);
  if(card.dataset.renderedMatch===state)return;
  card.dataset.renderedMatch=state;card.replaceChildren();card.classList.add('studio-match-card');
  for(const p of e.matchParts){
    if(!p.icon&&!p.text)continue;
    const node=document.createElement('span');node.className='match-piece';node.dataset.part=p.key;
    if(p.icon){const img=document.createElement('img');img.alt=p.title;img.src=p.icon;node.append(img)}
    else node.textContent=p.text;
    stylePart(node,p,e.w,e.h);card.append(node);
  }
}

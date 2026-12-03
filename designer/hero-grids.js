import {heroCatalog} from './abilities-pack.js';
import {listHeroGrids,getHeroGrid} from './hero-grid-catalog.js';

const heroById=new Map(heroCatalog.map(hero=>[hero.id,hero]));
const portraits=new Map();
const integer=new Intl.NumberFormat('ru');
const $=id=>document.getElementById(id);
function node(tag,className,text){
  const element=document.createElement(tag);
  if(className)element.className=className;
  if(text!==undefined)element.textContent=text;
  return element;
}

function portrait(id){
  if(portraits.has(id))return portraits.get(id);
  const source=heroById.get(id);
  if(!source)return Promise.resolve(null);
  const image=new Image();
  const ready=new Promise(resolve=>{image.onload=()=>resolve(image);image.onerror=()=>resolve(null)});
  image.src=source.icon;portraits.set(id,ready);
  return ready;
}

function validateConfig(config){
  if(!config||typeof config.config_name!=='string'||!Array.isArray(config.categories)||config.categories.length>24000)
    throw Error('В файле нет поддерживаемой раскладки героев.');
  let total=0;
  for(const group of config.categories){
    if(!group||typeof group.category_name!=='string'||!Array.isArray(group.hero_ids)||
       !group.hero_ids.every(id=>Number.isSafeInteger(id)&&id>=0)||
       !['x_position','y_position','width','height'].every(k=>Number.isFinite(group[k])&&Math.abs(group[k])<=1000000))
      throw Error('Не удалось прочитать координаты или героев одной из групп.');
    total+=group.hero_ids.length;
  }
  if(total>150000)throw Error('В раскладке слишком много ячеек для предпросмотра.');
  return config;
}

async function drawGrid(canvas,config,current=()=>true){
  const groups=config.categories;
  let left=0,top=0,right=1193,bottom=593;
  const ids=new Set();
  for(const g of groups){
    left=Math.min(left,g.x_position);top=Math.min(top,g.y_position);
    right=Math.max(right,g.x_position+Math.max(0,g.width));bottom=Math.max(bottom,g.y_position+Math.max(0,g.height));
    for(const id of g.hero_ids)ids.add(id);
  }
  const images=new Map(await Promise.all([...ids].filter(id=>heroById.has(id)).map(async id=>[id,await portrait(id)])));
  const context=canvas.getContext('2d');
  const margin=canvas.width*.014;
  const scale=Math.min((canvas.width-margin*2)/(right-left),(canvas.height-margin*2)/(bottom-top));
  context.translate((canvas.width-(right-left)*scale)/2-left*scale,(canvas.height-(bottom-top)*scale)/2-top*scale);
  context.scale(scale,scale);
  context.textBaseline='top';
  const showTitles=scale*16>=2.5;
  let slice=performance.now();
  for(const group of groups){
    if(performance.now()-slice>9){
      await new Promise(resolve=>setTimeout(resolve,0));
      if(!current())return;
      slice=performance.now();
    }
    const x=group.x_position,y=group.y_position,w=group.width,h=group.height,heroes=group.hero_ids;
    context.fillStyle='#dde2ec';context.font='16px "Segoe UI",sans-serif';
    const lines=group.category_name?group.category_name.split(/\r\n?|\n/):[];
    // Empty lines and runs of spaces place individual glyphs in workshop art.
    for(let i=0;showTitles&&i<lines.length;i++)context.fillText(lines[i],x,y+18*i);
    if(!heroes.length)continue;
    const labelHeight=lines.length?18*lines.length+3:0,space=Math.max(1,h-labelHeight);
    // Dota arranges portraits in rows within each group's saved rectangle.
    const cols=Math.min(heroes.length,Math.max(1,Math.ceil(Math.sqrt(heroes.length*Math.max(w,1)/(space*.74)))));
    const rows=Math.ceil(heroes.length/cols),tileW=Math.min(Math.max(w,1)/cols,space*.74/rows,76),tileH=tileW/.74;
    for(const [i,id] of heroes.entries()){
      const px=x+(i%cols)*tileW,py=y+labelHeight+Math.floor(i/cols)*tileH;
      const image=images.get(id);
      if(image){
        const crop=Math.min(image.naturalWidth,image.naturalHeight*.74);
        context.drawImage(image,(image.naturalWidth-crop)/2,0,crop,image.naturalHeight,px,py,tileW*.95,tileH*.95);
      }else{
        context.fillStyle='#394151';context.fillRect(px,py,tileW*.95,tileH*.95);
        if(tileW>22){context.fillStyle='#e1e6ec';context.font='12px sans-serif';context.fillText(String(id),px+2,py+2,tileW-3);}
      }
    }
  }
}

export function bindHeroGrids(){
  const nav=document.querySelector('.sections [data-page=heroGrids]'),host=window.chrome?.webview;
  const list=$('hgResults'),status=$('hgStatus'),more=$('hgMore'),query=$('hgSearch'),sort=$('hgSort');
  const dialog=$('hgDialog'),detailStatus=$('hgDetailStatus'),install=$('hgInstall'),download=$('hgExport');
  const picker=$('hgConfig'),source=$('hgSource');
  let page=0,generation=0,detailGeneration=0,timer,loaded=false,configs=[],active=null,installing=false;
  const details=new Map(),miniatures=new Map(),visible=new Set();
  let drawing=0;
  function readDetail(id){
    if(details.has(id))return details.get(id);
    const fetchDetail=getHeroGrid(id).catch(error=>{details.delete(id);throw error});
    details.set(id,fetchDetail);
    if(details.size>16)details.delete(details.keys().next().value);
    return fetchDetail;
  }
  const observer=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(isIntersecting&&!target.dataset.rendered)visible.add(target);
      else visible.delete(target);
    }
    renderVisible();
  },{root:$('featurePage')});
  function renderVisible(){
    while(drawing<2&&visible.size){
      const frame=visible.values().next().value;visible.delete(frame);
      if(!frame.isConnected||frame.dataset.rendered)continue;
      observer.unobserve(frame);frame.dataset.rendered='loading';drawing++;
      renderMiniature(frame).finally(()=>{drawing--;renderVisible()});
    }
  }
  async function renderMiniature(frame){
    try{
      const data=await readDetail(frame.dataset.id);
      if(!frame.isConnected)return;
      const canvas=node('canvas');canvas.width=480;canvas.height=240;
      await drawGrid(canvas,validateConfig(data.config),()=>frame.isConnected);
      if(!frame.isConnected)return;
      const url=canvas.toDataURL('image/webp',.84);
      miniatures.set(data.id,url);
      if(miniatures.size>72)miniatures.delete(miniatures.keys().next().value);
      showMiniature(frame,url);
    }catch{frame.textContent='Превью недоступно';frame.dataset.rendered='error'}
  }
  function showMiniature(frame,url){
    const image=node('img');image.alt='';image.src=url;frame.replaceChildren(image);frame.dataset.rendered='ready';
  }
  function emptyDetails(){
    configs=[];active=null;picker.replaceChildren();$('hgConfigLabel').hidden=true;
    $('hgPreview').replaceChildren();install.disabled=true;download.disabled=true;source.hidden=true;
    detailStatus.textContent='';
  }
  function setMeta(item){
    $('hgTitle').textContent=item.title||'Сетка героев';
    $('hgBy').textContent=[item.author,item.credit].filter((value,index,array)=>value&&array.indexOf(value)===index).join(' · ');
    let url;try{url=new URL(item.sourceUrl)}catch{}
    source.hidden=url?.origin!=='https://gridstudio.me';
    if(!source.hidden)source.href=url.href;
  }
  function selectConfig(index){
    active=configs[index];
    const area=$('hgPreview'),canvas=node('canvas');
    canvas.width=1500;canvas.height=775;canvas.setAttribute('role','img');
    canvas.setAttribute('aria-label','Расположение групп и портретов. '+active.config_name);
    area.replaceChildren(canvas);install.disabled=!host||installing;download.disabled=false;
    const unique=new Set();for(const group of active.categories)for(const id of group.hero_ids)unique.add(id);
    const heroCount=unique.size;
    detailStatus.textContent='Групп: '+integer.format(active.categories.length)+' · Героев: '+integer.format(heroCount);
    drawGrid(canvas,active,()=>canvas.isConnected).catch(()=>{if(canvas.isConnected)detailStatus.textContent='Предпросмотр не загрузился. Можно сохранить исходный JSON.'});
  }
  function showConfigs(data){
    configs=data.map(validateConfig);
    if(!configs.length)throw Error('В файле пока нет раскладок.');
    picker.replaceChildren(...configs.map((c,i)=>{const option=node('option','',c.config_name||'Раскладка '+(i+1));option.value=String(i);return option}));
    $('hgConfigLabel').hidden=configs.length<2;selectConfig(0);
  }
  async function openDetail(item){
    const token=++detailGeneration;
    emptyDetails();setMeta(item);detailStatus.textContent='Загружаем раскладку…';dialog.showModal();
    try{
      const detail=await readDetail(item.id);
      if(token!==detailGeneration||!dialog.open)return;
      setMeta(detail);showConfigs(detail.configs?.length?detail.configs:[detail.config]);
    }catch(error){if(token===detailGeneration)detailStatus.textContent=error.message}
  }
  function card(item){
    const button=node('button','hg-card');button.type='button';
    const head=node('div','hg-card-head'),name=node('strong','',item.title),arrow=node('span','hg-arrow','›');
    const frame=node('span','hg-thumb');frame.dataset.id=item.id;frame.setAttribute('aria-hidden','true');
    head.append(name,arrow);button.append(frame,head);
    if(miniatures.has(item.id))showMiniature(frame,miniatures.get(item.id));
    else observer.observe(frame);
    button.append(node('span','hg-author',item.author||'Автор не указан'));
    const stats=item.stats||{},tags=Array.isArray(item.tags)?item.tags.filter(t=>typeof t==='string').slice(0,2):[];
    if(tags.length)button.append(node('span','hg-tags',tags.join(' · ')));
    const info=[Number.isFinite(stats.heroes)?'Героев: '+integer.format(stats.heroes):'',Number.isFinite(item.downloads)?'Скачиваний: '+integer.format(item.downloads):''].filter(Boolean);
    button.append(node('small','hg-counts',info.join('  ·  ')));
    button.onclick=()=>openDetail(item);return button;
  }
  async function load(reset){
    const token=++generation;
    const target=reset?0:page+1;
    if(reset){observer.disconnect();visible.clear();list.replaceChildren()}
    more.disabled=true;if(reset)more.hidden=true;
    status.textContent='Загружаем сетки…';
    try{
      const result=await listHeroGrids({page:target,query:query.value.trim(),sort:sort.value});
      if(token!==generation)return;
      list.append(...result.items.map(card));page=target;loaded=true;
      status.textContent=list.children.length?'Показано '+integer.format(list.children.length)+(Number.isFinite(result.total)?' из '+integer.format(result.total):''):'По этому запросу сеток нет.';
      more.hidden=!result.hasMore;more.textContent='Показать ещё';
    }catch(error){
      if(token!==generation)return;
      status.textContent=error.message;more.hidden=false;more.textContent='Повторить загрузку';
    }finally{if(token===generation)more.disabled=false}
  }
  nav.addEventListener('click',()=>{if(!loaded&&!more.disabled)load(true)});
  query.oninput=()=>{clearTimeout(timer);++generation;more.disabled=true;timer=setTimeout(()=>load(true),300)};
  sort.onchange=()=>{clearTimeout(timer);load(true)};
  more.onclick=()=>load(!list.children.length);
  picker.onchange=()=>selectConfig(Number(picker.value));
  $('hgClose').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{++detailGeneration});
  $('hgImport').onclick=()=>$('hgFile').click();
  $('hgFile').onchange=async event=>{
    const file=event.target.files[0];event.target.value='';if(!file)return;
    try{
      if(file.size>12*1024*1024)throw Error('Выберите JSON до 12 МиБ.');
      const data=JSON.parse((await file.text()).replace(/^\uFEFF/,'')),rows=data.configs??[data];
      if(!Array.isArray(rows)||rows.length>256)throw Error('Не удалось прочитать список раскладок.');
      emptyDetails();setMeta({title:file.name,author:'Локальный файл'});showConfigs(rows);dialog.showModal();
    }catch(error){status.textContent=error instanceof SyntaxError?'Файл не является JSON.':error.message}
  };
  download.onclick=()=>{
    if(!active)return;
    const blob=new Blob([JSON.stringify({version:3,configs:[active]},null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;
    link.download=(active.config_name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').trim().slice(0,75)||'hero-grid')+'.json';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  };
  install.onclick=()=>{
    if(!active||!host||installing)return;
    installing=true;install.disabled=true;detailStatus.textContent='Выберите профиль в окне установки.';
    try{host.postMessage('heroGridInstall:'+JSON.stringify({config:active}))}
    catch{installing=false;install.disabled=false;detailStatus.textContent='Не удалось открыть установку.'}
  };
  host?.addEventListener('message',event=>{
    if(event.data?.type!=='heroGridInstalled')return;
    installing=false;install.disabled=!active;
    detailStatus.textContent=event.data.message||'Операция завершена.';
    if(!dialog.open)status.textContent=detailStatus.textContent;
  });
}

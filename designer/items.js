import {itemCatalog} from './items-pack.js';
import {menuSlot,menuBlock,modsLink} from './mod-links.js';

const byKey=new Map(itemCatalog.map(item=>[item.key,item]));
const searchKey=text=>text.toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/[_-]/g,' ');
const aliases={
  branches:'веточка веточки ветку ветка branch iron branch',blink:'блинк блинкдаггер даггер',black_king_bar:'бкб bkb',tpscroll:'тп телепорт tp',
  ultimate_scepter:'аганим aghs',aghanims_shard:'шард',magic_wand:'стики ванд',
  power_treads:'пт птшки',phase_boots:'фейзы',boots:'сапог ботинок',manta:'манта',
  force_staff:'форс',ward_observer:'обс вард',ward_sentry:'сентри',hand_of_midas:'мидас',
  boots_of_travel:'тревела',greater_crit:'криты даедалус',ultimate_orb:'орб',sphere:'линка',
  butterfly:'бабочка',heart:'тараска',travel_boots:'тревела',town_portal_scroll:'тп телепорт'
};
const letters={а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya'};
export const latin=text=>text.replace(/[а-я]/g,letter=>letters[letter]);
const frequent=['branches','blink','boots','tpscroll','black_king_bar','magic_wand','power_treads','phase_boots','aghanims_shard','ultimate_scepter','manta','force_staff','ward_observer'];
const priority=key=>frequent.includes(key)?frequent.indexOf(key):frequent.length;
const shopNames={consumables:'Consumables',attributes:'Attributes',weapons_armor:'Equipment',misc:'Miscellaneous',basics:'Accessories',support:'Support',magics:'Magical',defense:'Armor',weapons:'Weapons',artifacts:'Armaments',secretshop:'Secret Shop'};
const category=item=>item.pool==='neutral'?'Tier '+item.tier:shopNames[item.shopCategory]||'Архив проекта';
const ordered=itemCatalog.slice().sort((a,b)=>priority(a.key)-priority(b.key)||(a.tier||0)-(b.tier||0)||a.title.localeCompare(b.title,'en'));
const searchable=ordered.map(item=>{
  const names=[item.title,item.key,...(item.aliases||[]),...(item.uses||[]),aliases[item.key]||''];
  const words=names.map(searchKey);
  return {item,search:words.concat(words.map(word=>latin(word).replace(/\s/g,''))).join(' ')};
});
const pageSize=60;
const $=id=>document.getElementById(id);

export function readItemIcons(storage){
  return storage('readonly',s=>s.get('itemIcons')).then(value=>value||{});
}

export async function cropPhoto(file,item){
  if(!file||!['image/jpeg','image/png','image/webp','image/gif','image/bmp','image/avif'].includes(file.type))throw Error('Выберите PNG, JPG, WebP, GIF, BMP или AVIF.');
  if(file.size>32*1024*1024)throw Error('Фотография больше 32 МБ.');
  let bitmap;
  try{bitmap=await createImageBitmap(file);}catch{throw Error('Не удалось прочитать изображение. Выберите другой файл.');}
  try{
    const canvas=document.createElement('canvas');canvas.width=item.width;canvas.height=item.height;
    const scale=Math.max(canvas.width/bitmap.width,canvas.height/bitmap.height);
    const w=bitmap.width*scale,h=bitmap.height*scale;
    const ctx=canvas.getContext('2d');ctx.imageSmoothingQuality='high';
    ctx.drawImage(bitmap,(canvas.width-w)/2,(canvas.height-h)/2,w,h);
    const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!png)throw Error('Не удалось подготовить иконку.');
    return png;
  }finally{bitmap.close();}
}

export async function bindItems(storage){
  let icons=await readItemIcons(storage),selected='branches',pool='shop';
  let limit=pageSize,busy=false,previous=null,comparing=false;
  const urls=new Map();
  const native=window.chrome?.webview,install=$('installItems'),manage=modsLink(install);
  let pendingToken=null,reason='';
  install.hidden=!native;
  function iconUrl(item){
    if(!icons[item.key])return item.icon;
    if(!urls.has(item.key))urls.set(item.key,URL.createObjectURL(icons[item.key]));
    return urls.get(item.key);
  }
  function say(message){$('itemStatus').textContent=message;}
  function count(){return Object.keys(icons).length}
  const signal=()=>document.dispatchEvent(new CustomEvent('studio-items-change',{detail:{count:count()}}));
  function showPhoto(){
    const item=byKey.get(selected);if(!item)return;
    const url=comparing?item.icon:iconUrl(item);
    $('itemPhotoPreview').src=url;$('inventoryIcon').src=url;
    $('itemCompare').setAttribute('aria-pressed',String(comparing));
  }
  function drawInstall(){
    $('buildItems').disabled=busy||!count();
    install.disabled=!native||busy||!count()||!!pendingToken||!!reason;
    install.title=reason;
  }
  function drawDetails(){
    drawInstall();
    const item=byKey.get(selected);if(!item)return;
    $('itemName').textContent=item.title;
    $('itemAliases').textContent=category(item)+(Number.isFinite(item.cost)?' · '+item.cost+' gold':'');
    $('itemAliases').hidden=false;
    const shared=item.uses||[];
    $('itemShared').textContent=item.scope||(shared.length>1?'Эту иконку используют несколько предметов ('+shared.length+'). Замена общая.':'');
    $('itemShared').title=shared.join(', ');
    $('itemShared').hidden=!$('itemShared').textContent;
    $('itemDimensions').textContent=item.width+' × '+item.height+' px';
    $('itemKind').textContent=icons[selected]?'Своя иконка':'Игровая иконка';
    $('changeItem').disabled=busy;$('resetItem').disabled=busy||!icons[selected];
    $('undoItem').disabled=busy||!previous;$('itemCompare').disabled=!icons[selected];
    showPhoto();
  }
  function drawList(){
    const q=searchKey($('itemSearch').value.trim()).split(/\s+/).filter(Boolean);
    const only=$('modifiedItems').checked,group=$('itemGroup').value;
    const candidates=searchable.filter(({item})=>only?Object.hasOwn(icons,item.key):item.pool===pool);
    const rows=candidates.filter(({item,search})=>(!group||category(item)===group)&&q.every(term=>search.includes(term)||search.includes(latin(term))));
    if(!rows.some(({item})=>item.key===selected)){selected=rows[0]?.item.key;comparing=false;}
    $('itemEdit').hidden=!selected;
    $('emptyItemUndo').hidden=!!selected||!previous;
    const grid=$('itemGrid'),fragment=document.createDocumentFragment();
    for(const {item} of rows.slice(0,limit)){
      const button=document.createElement('button');button.type='button';button.className='item-choice';button.dataset.item=item.key;
      button.setAttribute('aria-pressed',String(selected===item.key));
      const img=new Image();img.src=iconUrl(item);img.alt='';img.loading='lazy';img.decoding='async';
      const name=document.createElement('span');name.textContent=item.title;button.append(img,name);
      button.title=item.title+(icons[item.key]?' · своя иконка':'');button.classList.toggle('custom-item',!!icons[item.key]);
      button.onclick=()=>{
        if(busy)return;
        grid.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
        selected=item.key;comparing=false;button.setAttribute('aria-pressed','true');say('');drawDetails();
        if(matchMedia('(max-width:670px)').matches)$('itemEdit').scrollIntoView({block:'start'});
      };
      fragment.append(button);
    }
    grid.replaceChildren(fragment);
    $('itemCount').textContent=(!q.length&&!group?'Всего '+candidates.length:'Найдено '+rows.length+' из '+candidates.length)+' · изменено '+count();
    $('itemMore').hidden=rows.length<=limit;
    $('itemMore').textContent='Показать ещё '+Math.min(pageSize,Math.max(0,rows.length-limit));
    $('itemListEmpty').hidden=!!rows.length;
    drawDetails();
  }
  async function write(key,blob,undo=false){
    const next={...icons},before=icons[key]||null;
    if(blob)next[key]=blob;else delete next[key];
    await storage('readwrite',s=>s.put(next,'itemIcons'));
    if(urls.has(key)){URL.revokeObjectURL(urls.get(key));urls.delete(key);}
    previous=undo?null:{key,blob:before};icons=next;selected=key;comparing=false;
    drawList();signal();
  }
  async function run(fn){
    if(busy)return;busy=true;drawDetails();
    try{await fn();}catch(error){say(error.message||'Не удалось сохранить иконку.');}
    finally{busy=false;drawDetails();}
  }
  function listGroups(){
    const only=$('modifiedItems').checked;
    const groups=only?[...new Set(ordered.filter(item=>icons[item.key]).map(category))]:pool==='shop'?Object.values(shopNames):[1,2,3,4].map(t=>'Tier '+t);
    $('itemGroup').replaceChildren(new Option('Все группы',''),...groups.map(g=>new Option(g,g)));
    for(const [id,key] of [['shopItems','shop'],['neutralItems','neutral']])$(id).setAttribute('aria-pressed',String(!only&&pool===key));
  }
  function refilter(){limit=pageSize;drawList();}
  for(const [id,key] of [['shopItems','shop'],['neutralItems','neutral']])$(id).onclick=()=>{
    pool=key;$('modifiedItems').checked=false;listGroups();refilter();
  };
  $('modifiedItems').onchange=()=>{listGroups();refilter();};
  $('itemGroup').onchange=refilter;$('itemSearch').oninput=refilter;
  $('emptyItemUndo').onclick=()=>$('undoItem').onclick();
  listGroups();
  $('itemMore').onclick=()=>{limit+=pageSize;drawList();};
  $('changeItem').onclick=()=>$('itemPhoto').click();
  const replace=file=>run(async()=>{
    const key=selected;
    const image=await cropPhoto(file,byKey.get(key));await write(key,image);say('Иконка сохранена в проекте.');
  });
  $('itemPhoto').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)replace(file);};
  $('itemEdit').ondragover=e=>e.preventDefault();
  $('itemEdit').ondrop=e=>{e.preventDefault();if(e.dataTransfer.files[0])replace(e.dataTransfer.files[0]);};
  $('resetItem').onclick=()=>run(async()=>{await write(selected,null);say('В проект возвращена игровая иконка.');});
  $('undoItem').onclick=()=>run(async()=>{const last=previous;if(last){await write(last.key,last.blob,true);say('Последнее изменение отменено.');}});
  const compare=on=>{comparing=on;showPhoto();};
  $('itemCompare').onpointerdown=e=>{if(e.button===0){e.target.setPointerCapture(e.pointerId);compare(true);}};
  $('itemCompare').onlostpointercapture=()=>compare(false);
  $('itemCompare').onkeydown=e=>{if([' ','Enter'].includes(e.key)){e.preventDefault();compare(true);}};
  $('itemCompare').onkeyup=$('itemCompare').onblur=()=>compare(false);
  function build(installToken){
    return new Promise((resolve,reject)=>document.dispatchEvent(new CustomEvent('studio-items-export',{detail:{resolve,reject,installToken}})));
  }
  $('buildItems').onclick=()=>run(async()=>{
    say('Собираем иконки…');await build(null);
    say('ZIP подготовлен. Примените его в настройках при закрытой Dota.');
  });
  install.onclick=()=>{
    if(install.disabled||reason)return;
    return run(async()=>{
      pendingToken=crypto.randomUUID();
      say('Подготавливаем установку…');
      try{
        await build(pendingToken);
        if(pendingToken)say('Подтвердите установку в окне Playsin Studio.');
      }catch(error){pendingToken=null;throw error;}
    });
  };
  native?.addEventListener('message',event=>{
    const reply=event.data;
    if(reply?.type==='installStatus'){
      const slot=menuSlot(reply);
      reason=menuBlock(reply.state,slot);
      manage.hidden=slot!=='disabled';
      drawInstall();return;
    }
    if(reply?.type!=='itemInstall'||!pendingToken||reply.token!==pendingToken)return;
    pendingToken=null;say(reply.message);drawDetails();
  });
  const refreshInstall=()=>native?.postMessage('statusInstall');
  document.querySelector('.sections [data-page=items]')?.addEventListener('click',refreshInstall);
  refreshInstall();
  $('itemComposition').onclick=()=>{document.querySelector('.sections [data-page=features]').click();$('export').focus();$('export').scrollIntoView({block:'center'});};
  document.addEventListener('studio-select-item',event=>{
    const item=byKey.get(event.detail?.key);
    if(!item)return;
    pool=item.pool==='neutral'?'neutral':'shop';
    $('modifiedItems').checked=item.pool==='legacy';
    $('itemSearch').value=item.title;
    listGroups();selected=item.key;refilter();
  });
  drawList();drawDetails();signal();
}

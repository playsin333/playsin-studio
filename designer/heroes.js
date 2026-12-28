import {heroTextEditor} from './hero-text.js';
import {abilityByKey, heroCatalog, heroIconByKey} from './abilities-pack.js';
import {cropPhoto,latin} from './items.js';
import {abilityFramePng,assignAnimation,motionInterval,validateAbilityGif,validateGifEdit} from './ability-media.js';
import {bindAnimationEditor} from './ability-editor.js';
export {validateAbilityGif};

const $ = id => document.getElementById(id);
const searchText = value => value.toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/[_-]/g,' ');
const searchIndex = new Map(heroCatalog.map(hero => {
  const words = [hero.key,hero.title,...hero.aliases];
  for (const key of hero.abilities) {
    const row = abilityByKey.get(key);
    words.push(row.title,key,...row.aliases);
  }
  const names = searchText(words.join(' '));
  return [hero.key,names + ' ' + latin(names)];
}));

export function normaliseAbilityIcons(value) {
  return Object.fromEntries(Object.entries(value || {}).filter(([key,media]) =>
    abilityByKey.has(key) && media instanceof Blob && media.type === 'image/png' && media.size > 0));
}

export async function readAbilityIcons(storage) {
  return normaliseAbilityIcons(await storage('readonly', store => store.get('abilityIcons')));
}

function normaliseGifs(value) {
  return Object.fromEntries(Object.entries(value || {}).filter(([key,media]) =>
    abilityByKey.has(key) && media instanceof Blob && media.type === 'image/gif' && media.size > 0));
}

export async function readAbilityGifs(storage) {
  return normaliseGifs(await storage('readonly', store => store.get('abilityGifs')));
}

async function abilityMediaTransaction(storage, edit) {
  let media, error;
  await storage(edit ? 'readwrite' : 'readonly',store => {
    const iconReq = store.get('abilityIcons'), gifReq = store.get('abilityGifs');
    const editsReq = store.get('abilityGifEdits'),flags = store.get('abilityAnimations');
    flags.onsuccess = () => {
      const icons = normaliseAbilityIcons(iconReq.result), gifs = normaliseGifs(gifReq.result);
      const animations = Object.fromEntries(Object.entries(flags.result || {}).filter(([key,on]) => on === true && icons[key] && gifs[key]));
      const edits = Object.fromEntries(Object.entries(editsReq.result||{}).filter(([key])=>icons[key]&&gifs[key]));
      media = {icons,gifs,animations,edits};
      if (!edit) return;
      try { edit(media); } catch (e) { error = e; return; }
      store.put(icons,'abilityIcons');
      store.put(gifs,'abilityGifs');
      store.put(edits,'abilityGifEdits');
      store.put(animations,'abilityAnimations');
    };
    return flags;
  });
  if (error) throw error;
  return media;
}

export function readAbilityMedia(storage) {
  return abilityMediaTransaction(storage);
}

function choice(key,title,url,active) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.key = key;
  button.setAttribute('aria-pressed',String(active));
  const image = new Image();
  image.alt = ''; image.src = url; image.loading = 'lazy'; image.decoding = 'async';
  const name = document.createElement('span');
  name.textContent = title;
  button.append(image,name);
  return button;
}

export async function bindHeroes(storage,settings,persist) {
  const scope=$('abilityScope');
  scope.value=settings.personalAbilityIcons===true?'own':'all';
  scope.onchange=async()=>{
    const previous=settings.personalAbilityIcons;
    if(scope.value==='own' && Object.keys(icons).some(k=>abilityByKey.get(k)?.cosmetic)){scope.value='all';say('Сначала верните отдельные иконки предметов или поставьте нужную на обычную способность.');return}
    scope.disabled=true;
    try{
      settings.personalAbilityIcons=scope.value==='own';
      if(!await persist()){settings.personalAbilityIcons=previous;scope.value=previous?'own':'all';}
      details();
    }finally{scope.disabled=false;}
  };
  const cosmeticResponse=await fetch(new URL('./assets/abilities/cosmetics.json',import.meta.url));
  const cosmetics=await cosmeticResponse.json();
  let {icons,gifs,animations,edits} = await readAbilityMedia(storage);
  const animationEditor=bindAnimationEditor({save:saveEdit,toggle:toggleAnimation});
  let selectedHero = heroCatalog.find(hero => hero.key === 'invoker') || heroCatalog[0];
  let selectedKey = selectedHero.abilities[0], busy = false;
  const heroUrls=new Map();
  let thumbnails=await storage('readonly',s=>s.get('heroIcons'))||{}, lastIcon=null;
  function thumbnail(hero){
    if(!thumbnails[hero.key])return hero.icon;
    if(!heroUrls.has(hero.key))heroUrls.set(hero.key,URL.createObjectURL(thumbnails[hero.key]));
    return heroUrls.get(hero.key);
  }
  function showThumbnail(){
    const hero=selectedHero;
    $('heroIconTitle').textContent=hero.title+' · Иконка героя';
    $('stockHeroIcon').src=hero.icon;
    $('chosenHeroIcon').src=thumbnail(hero);
    $('resetHeroIcon').disabled=busy||!thumbnails[hero.key];
    $('undoHeroIcon').disabled=busy||lastIcon?.key!==hero.key;
    $('chooseHeroIcon').disabled=$('closeHeroIcon').disabled=busy;
  }
  async function changeThumbnail(media,undo=false){
    if(busy)return;
    const key=selectedHero.key,previous=thumbnails[key];
    busy=true;showThumbnail();
    try{
      const image=undo?lastIcon.image:media?await cropPhoto(media,heroIconByKey.get(key)):null;
      const next={...thumbnails};
      if(image)next[key]=image;else delete next[key];
      await storage('readwrite',s=>s.put(next,'heroIcons'));
      thumbnails=next;lastIcon=undo?null:{key,image:previous};
      if(heroUrls.has(key)){URL.revokeObjectURL(heroUrls.get(key));heroUrls.delete(key)}
      $('heroIconStatus').textContent=image?'Иконка добавлена в проект.':'Восстановлен оригинал.';
      signal();
    }catch(error){$('heroIconStatus').textContent=error.message}
    finally{busy=false;showThumbnail();if($('heroIconDialog').open&&!thumbnails[key])$('changedHeroes').checked=false;draw()}
  }
  $('heroIconEdit').onclick=()=>{
    if(busy)return;
    showThumbnail();$('heroIconStatus').textContent='';$('heroIconDialog').showModal();
  };
  $('closeHeroIcon').onclick=()=>$('heroIconDialog').close();
  $('heroIconDialog').oncancel=e=>{if(busy)e.preventDefault()};
  $('chooseHeroIcon').onclick=()=>$('heroIconPicker').click();
  $('heroIconPicker').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)changeThumbnail(file)};
  $('resetHeroIcon').onclick=()=>changeThumbnail(null);
  $('undoHeroIcon').onclick=()=>changeThumbnail(null,true);
  $('heroIconDialog').ondragover=e=>e.preventDefault();
  $('heroIconDialog').ondrop=e=>{e.preventDefault();if(e.dataTransfer.files[0])changeThumbnail(e.dataTransfer.files[0])};
  window.addEventListener('pagehide',()=>{for(const u of heroUrls.values())URL.revokeObjectURL(u);heroUrls.clear()});
  const urls = new Map();
  const invoked = [null,null];
  let editingSlot = null, pendingKey = null, returnFocus = null;
  const texts=heroTextEditor(settings,persist,()=>draw());
  let variant='',variantOwner='',gearOwner='';
  function attached(hero,key){return cosmetics.bindings[hero.key]?.[key]||[]}
  const changedSpell=(hero,key)=>icons[key]||texts.changed(abilityByKey.get(key).uses)||attached(hero,key).some(v=>icons[v.key]);
  const changed=hero=>hero.abilities.filter(key=>changedSpell(hero,key)).length+(cosmetics.unbound[hero.key]||[]).filter(v=>icons[v.key]).length;
  function equipment(){
    if(gearOwner===selectedHero.key)return;gearOwner=selectedHero.key;
    const panel=$('heroEquipmentList');panel.replaceChildren();
    const rows=cosmetics.equipment[gearOwner]||[],extras=cosmetics.unbound[gearOwner]||[];
    $('heroEquipment').hidden=!rows.length&&!extras.length;
    $('heroEquipmentTitle').textContent='Личности и предметы · '+rows.length;
    function openVariant(key,itemKey){
      selectedKey=key;variantOwner=gearOwner+'/'+key;variant=itemKey;editingSlot=null;setMode(false);editor();
      $('skillVariant').scrollIntoView({block:'center'});
    }
    for(const row of rows){
      const section=document.createElement('div'),title=document.createElement('strong'),meta=document.createElement('small');
      title.textContent=row.title;
      const effects=[];
      if(row.types.some(t=>t.includes('particle')))effects.push('частицы');
      if(row.types.some(t=>t.includes('sound')))effects.push('звуки');
      if(row.types.some(t=>t.includes('activity')||t.includes('animation')))effects.push('анимация');
      meta.textContent=[row.kind,...effects].join(' · ');section.append(title,meta);
      for(const key of row.abilities)for(const v of attached(selectedHero,key).filter(v=>v.item===row.id)){
        const b=document.createElement('button');b.textContent=abilityByKey.get(key).title;b.onclick=()=>openVariant(key,v.key);section.append(b);
      }
      panel.append(section);
    }
    for(const v of extras){const b=document.createElement('button');b.textContent=v.title+' · '+v.ability;b.onclick=()=>openVariant(v.key,'');panel.append(b)}
  }
  function setMode(text){
    $('skillIconPane').hidden=text;$('skillTextPane').hidden=!text;
    $('skillIconTab').setAttribute('aria-pressed',String(!text));
    $('skillTextTab').setAttribute('aria-pressed',String(text));
  }
  $('skillIconTab').onclick=()=>setMode(false);
  $('skillTextTab').onclick=()=>setMode(true);
  function variants(){
    const owner=selectedHero.key+'/'+selectedKey;
    if(variantOwner!==owner){variantOwner=owner;variant=''}
    const select=$('skillVariant'),choices=attached(selectedHero,selectedKey);
    select.replaceChildren(new Option('Обычная иконка',''),...choices.map(v=>new Option(v.title,v.key)));
    select.value=variant;select.parentElement.hidden=!choices.length;
    $('useSkinIcon').hidden=!variant;$('useSkinIcon').disabled=busy;select.disabled=busy;
  }
  $('skillVariant').onchange=e=>{variant=e.target.value;details()};
  $('useSkinIcon').onclick=async()=>{
    if(!variant||busy)return;
    const key=selectedKey;
    try{
      const response=await fetch(abilityByKey.get(variant).icon);
      if(!response.ok)throw Error('Не удалось прочитать иконку.');
      await update(await response.blob(),key);
    }catch(error){say(error.message)}
  };
  const say = text => { $('abilityStatus').textContent = text; };
  function url(key) {
    if (!icons[key]) return abilityByKey.get(key).icon;
    if (!urls.has(key)) urls.set(key,URL.createObjectURL(icons[key]));
    return urls.get(key);
  }
  function details() {
    variants();equipment();
    const baseRow=abilityByKey.get(selectedKey);texts.show(baseRow);
    $('skillTextTab').disabled=$('skillText').hidden;
    if($('skillText').hidden)setMode(false);
    const row=abilityByKey.get(variant||selectedKey);
    $('abilityImage').src = url(row.key);
    const hasGif = !!gifs[row.key];
    $('abilityGifNote').hidden=!hasGif;
    $('abilityGifNote').textContent=animations[row.key]
      ? (settings.personalAbilityIcons?'Анимация в HUD вашего героя.':'Анимация в HUD. На других экранах будет выбранный кадр.')
      : 'В игре будет выбранный кадр GIF.';
    animationEditor.show({row,gif:gifs[row.key],edit:edits[row.key],animations,busy});
    $('abilityName').textContent = texts.title(baseRow);
    const mainSlot = selectedHero.hudSlots?.indexOf(row.key) ?? -1;
    const slotLabel = selectedHero.key !== 'invoker' && mainSlot >= 0 ? ' · слот ' + (mainSlot + 1) : '';
    $('abilityInfo').textContent = (icons[row.key] ? 'Своя иконка' : 'Игровая иконка') + ' · ' + row.width + ' × ' + row.height + slotLabel;
    $('abilityShared').hidden = row.uses.length <= 1;
    $('abilityShared').textContent = row.uses.length > 1 ? 'Общая текстура для ' + row.uses.length + ' игровых команд.' : '';
    $('abilityShared').title = row.uses.join(', ');
    $('pickSkillImage').disabled = $('changeAbility').disabled = busy || (!!row.cosmetic && settings.personalAbilityIcons);
    if(row.cosmetic&&settings.personalAbilityIcons)$('abilityInfo').textContent+=' · отдельная замена доступна в режиме для всех героев';
    $('resetAbility').disabled = busy || !icons[row.key];
  }
  function chooseFile(key,selector) {
    if (busy || !abilityByKey.has(key)) return;
    pendingKey = key; returnFocus = selector;
    $('abilityPhoto').click();
  }
  function openSlot(i) {
    editingSlot = i;
    if (invoked[i]) selectedKey = invoked[i];
    say(''); editor();
    $('invokedChoice').focus({preventScroll:true});
  }
  $('invokeD').onclick = () => openSlot(0);
  $('invokeF').onclick = () => openSlot(1);
  function slots(isInvoker) {
    const initial = [...(selectedHero.hudSlots || [])];
    const main = isInvoker ? ['invoker_quas','invoker_wex','invoker_exort',...invoked,'invoker_invoke'] : initial;
    const keys = ['Q','W','E','D','F','R'];
    const row = $('heroSlots'), nodes = [];
    $('heroSlotTitle').textContent = isInvoker ? 'Панель Invoker' : 'Основные слоты';
    $('heroSlotPreview').hidden = !main.some(Boolean);
    $('invokedPicker').hidden = !isInvoker || editingSlot === null;
    $('invokeActions').hidden = !isInvoker;
    $('invokeD').disabled = $('invokeF').disabled = busy;
    row.classList.toggle('generic-slots',!isInvoker);
    for (const [i,key] of main.entries()) {
      if (!key && !isInvoker) continue;
      const invokedSlot = isInvoker && (i === 3 || i === 4);
      const label = isInvoker ? keys[i] : 'Слот ' + (i + 1);
      const resource = abilityByKey.get(key);
      const img = key ? url(key) : 'assets/abilities/invoker_empty' + (i - 2) + '.webp';
      const b = choice(key || '',label,img,invokedSlot ? editingSlot === i - 3 : editingSlot === null && selectedKey === key);
      if (!isInvoker) {
        const name = document.createElement('span');
        name.className = 'slot-name'; name.textContent = texts.title(resource);
        b.querySelector('span').before(name);
      }
      b.dataset.slot = String(i + 1);
      b.title = label + ' · ' + (resource?.title || 'Пустая ячейка') + (key ? ' · редактировать способность' : ' · выбрать заклинание');
      b.setAttribute('aria-label',b.title);
      b.disabled = busy;
      b.onclick = () => {
        if (!key) { openSlot(i - 3); return; }
        selectedKey = key; editingSlot = null;
        say(''); editor(); $('skillCard').scrollIntoView({block:'nearest'});
      };
      nodes.push(b);
    }
    row.replaceChildren(...nodes);
    if (isInvoker && editingSlot !== null) {
      const current = invoked[editingSlot];
      $('invokedLabel').textContent = 'Ячейка ' + keys[editingSlot + 3];
      const options = [new Option('Пустая ячейка','')];
      for (const key of selectedHero.abilities.slice(4)) options.push(new Option(abilityByKey.get(key).title,key));
      $('invokedChoice').replaceChildren(...options);
      $('invokedChoice').value = current || '';
      $('invokedChoice').disabled = busy;
    }
    return new Set(main.filter(Boolean));
  }
  $('invokedChoice').onchange = e => {
    if (editingSlot === null || selectedHero.key !== 'invoker') return;
    const key = e.target.value || null;
    if (key && !selectedHero.abilities.slice(4).includes(key)) return;
    const other = 1 - editingSlot;
    if (key && invoked[other] === key) invoked[other] = invoked[editingSlot];
    invoked[editingSlot] = key;
    if (key) selectedKey = key;
    editor();
  };
  function editor() {
    $('heroPortrait').src = thumbnail(selectedHero);
    $('heroIconEdit').classList.toggle('edited',!!thumbnails[selectedHero.key]);
    $('heroName').textContent = selectedHero.title;
    $('heroAbilityCount').textContent = 'Способностей · ' + selectedHero.abilities.length + '   /   изменений · ' + (changed(selectedHero)+(thumbnails[selectedHero.key]?1:0));
    const isInvoker = selectedHero.key === 'invoker';
    const main = slots(isInvoker);
    const catalog = isInvoker ? selectedHero.abilities.slice(4) : selectedHero.abilities.filter(key => !main.has(key));
    $('heroCatalogHeading').textContent = isInvoker ? 'Вызываемые заклинания' : 'Другие способности';
    $('heroCatalogHeading').hidden = !catalog.length;
    const spells = catalog.map(key => {
      const row = abilityByKey.get(key);
      const button = choice(key,texts.title(row),url(key),key === selectedKey);
      button.title = row.title + ' · редактировать способность';
      button.classList.toggle('edited',!!icons[key]);
      button.disabled = busy;
      button.onclick = () => {
        selectedKey = key; editingSlot = null;
        say(''); editor(); $('skillCard').scrollIntoView({block:'nearest'});
      };
      return button;
    });
    $('heroSpells').replaceChildren(...spells);
    details();
  }
  function draw(matchSpell = false) {
    const terms = searchText($('heroSearch').value.trim()).split(/\s+/).filter(Boolean);
    const filtered = $('changedHeroes').checked;
    const rows = heroCatalog.filter(hero => (!filtered || changed(hero) || thumbnails[hero.key]) && terms.every(t => searchIndex.get(hero.key).includes(t) || searchIndex.get(hero.key).includes(latin(t))));
    if (rows.length && !rows.includes(selectedHero)) {
      selectedHero = rows[0]; editingSlot = null;
      selectedKey = selectedHero.abilities.find(key => filtered && changedSpell(selectedHero,key)) || selectedHero.abilities[0];
    }
    if (matchSpell && terms.length && rows.length) {
      const match = selectedHero.abilities.find(key => {
        const row = abilityByKey.get(key);
        const text = searchText([row.title,...row.aliases].join(' '));
        return terms.every(t => text.includes(t) || latin(text).includes(latin(t)));
      });
      if (match) selectedKey = match;
    }
    const nodes = rows.map(hero => {
      const button = choice(hero.key,hero.title,thumbnail(hero),hero === selectedHero);
      button.disabled = busy;
      button.onclick = () => {
        selectedHero = hero; editingSlot = null;
        selectedKey = hero.abilities.find(key => filtered && changedSpell(hero,key)) || hero.abilities[0];
        say(''); draw();
      };
      return button;
    });
    $('heroCount').textContent = 'Герои · ' + rows.length + ' из ' + heroCatalog.length;
    $('heroList').replaceChildren(...nodes);
    $('heroEmpty').hidden = rows.length !== 0;
    $('abilityEditor').hidden = rows.length === 0;
    if (rows.length) editor();
  }
  const signal = () => document.dispatchEvent(new CustomEvent('studio-abilities-change',{detail:{count:Object.keys(icons).length,heroIcons:Object.keys(thumbnails).length,animated:Object.keys(animations).length}}));
  async function update(file,key = selectedKey) {
    if (busy) return;
    busy = true;
    const row = abilityByKey.get(key);
    draw();
    try {
      const gif = file?.type === 'image/gif' ? new Blob([file],{type:'image/gif'}) : null;
      if (gif) await validateAbilityGif(gif);
      const media = gif ? await abilityFramePng(gif,row,0) : file ? await cropPhoto(file,row) : null;
      ({icons,gifs,animations,edits} = await abilityMediaTransaction(storage, next => {
        if (gif) next.gifs[key] = gif;
        else delete next.gifs[key];
        if (media) next.icons[key] = media;
        else delete next.icons[key];
        delete next.edits[key];
        delete next.animations[key];
      }));
      animationEditor.invalidate();
      for (const saved of urls.values()) URL.revokeObjectURL(saved);
      urls.clear();
      signal();
      say(row.title + (media ? ' · изображение сохранено в проекте.' : ' · возвращена игровая иконка.'));
    } catch (e) {
      say('Не удалось сохранить изменение. ' + e.message);
    } finally {
      busy = false; draw();
    }
  }
  async function saveEdit(key,edit,info){
    if(busy||!gifs[key])return;
    busy=true;
    try{
      validateGifEdit(edit,info.frames);
      if(animations[key])motionInterval(info,edit);
      const old=validateGifEdit(edits[key],info.frames);
      const png=edit.frame===old.frame?null:await abilityFramePng(gifs[key],abilityByKey.get(key),edit.frame);
      ({icons,gifs,animations,edits}=await abilityMediaTransaction(storage,next=>{
        if(!next.gifs[key])throw Error('Сначала выберите GIF.');
        if(png)next.icons[key]=png;
        if(edit.frame||edit.speed!==1)next.edits[key]=edit;
        else delete next.edits[key];
      }));
      if(png&&urls.has(key)){URL.revokeObjectURL(urls.get(key));urls.delete(key)}
      signal();say('Кадр и скорость сохранены в проекте.');
    }catch(error){say(error.message)}
    finally{busy=false;draw()}
  }
  async function toggleAnimation(key,enable,replace,info){
    if(busy)return;
    busy=true;details();
    try{
      if(enable){
        if(!info||abilityByKey.get(key)?.cosmetic)throw Error('Выберите GIF обычной способности.');
        motionInterval(info,edits[key]);
      }
      ({icons,gifs,animations,edits}=await abilityMediaTransaction(storage,next=>{
        assignAnimation(next,key,enable,replace);
      }));
      say(replace?'Анимация заменена. Обе иконки и исходные GIF сохранены.':
        enable?'Анимация будет включена в следующую сборку.':'В игровой сборке останется выбранный кадр.');
      signal();
    }catch(error){say(error.message)}
    finally{busy=false;draw()}
  }
  function restoreFocus() {
    if (returnFocus && document.body.dataset.page === 'heroes')
      document.querySelector(returnFocus)?.focus({preventScroll:true});
    returnFocus = null;
  }
  $('heroSearch').oninput = () => draw(true);
  $('changedHeroes').onchange = () => draw();
  $('pickSkillImage').onclick=()=>chooseFile(variant||selectedKey,'#pickSkillImage');
  $('changeAbility').onclick = () => chooseFile(variant||selectedKey,'#changeAbility');
  $('abilityPhoto').onchange = e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) update(file,pendingKey || selectedKey).finally(restoreFocus);
    pendingKey = null;
  };
  $('abilityPhoto').oncancel = () => { pendingKey = null; restoreFocus(); };
  $('resetAbility').onclick = () => update(null,variant||selectedKey);
  $('abilityComposition').onclick = () => {
    document.querySelector('.sections [data-page=features]').click();
    $('composition').scrollIntoView({block:'nearest'});
  };
  function revealHero() {
    if (document.body.dataset.page !== 'heroes') return;
    const list = $('heroList'), active = list.querySelector('[aria-pressed=true]');
    if (!active) return;
    const bounds = list.getBoundingClientRect(), item = active.getBoundingClientRect();
    if (item.top < bounds.top || item.bottom > bounds.bottom) list.scrollTop += item.top - bounds.top - (bounds.height - item.height) / 2;
  }
  document.querySelector('.sections [data-page=heroes]').addEventListener('click',() => requestAnimationFrame(revealHero));
  new ResizeObserver(revealHero).observe($('heroList'));
  document.addEventListener('studio-select-ability',e => {
    if (busy) return;
    const {key,heroKey} = e.detail || {};
    const owner = heroCatalog.find(hero => hero.key === heroKey && hero.abilities.includes(key))
      || heroCatalog.find(hero => hero.abilities.includes(key));
    if (!owner) return;
    selectedHero = owner; selectedKey = key; editingSlot = null;
    $('heroSearch').value = ''; $('changedHeroes').checked = false;
    say(''); draw();
    revealHero();
    if (e.detail.chooseFile) chooseFile(key,'#changeAbility');
  });
  draw(); signal();
}

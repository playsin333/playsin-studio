import {abilityByKey, heroCatalog} from './abilities-pack.js';
import {cropPhoto,latin} from './items.js';
import {validateAbilityGif} from './ability-media.js';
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
    const flags = store.get('abilityAnimations');
    flags.onsuccess = () => {
      const icons = normaliseAbilityIcons(iconReq.result), gifs = normaliseGifs(gifReq.result);
      const animations = Object.fromEntries(Object.entries(flags.result || {}).filter(([key,on]) => on === true && icons[key] && gifs[key]));
      media = {icons,gifs,animations};
      if (!edit) return;
      try { edit(media); } catch (e) { error = e; return; }
      store.put(icons,'abilityIcons');
      store.put(gifs,'abilityGifs');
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
    scope.disabled=true;
    try{
      settings.personalAbilityIcons=scope.value==='own';
      if(!await persist()){settings.personalAbilityIcons=previous;scope.value=previous?'own':'all';}
      details();
    }finally{scope.disabled=false;}
  };
  let {icons,gifs,animations} = await readAbilityMedia(storage);
  let selectedHero = heroCatalog.find(hero => hero.key === 'invoker') || heroCatalog[0];
  let selectedKey = selectedHero.abilities[0], busy = false;
  const urls = new Map();
  const invoked = [null,null];
  let editingSlot = null, pendingKey = null, returnFocus = null;
  const changed = hero => hero.abilities.filter(key => icons[key]).length;
  const say = text => { $('abilityStatus').textContent = text; };
  function url(key) {
    if (!icons[key]) return abilityByKey.get(key).icon;
    if (!urls.has(key)) urls.set(key,URL.createObjectURL(gifs[key] || icons[key]));
    return urls.get(key);
  }
  function details() {
    const row = abilityByKey.get(selectedKey);
    $('abilityImage').src = url(row.key);
    const hasGif = !!gifs[row.key];
    $('abilityGifNote').hidden = $('abilityAnimationControls').hidden = !hasGif;
    $('abilityGifNote').textContent = animations[row.key]
      ? (settings.personalAbilityIcons?'GIF появится на панели способностей вашего героя.':'Для панели способностей будет собран анимированный слой. Остальные экраны используют первый кадр.')
      : 'В студии GIF анимирован. В пакет игры входит первый кадр, обрезанный по центру.';
    const enabled = Object.keys(animations).length;
    $('abilityAnimate').checked = !!animations[row.key];
    $('abilityAnimate').disabled = busy || !hasGif || (!animations[row.key] && enabled >= 8);
    $('abilityAnimationCount').textContent = enabled >= 8 && !animations[row.key]
      ? 'Заняты все 8 мест. Отключите анимацию у другой способности.'
      : 'Выбрано ' + enabled + ' из 8 · до 24 кадров, 64 × 64 px. Отображение зависит от HUD клиента.';
    $('abilityName').textContent = row.title;
    const mainSlot = selectedHero.hudSlots?.indexOf(row.key) ?? -1;
    const slotLabel = selectedHero.key !== 'invoker' && mainSlot >= 0 ? ' · слот ' + (mainSlot + 1) : '';
    $('abilityInfo').textContent = (icons[row.key] ? 'Своя иконка' : 'Игровая иконка') + ' · ' + row.width + ' × ' + row.height + slotLabel;
    $('abilityShared').hidden = row.uses.length <= 1;
    $('abilityShared').textContent = row.uses.length > 1 ? 'Общая текстура для ' + row.uses.length + ' игровых команд.' : '';
    $('abilityShared').title = row.uses.join(', ');
    $('changeAbility').disabled = busy;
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
        name.className = 'slot-name'; name.textContent = resource.title;
        b.querySelector('span').before(name);
      }
      b.dataset.slot = String(i + 1);
      b.title = label + ' · ' + (resource?.title || 'Пустая ячейка') + (key ? ' · заменить изображение' : ' · выбрать заклинание');
      b.setAttribute('aria-label',b.title);
      b.disabled = busy;
      b.onclick = () => {
        if (!key) { openSlot(i - 3); return; }
        selectedKey = key; editingSlot = null;
        say(''); editor(); chooseFile(key,'#heroSlots [data-slot="' + (i + 1) + '"]');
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
    $('heroPortrait').src = selectedHero.icon;
    $('heroName').textContent = selectedHero.title;
    $('heroAbilityCount').textContent = 'Иконок ' + selectedHero.abilities.length + ' · изменено ' + changed(selectedHero);
    const isInvoker = selectedHero.key === 'invoker';
    const main = slots(isInvoker);
    const catalog = isInvoker ? selectedHero.abilities.slice(4) : selectedHero.abilities.filter(key => !main.has(key));
    $('heroCatalogHeading').textContent = isInvoker ? 'Вызываемые заклинания' : 'Другие способности';
    $('heroCatalogHeading').hidden = !catalog.length;
    const spells = catalog.map(key => {
      const row = abilityByKey.get(key);
      const button = choice(key,row.title,url(key),key === selectedKey);
      button.title = row.title + ' · заменить изображение';
      button.classList.toggle('edited',!!icons[key]);
      button.disabled = busy;
      button.onclick = () => {
        selectedKey = key; editingSlot = null;
        say(''); editor(); chooseFile(key,'#heroSpells [data-key="' + key + '"]');
      };
      return button;
    });
    $('heroSpells').replaceChildren(...spells);
    const inspect = $('inspectAbility');
    const placeholder = new Option('Посмотреть без замены…','');
    inspect.replaceChildren(placeholder,...selectedHero.abilities.map(key=>new Option(abilityByKey.get(key).title,key)));
    inspect.value = ''; inspect.disabled = busy;
    details();
  }
  function draw(matchSpell = false) {
    const terms = searchText($('heroSearch').value.trim()).split(/\s+/).filter(Boolean);
    const filtered = $('changedHeroes').checked;
    const rows = heroCatalog.filter(hero => (!filtered || changed(hero)) && terms.every(t => searchIndex.get(hero.key).includes(t) || searchIndex.get(hero.key).includes(latin(t))));
    if (rows.length && !rows.includes(selectedHero)) {
      selectedHero = rows[0]; editingSlot = null;
      selectedKey = selectedHero.abilities.find(key => filtered && icons[key]) || selectedHero.abilities[0];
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
      const button = choice(hero.key,hero.title,hero.icon,hero === selectedHero);
      button.disabled = busy;
      button.onclick = () => {
        selectedHero = hero; editingSlot = null;
        selectedKey = hero.abilities.find(key => filtered && icons[key]) || hero.abilities[0];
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
  const signal = () => document.dispatchEvent(new CustomEvent('studio-abilities-change',{detail:{count:Object.keys(icons).length,animated:Object.keys(animations).length}}));
  async function update(file,key = selectedKey) {
    if (busy) return;
    busy = true;
    const row = abilityByKey.get(key);
    draw();
    try {
      const gif = file?.type === 'image/gif' ? new Blob([file],{type:'image/gif'}) : null;
      if (gif) await validateAbilityGif(gif);
      const media = file ? await cropPhoto(file,row) : null;
      ({icons,gifs,animations} = await abilityMediaTransaction(storage, next => {
        if (gif) next.gifs[key] = gif;
        else delete next.gifs[key];
        if (media) next.icons[key] = media;
        else delete next.icons[key];
        delete next.animations[key];
      }));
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
  $('abilityAnimate').onchange = async e => {
    if (busy) return;
    const enable = e.target.checked, key = selectedKey;
    busy = true; details();
    try {
      if (enable) {
        const info = await validateAbilityGif(gifs[key]);
        if (info.frames < 2) throw Error('В этой GIF один кадр. Для анимации нужны два или больше.');
        if (Math.round(info.durationMs / 24) > 99999) throw Error('Для игрового HUD нужен цикл GIF короче 40 минут.');
      }
      ({icons,gifs,animations} = await abilityMediaTransaction(storage, next => {
        if (enable) {
          if (!next.gifs[key]) throw Error('Сначала выберите GIF.');
          if (!next.animations[key] && Object.keys(next.animations).length >= 8)
            throw Error('Уже выбрано 8 анимаций.');
          next.animations[key] = true;
        } else delete next.animations[key];
      }));
      say(enable ? 'Анимация будет включена в следующую сборку.' : 'В игровой сборке останется первый кадр.');
      signal();
    } catch (e) { say(e.message); }
    finally { busy = false; draw(); }
  };
  $('inspectAbility').onchange = e => {
    if (!selectedHero.abilities.includes(e.target.value)) return;
    selectedKey = e.target.value; editingSlot = null;
    say(''); editor(); $('inspectAbility').focus({preventScroll:true});
  };
  function restoreFocus() {
    if (returnFocus && document.body.dataset.page === 'heroes')
      document.querySelector(returnFocus)?.focus({preventScroll:true});
    returnFocus = null;
  }
  $('heroSearch').oninput = () => draw(true);
  $('changedHeroes').onchange = () => draw();
  $('changeAbility').onclick = () => chooseFile(selectedKey,'#changeAbility');
  $('abilityPhoto').onchange = e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) update(file,pendingKey || selectedKey).finally(restoreFocus);
    pendingKey = null;
  };
  $('abilityPhoto').oncancel = () => { pendingKey = null; restoreFocus(); };
  $('resetAbility').onclick = () => update(null);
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

const $=id=>document.getElementById(id);
const open=page=>document.querySelector('.sections [data-page="'+page+'"]').click();
import {bindFinder} from './tool-finder.js';
const tools=[
  ['mods','Мои моды','Пакеты, фишки и профили'],
  ['mixer','Модели героев','Фернандо и Верити'],
  ['heroes','Герои и иконки','Герои, умения и стили'],
  ['items','Предметы','Магазин и инвентарь'],
  ['portrait','Портрет героя','Кадр и анимация HUD'],
  ['sounds','Звуки','Реплики и диктор'],
  ['widgets','Виджеты','Музыка и матчи'],
  ['features','Фишки','Поиск игры и профиль'],
  ['labels','Надписи','Меню и описания'],
  ['fonts','Шрифты','Примерка и экспорт']
];

export function bindWorkspace({current,first,openScene}){
  for(const [page,title,description] of tools){
    const button=document.createElement('button');
    const glyph=document.querySelector('.sections [data-page="'+page+'"] .nav-symbol').cloneNode(true);
    const label=document.createElement('span'),name=document.createElement('strong'),hint=document.createElement('small');
    name.textContent=title;hint.textContent=description;label.append(name,hint);
    const arrow=document.createElement('span');arrow.className='tool-arrow';arrow.textContent='›';arrow.ariaHidden='true';
    button.type='button';button.onclick=()=>open(page);button.append(glyph,label,arrow);$('homeActions').append(button);
  }
  bindFinder(open);
  for(const button of document.querySelectorAll('[data-action]')){
    const target=$(button.dataset.action);
    if(!target)continue;
    button.onclick=() => target.click();
    const update=()=>{button.disabled=target.disabled};
    new MutationObserver(update).observe(target,{attributes:true,attributeFilter:['disabled']});update();
  }
  function updateSummary(){
    const chips=[...$('composition').querySelectorAll('[data-module]')];
    const summary=chips.slice(0,4).map(chip=>{
      const row=document.createElement('button');row.type='button';
      row.append(...[...chip.childNodes].map(n=>n.cloneNode(true)));
      row.onclick=()=>{open('features');$('composition').querySelector('[data-module="'+chip.dataset.module+'"]')?.click()};
      return row;
    });
    const details=document.createElement('button');details.type='button';details.className='summary-details';
    details.textContent=chips.length>4?'Ещё '+(chips.length-4)+' · Весь состав →':chips.length?'Изменить состав →':'Добавить в сборку →';
    details.onclick=()=>{open('features');$('composition').scrollIntoView({block:'center'})};
    $('homeStats').replaceChildren(...summary,details);
  }
  new MutationObserver(updateSummary).observe($('composition'),{childList:true});updateSummary();
  const installation=$('homeInstallation').closest('.home-install');
  function installStatus(){
    installation.dataset.slot=$('slotState').dataset.slot||'unknown';
    if(!window.chrome?.webview)$('homeInstallState').textContent='Предпросмотр в браузере. Экспорт ZIP доступен.';
  }
  new MutationObserver(installStatus).observe($('slotState'),{attributes:true});installStatus();
  $('homeContinue').onclick=openScene;
  function openInstallation(){
    open('settings');
    document.querySelector('[data-prefs-tab="dota"]')?.click();
  }
  $('homeInstallation').onclick=openInstallation;
  $('lobbyBuild').onclick=()=>{open('features');$('export').focus();$('export').scrollIntoView({block:'center'})};
  $('inspectBuilt').onclick=()=>{openInstallation();document.querySelector('[data-native=inspectPack]').click()};
  $('homeFirstImage').onerror=()=>{$('homeFirstImage').hidden=true;$('homeMirror').hidden=false;refresh()};
  function refresh(){
    const {name,theme}=current();
    const isFirst=first();
    $('homeFirstImage').hidden=true;$('homeMirror').hidden=false;
    if(!isFirst){
      const label=name+' · '+theme.replace(/\.(webm|mp4|png|jpe?g|gif|webp)$/i,'');
      $('homeSceneKind').textContent=label;
      $('homeSceneKind').title=label;
      $('homeSceneTitle').textContent='Редактировать лобби';
    }
    for(const target of document.querySelectorAll('[data-scene-mirror]')){
      if(!target.getClientRects().length||target.dataset.editingObject)continue;
      const live=!!target.closest('.we-stage'),focused=live&&target.contains(document.activeElement)?document.activeElement.dataset.sceneObject:null;
      target.classList.toggle('clear-social',$('board').classList.contains('clear-social'));
      target.classList.toggle('flat-search',$('board').classList.contains('flat-search'));
      const source=$('back').firstElementChild;
      if(!source)continue;
      const fragment=document.createDocumentFragment();
      let backdrop;
      if(source.tagName==='VIDEO'&&source.poster){
        backdrop=new Image();backdrop.src=source.poster;
      }else{
        backdrop=source.cloneNode(false);
        if(backdrop.tagName==='VIDEO'){backdrop.autoplay=false;backdrop.muted=true;backdrop.preload='auto'}
      }
      if(live)backdrop.dataset.sceneObject='background';backdrop.className='mirror-back';backdrop.alt='';fragment.append(backdrop);
      for(const selector of ['.native-bar','.profile','.party-layer','.guild-surface','.chat','.play','.music-preview']){
        const layer=$('board').querySelector(selector);if(!layer||layer.hidden)continue;
        const clone=layer.matches('button')?document.createElement('div'):layer.cloneNode(false);
        if(live)clone.dataset.sceneObject=layer.dataset.panelSkin||layer.dataset.layer||'chat';
        clone.className=layer.className.replace(/\bselected\b/g,'').trim();clone.style.cssText=layer.style.cssText;
        for(const child of layer.childNodes)clone.append(child.cloneNode(true));fragment.append(clone);
      }
      for(const card of $('cards').children){
        if(card.hidden)continue;
        const img=card.querySelector('img').cloneNode(false);
        if(live)img.dataset.sceneObject=card.dataset.layer;img.className='mirror-card';img.style.cssText=card.style.cssText;fragment.append(img);
      }
      target.setAttribute('aria-hidden','true');target.replaceChildren(fragment);
      if(live){document.dispatchEvent(new CustomEvent('studio-mirror-painted',{detail:target}));if(focused)target.querySelector('[data-scene-object="'+focused+'"]')?.focus({preventScroll:true})}
    }
  }
  let requested=0;
  function queue(){if(!requested)requested=requestAnimationFrame(()=>{requested=0;refresh()})}
  document.addEventListener('studio-preview-refresh',queue);
  document.addEventListener('studio-scene-change',queue);
  queue();
}

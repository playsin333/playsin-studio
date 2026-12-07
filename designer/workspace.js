const $=id=>document.getElementById(id);
const open=page=>document.querySelector('.sections [data-page="'+page+'"]').click();
const tools=[
  ['features','Выбрать фишки','Принятие, лавка и язык'],
  ['widgets','Расставить виджеты','Часы, матчи и быстрые переходы'],
  ['labels','Изменить надпись','Поиск игры, кнопки и меню'],
  ['portrait','Изменить портрет','Своя GIF в игровом HUD'],
  ['heroes','Оформить способности','Герои и их игровые иконки'],
  ['items','Поменять иконки','Свои фото в инвентаре'],
  ['fonts','Примерить шрифт','Каталог с кириллицей']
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
  $('homeContinue').onclick=openScene;
  $('homeInstallation').onclick=()=>open('settings');
  $('lobbyBuild').onclick=()=>{open('features');$('export').focus();$('export').scrollIntoView({block:'center'})};
  $('inspectBuilt').onclick=()=>{open('settings');document.querySelector('[data-native=inspectPack]').click()};
  $('homeFirstImage').onerror=()=>{$('homeFirstImage').hidden=true;$('homeMirror').hidden=false;refresh()};
  function refresh(){
    const {name,theme}=current();
    const isFirst=first();
    if(!isFirst){
      $('homeFirstImage').hidden=true;$('homeMirror').hidden=false;
      $('homeSceneKind').textContent=name+' · '+theme;
      $('homeSceneTitle').textContent='Продолжить работу';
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

import {musicSide,setMusicSide} from './music-widget.js';
import {bindFeatures} from './features.js';
import {bindHeroGrids} from './hero-grids.js';
import {bindHeroes} from './heroes.js';
import {bindSounds} from './sounds.js';
import {bindItems} from './items.js';
import {setupFonts} from './fonts.js';
import {bindPortrait} from './portrait.js';
import {bindLabels} from './labels.js';

// Silhouettes share a 24-unit view box and inherit the button's foreground.
const symbols={
  home:'M2 10.5 12 2l10 8.5-1.6 1.9-1.4-1.2V21h-5v-6h-4v6H5v-9.8l-1.4 1.2z',
  themes:'M12 2 22 7.3 12 12.6 2 7.3z M3.8 10.6 12 15l8.2-4.4 1.8 1-10 5.4-10-5.4z M3.8 15.1l8.2 4.4 8.2-4.4 1.8 1-10 5.4-10-5.4z',
  features:'M10 2c1.2 5.1 3.2 7.1 8 8.5-4.8 1.4-6.8 3.4-8 8.5-1.2-5.1-3.2-7.1-8-8.5C6.8 9.1 8.8 7.1 10 2z M18.5 14l1.2 2.8 2.8 1.2-2.8 1.2-1.2 2.8-1.2-2.8-2.8-1.2 2.8-1.2z',
  lobby:'M4 3h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6.7l.7 2h3v1H7v-1h3l.7-2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M4.5 5.5v10h15v-10z',
  labels:'M3 4h18v3h-7v14h-4V7H3z',
  hud:'M12 2 21 5v6c0 5.4-4.5 9.1-9 11-4.5-1.9-9-5.6-9-11V5z M7 11v2h3v2h4v-2h3v-2z',
  portrait:'M4 2h16a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z M12 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M6 18h12c-.5-2.6-2.7-4.2-6-4.2S6.5 15.4 6 18z',
  heroes:'M16 3 22 2l-1 6-9 9-2-2 8-9-9 8-2-2z M5.8 11.6l6.6 6.6-1.8 1.8-2.3-2.3-3.6 3.6-2-2 3.6-3.6L4 13.4z',
  items:'M5 4h14l3 5.5V11h-8v-1h-4v1H2V9.5z M2 13h8v2h4v-2h8v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z',
  heroGrids:'M3 3h5v5H3z M10 3h5v5h-5z M17 3h5v5h-5z M3 10h5v5H3z M10 10h5v5h-5z M17 10h5v5h-5z M3 17h5v5H3z M10 17h5v5h-5z M17 17h5v5h-5z',
  sounds:'M9 5l12-3v13.8c0 2.3-1.8 4-4.2 4-2 0-3.3-1.2-3.3-2.9 0-2 2.2-3.9 5-3.6V7L11.5 9v9c0 2.3-1.9 4-4.3 4C5.3 22 4 20.8 4 19c0-2.1 2.3-3.9 5-3.5z',
  widgets:'M3 3h8v10H3z M13 3h8v6h-8z M13 11h8v10h-8z M3 15h8v6H3z',
  fonts:'M9.8 3h4.4l7.2 18h-4.2l-1.6-4.3H8.3L6.7 21H2.6z M9.6 13.2h4.8L12 6.7z',
  settings:'M19.39 8.94 19.73 9.93 21.85 10.26 21.85 13.74 19.73 14.07 19.39 15.06 18.93 16.00 20.19 17.74 17.74 20.19 16.00 18.93 15.06 19.39 14.07 19.73 13.74 21.85 10.26 21.85 9.93 19.73 8.94 19.39 8.00 18.93 6.26 20.19 3.81 17.74 5.07 16.00 4.61 15.06 4.27 14.07 2.15 13.74 2.15 10.26 4.27 9.93 4.61 8.94 5.07 8.00 3.81 6.26 6.26 3.81 8.00 5.07 8.94 4.61 9.93 4.27 10.26 2.15 13.74 2.15 14.07 4.27 15.06 4.61 16.00 5.07 17.74 3.81 20.19 6.26 18.93 8.00z M12 8.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2z'
};
function sectionIcon(page){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  svg.setAttribute('class','nav-symbol');svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
  path.setAttribute('d',symbols[page]);path.setAttribute('fill','currentColor');path.setAttribute('fill-rule','evenodd');
  svg.append(path);return svg;
}
export async function setupSections(storage,status,lobbyScene){
  const $=id=>document.getElementById(id);
  const settings=Object.assign({accept:false,candy:false,prior:0,font:'play'},await storage('readonly',s=>s.get('features')));
  settings.hud='stock';settings.hudScale=100;
  async function persist(){
    try{await storage('readwrite',s=>s.put(settings,'features'));return true}
    catch{status('Ошибка локального сохранения');return false}
  }
  const nav=document.querySelector('.sections');
  for(const b of nav.querySelectorAll('button[data-page]')){
    const page=b.dataset.page;b.title=b.textContent;b.setAttribute('aria-label',b.textContent);
    b.prepend(sectionIcon(page));
    b.onclick=()=>{
      for(const item of nav.querySelectorAll('[aria-current]'))item.removeAttribute('aria-current');
      b.setAttribute('aria-current','page');
      document.body.dataset.page=page;
      $('featurePage').hidden=page==='lobby';$('lobbyPage').hidden=page!=='lobby';
      for(const article of document.querySelectorAll('[data-content]'))article.hidden=article.dataset.content!==page;
      $('featurePage').scrollTop=0;
      document.dispatchEvent(new Event('studio-preview-refresh'));
    };
  }
  const bridge=window.chrome?.webview;
  if(bridge){
    const select=$('musicSource'), feedback=$('musicSourceStatus');

    const refresh=()=>bridge.postMessage('musicSources');
    $('refreshMusicSources').onclick=refresh;
    nav.querySelector('[data-page=widgets]').addEventListener('click',refresh);
    const side=$('musicSide');
    $('openSoundCloud').onclick=()=>bridge.postMessage('openSoundCloud');
    side.value=musicSide();side.onchange=()=>setMusicSide(side.value);
    document.addEventListener('studio-music-change',()=>{side.value=musicSide()});
    select.onchange=()=>{select.disabled=true;bridge.postMessage('musicSource:'+select.value);};
    bridge.addEventListener('message',({data})=>{
      if(data.type==='musicSourcesError'){select.disabled=true;feedback.textContent='Источник Windows недоступен. Обновите список.';return;}
      if(data.type!=='musicSources')return;
      $('openSoundCloud').hidden=data.selected!=='@soundcloud'||!data.soundCloudInstalled;
      side.value=musicSide();
      select.replaceChildren(new Option('SoundCloud','@soundcloud'),new Option('Авто · текущий плеер Windows',''));
      for(const id of data.sources)select.add(new Option(id,id));
      if(data.selected && data.selected!=='@soundcloud' && !data.sources.includes(data.selected))select.add(new Option(data.selected+' · сейчас закрыт',data.selected));
      select.value=data.selected;select.disabled=false;
      feedback.textContent=data.selected==='@soundcloud'?(data.soundCloudInstalled?'Источник — приложение SoundCloud.':'Установите SoundCloud как приложение из браузера и обновите список.'):data.sources.length?'':'Запустите музыку в плеере и обновите список.';
    });
    refresh();
  }
  bindHeroGrids();
  bindFeatures(settings,persist,status,storage,lobbyScene);
  document.querySelector('[data-page=home]').click();
  setupFonts(settings,persist);
  bindLabels(settings,persist);
  await bindPortrait(storage);
  await bindItems(storage);
  await bindSounds(storage);
  await bindHeroes(storage,settings,persist);
  return settings;
}

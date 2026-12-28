import {musicSide,setMusicSide} from './music-widget.js';
import {bindStudioTools} from './studio-tools.js';
import {bindFeatures} from './features.js';
import {bindHeroMixer} from './hero-mixer.js';
import {bindInstalledMods} from './installed-mods.js';
import {bindHeroes} from './heroes.js';
import {bindSounds} from './sounds.js';
import {bindItems} from './items.js';
import {setupFonts} from './fonts.js';
import {bindPortrait} from './portrait.js';
import {bindLabels} from './labels.js';

// Outline icons share one stroke and inherit the selected accent.
const symbols={
  home:'M3 10 12 3l9 7v10H15v-7H9v7H3z',
  mods:'M4 4h16v6H4z M4 14h16v6H4z M8 7h.5 M8 17h.5 M13 7h4 M13 17h4',
  themes:'m12 3 10 5-10 5L2 8z M2 12l10 5 10-5 M2 16l10 5 10-5',
  features:'M9 4q1 7 7 8-6 1-7 8-1-7-7-8 6-1 7-8Z M18 2v6 M15 5h6 M19 15v5 M16.5 17.5h5',
  lobby:'M3 4h18v13H3z M9 21h6m-3 0v-4 M3 14l5-5 5 5 3-3 5 5',
  widgets:'M3 3h7v10H3z M14 3h7v6h-7z M14 13h7v8h-7z M3 17h7v4H3z',
  labels:'M4 7V4h16v3 M12 4v16 M8 20h8',
  fonts:'M2 19 8 4l6 15 M4 14h8 M16 11q6-3 6 2v6 M22 14q-7-1-6 4 2 3 6-1',
  portrait:'M8 3H3v5 M16 3h5v5 M8 21H3v-5m13 5h5v-5 M12 6a3 3 0 1 0 .01 0 M6 18q6-9 12 0',
  mixer:'M4 3h16v9c0 5-4 8-8 9-4-1-8-4-8-9z M7 9h3m4 0h3m-9 5q4 4 8 0',
  heroes:'m12 3 8 4v6q0 5-8 9-8-4-8-9V7z M8 10l4 2 4-2 M12 12v5',
  items:'M3 8l9-5 9 5v9l-9 5-9-5z M3 8l9 5 9-5 M12 13v9 M8 5.3l9 5',
  sounds:'M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4',
  settings:'M3 6h3m5 0h10M3 18h10m5 0h3 M8.5 3.5a2.5 2.5 0 1 0 .01 0 M15.5 15.5a2.5 2.5 0 1 0 .01 0'
};
function sectionIcon(page){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  svg.setAttribute('class','nav-symbol');svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
  path.setAttribute('d',symbols[page]);path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');
  path.setAttribute('stroke-width','1.75');path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');
  svg.append(path);return svg;
}
export async function setupSections(storage,status,lobbyScene){
  const $=id=>document.getElementById(id);
  const settings=Object.assign({accept:false,font:'play'},await storage('readonly',s=>s.get('features')));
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
      if(b.closest('.rail-pages'))b.scrollIntoView({block:'nearest'});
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
  const features=bindFeatures(settings,persist,status,storage,lobbyScene);
  document.querySelector('[data-page=home]').click();
  setupFonts(settings,persist);
  bindLabels(settings,persist);
  await bindPortrait(storage);
  await bindItems(storage);
  await bindSounds(storage);
  await bindHeroes(storage,settings,persist);
  bindHeroMixer();
  bindInstalledMods(features);
  bindStudioTools();
  return settings;
}

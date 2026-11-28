import {bindFeatures} from './features.js';
import {bindHeroGrids} from './hero-grids.js';
import {bindHeroes} from './heroes.js';
import {bindSounds} from './sounds.js';
import {bindItems} from './items.js';
import {setupFonts} from './fonts.js';
import {bindPortrait} from './portrait.js';
import {setupHud} from './hud.js';

const symbols={home:'🏠',themes:'🎨',features:'✨',lobby:'🎛️',hud:'🛡️',portrait:'🖼️',items:'🎒',heroes:'⚔️',heroGrids:'▦',widgets:'🧩',fonts:'✒️',settings:'⚙️'};
export async function setupSections(storage,status){
  const $=id=>document.getElementById(id);
  const settings=Object.assign({accept:false,candy:false,prior:0,font:'play'},await storage('readonly',s=>s.get('features')));
  async function persist(){
    try{await storage('readwrite',s=>s.put(settings,'features'));return true}
    catch{status('Ошибка локального сохранения');return false}
  }
  const nav=document.querySelector('.sections');
  for(const b of nav.querySelectorAll('button[data-page]')){
    const page=b.dataset.page;b.title=b.textContent;b.setAttribute('aria-label',b.textContent);
    const symbol=document.createElement('i');symbol.className='nav-symbol';symbol.setAttribute('aria-hidden','true');
    symbol.textContent=page==='sounds'?'♫':symbols[page];b.prepend(symbol);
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
  bindHeroGrids();
  bindFeatures(settings,persist,status,storage);
  document.querySelector('[data-page=home]').click();
  setupFonts(settings,persist);
  setupHud(settings,persist,storage);
  await bindPortrait(storage);
  await bindItems(storage);
  await bindSounds(storage);
  await bindHeroes(storage,settings,persist);
  return settings;
}

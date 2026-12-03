import {heroCatalog} from './abilities-pack.js';
import {pngTexture} from './items-pack.js';
export const hudThemes = Object.freeze({
  stock:{title:'Штатный',description:'Оформление игрового клиента.'},
  mono:{title:'Монохром',description:'Графитовая рамка с тонкими серебристыми углами.'},
  forge:{title:'Латунь',description:'Чеканная окантовка и тёплые металлические накладки.'},
  glacier:{title:'Ледник',description:'Холодные угловые направляющие и открытые боковины.'},
  jade:{title:'Нефрит',description:'Зелёная эмаль и бронзовые ромбовидные вставки.'},
  custom:{title:'Свой PNG',description:'Прозрачная полоса из вашего файла.'}
});
export function normaliseHud(value){
  return typeof value==='string'&&Object.hasOwn(hudThemes,value)?value:'stock';
}
export function normaliseHudScale(value){
  return Number.isInteger(value)&&value>=70&&value<=100&&value%5===0 ? value : 100;
}
const heroes = new Set(heroCatalog.map(hero=>hero.key));
async function assignedPortraits(movies,readBytes){
  const keys=Object.keys(movies).sort();
  if(keys.some(key=>!heroes.has(key)||!(movies[key] instanceof Blob)||!movies[key].size))throw Error('Некорректное назначение портрета.');
  const script=(await readBytes('modules/hero-portrait.vjs_c')).slice();
  const marker='/*DS_HERO_KEYS*/',start=new TextDecoder('latin1').decode(script).indexOf(marker)+marker.length;
  const value=new TextEncoder().encode(JSON.stringify(keys));
  if(start<marker.length||value.length>4096||script[start]!==91||script[start+1]!==93)throw Error('Повреждён шаблон персональных портретов.');
  script.fill(32,start,start+4096);script.set(value,start);
  const files=[['vjs_c','panorama/scripts','dota_studio_hero_portrait',script]];
  for(const key of keys)files.push(['webm','panorama/videos/dota_studio/heroes',key,new Uint8Array(await movies[key].arrayBuffer())]);
  return files;
}
export async function hudResources(value,portraitMovie,readBytes,artwork,heroMovies={},scale=100){
  const id=normaliseHud(value),byHero=Object.keys(heroMovies).length>0;
  const files=[];
  const percent=normaliseHudScale(scale);
  if(percent!==100)files.push(['vcss_c','panorama/styles','hudstyles',await readBytes('modules/hud-scale-'+percent+'.vcss_c')]);
  if(id==='stock'&&!portraitMovie&&!byHero)return files;
  async function pair(base,name){
    const [xml,css]=await Promise.all([readBytes(base+'.vxml_c'),readBytes(base+'.vcss_c')]);
    files.push(['vxml_c','panorama/layout/hud',name,xml],['vcss_c','panorama/styles/hud',name,css]);
  }
  if(id!=='stock')await pair('modules/hud-full-'+id,'hud_reborn');
  if(id==='custom'){
    if(!(artwork instanceof Blob))throw Error('Для собственной рамки выберите PNG в редакторе HUD.');
    files.push(['vtex_c','panorama/images/dota_studio','hud_strip_png',await pngTexture(artwork,1280,176)]);
    if(portraitMovie&&!byHero)await pair('modules/dota_hud_portrait','dota_hud_portrait');
  }else if(!byHero){
    const base=id==='stock'?'modules/dota_hud_portrait':'modules/hud-'+id+(portraitMovie?'-movie':'');
    await pair(base,'dota_hud_portrait');
  }
  if(byHero){
    await pair('modules/hero-portrait-'+(id==='custom'?'stock':id)+(portraitMovie?'-common':''),'dota_hud_portrait');
    files.push(...await assignedPortraits(heroMovies,readBytes));
  }
  if(portraitMovie)files.push(['webm','panorama/videos/dota_studio','portrait',new Uint8Array(await portraitMovie.arrayBuffer())]);
  return files;
}

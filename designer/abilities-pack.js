import {catalogueIconResources} from './items-pack.js';

async function catalogue(name) {
  const response = await fetch(new URL('./assets/abilities/' + name + '.json', import.meta.url));
  if (!response.ok) throw Error('Не удалось загрузить локальный каталог героев.');
  return response.json();
}

export const [abilityCatalog, heroCatalog] = await Promise.all([catalogue('catalog'), catalogue('heroes')]);
// This is the wide hero thumbnail from prepare_abilities.py, separate from HUD movies.
export const heroIconCatalog=heroCatalog.map(({key,title,icon})=>({
  key,title,icon,width:256,height:144,path:'panorama/images/heroes/npc_dota_hero_'+key+'_png.vtex_c'
}));
export const heroIconByKey=new Map(heroIconCatalog.map(h=>[h.key,h]));
export const heroIconResources=entries=>catalogueIconResources(entries,heroIconByKey);
export const abilityByKey = new Map(abilityCatalog.map(ability => [ability.key, ability]));

export async function abilityResources(selection, personal=false) {
  if(personal && selection.some(e=>abilityByKey.get(e.key)?.cosmetic))
    throw Error('Для отдельных иконок предметов выберите «У всех героев с этой способностью» или верните их игровые иконки.');
  const resources = await catalogueIconResources(selection, abilityByKey);
  const moving = selection.filter(entry => entry.animate === true);
  if (!moving.length && !personal) return resources;
  if (moving.length > 8) throw Error('В игровом HUD можно анимировать до 8 иконок.');
  if (moving.some(entry => !(entry.gif instanceof Blob) || entry.gif.type !== 'image/gif'))
    throw Error('Для анимации в HUD нужен исходный GIF.');
  const {abilityAnimationResources,personalPrefix} = await import('./ability-animation-pack.js');
  if(personal)for(const resource of resources)resource.path=resource.path.replace('panorama/images/spellicons/',personalPrefix);
  return resources.concat(await abilityAnimationResources(moving,personal?selection:[]));
}

export const tones={
  graphite:['Чёрно-белая','#f5f5f5'],mint:['Мята','#66e4bc'],ice:['Лёд','#87caff'],violet:['Сирень','#c3acff'],
  copper:['Персик','#ffbc8f'],olive:['Шалфей','#b8ce9d']
};
const oldTints={mint:'graphite',blue:'ice',peach:'copper',violet:'violet'};
export const modes=[['last','Последняя'],['dota','Dota 2'],['cs2','CS2']];

export function applicationOptions(saved,old,game,dota='graphite',lessMotion=false){
  saved=saved||{};old=old||{};
  const migrated=typeof old.tint==='string'&&Object.hasOwn(oldTints,old.tint)?oldTints[old.tint]:null;
  const legacy=migrated&&(game==='cs2'||dota==='graphite')?migrated:dota;
  const start=saved.startPage??old.startPage;
  return {
    tone:typeof saved.tone==='string'&&Object.hasOwn(tones,saved.tone)?saved.tone:Object.hasOwn(tones,legacy)?legacy:'graphite',
    startPage:modes.some(([s])=>s===start)?start:'last',
    compactUI:(saved.compactUI??old.compactUI)===true,
    lessMotion:typeof saved.lessMotion==='boolean'?saved.lessMotion:lessMotion===true
  };
}

// This stock GIF was seeded into the local library by previous preview builds.
// Keep the original file and allow adding it again as a personal background.
export const legacyBanner='8bf75b69049950da1a8bf761c95648ebd547ca5def3cd16db49e1a11c828489c';
export function visibleMedia(items,optIn){
  return items.filter(m=>m.id!==legacyBanner||optIn===legacyBanner);
}

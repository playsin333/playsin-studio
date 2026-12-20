// Preset IDs remain stable in old projects, in the gallery and in the game ZIP.
export const presetNames=Object.freeze({
  stock:'Графит',tide:'Лунный хранитель',cinder:'Пепельная корона',
  torii:'Тории',aurora:'Полярная ночь',sunset:'Медный закат'
});
export const presetKeys=Object.keys(presetNames);
export const wallpaperKey=key=>key!=='stock'&&Object.hasOwn(presetNames,key)?key:'neutral';

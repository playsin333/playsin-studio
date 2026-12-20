// Only keys present in the installed settings_audio layout. The selected tab in
// Studio is not a game setting and must never appear in the generated CFG.
export const modes=[
  ['','Соревновательный','snd_eq_competitive'],
  ['_casual','Обычный','snd_eq_casual'],
  ['_armsrace','Гонка вооружений','snd_eq_arms_race'],
  ['_deathmatch','Бой насмерть','snd_eq_deathmatch'],
  ['_rush','Штурм','']
];
export const cues=[
  ['snd_menumusic_volume','Главное меню'],
  ['snd_roundstart_volume','Начало раунда'],
  ['snd_roundaction_volume','В бою'],
  ['snd_roundend_volume','Конец раунда'],
  ['snd_mvp_volume','Гимн MVP'],
  ['snd_mapobjective_volume','Установка бомбы'],
  ['snd_tensecondwarning_volume','Последние 10 секунд'],
  ['snd_deathcamera_volume','Камера смерти']
];
export const general=[
  ['volume','Общая громкость',1],
  ['snd_voipvolume','Голоса игроков',1],
  ['snd_musicvolume','Вся музыка',1],
  ['snd_menumap_volume','Атмосфера меню',.1]
];
export const audioValues={
  ...Object.fromEntries(general.map(([k,,n])=>[k,n])),
  snd_headphone_eq:0,snd_spatialize_lerp:0,snd_steamaudio_enable_perspective_correction:1,
  snd_mute_losefocus:1,snd_mute_mvp_music_live_players:0
};
for(const [suffix,,key] of modes){
  if(key)audioValues[key]=-1;
  for(const [name] of cues)audioValues[name+suffix]=.04;
}
const gains=new Set([...general.map(([key])=>key),...modes.flatMap(([suffix])=>cues.map(([k])=>k+suffix))]);
export function audioSlider(key,value){
  // The CS2 sliders flagged "audiogain" use a squared gain. Stereo isolation is linear.
  return Math.round((gains.has(key)?Math.sqrt(Math.max(0,value)):value)*100);
}
export function audioGain(key,percent){
  const level=Math.min(100,Math.max(0,Number(percent)));
  return gains.has(key)?(level*level)/10000:level/100;
}
export function cuePreset(mode,style){
  const pattern={warning:[0,0,0,0,0,0,25,0],calm:[8,5,0,8,7,5,20,0],silent:[0,0,0,0,0,0,0,0]}[style];
  if(!pattern||!modes[mode])return {};
  return Object.fromEntries(cues.map(([k],i)=>[k+modes[mode][0],audioGain(k,pattern[i])]));
}

import {players} from './profiles.js';

// A search result navigates or selects a Studio preset. It never writes a CFG,
// installs a package, modifies a game file or starts a process.
const tools=[
  ['Лобби','lobby','фон сцена меню древний эншент ancient главный фон агент карточки webm wallpaper установить заменить поменять убрать снять фон'],
  ['Про-игроки','pros','профили hltv топ игроки команды pro settings кфг конфиг cfg'],
  ['Прицел','aim','прицелы цвет точка crosshair размер зазор длина контур'],
  ['Мышь и оружие','camera','положение рук сенса чувствительность руки слева dpi viewmodel fov mouse ak калаш ак-47'],
  ['Видео и FPS','video','графика кадры фпс оптимизация тени сглаживание fsr fps_max'],
  ['HUD и радар','hud','интерфейс худ счет табло карта зум цвет hud radar масштаб'],
  ['Звук','sound','музыка эквалайзер громкость микшер наушники звук mvp 10 секунд голос']
];
const more=[
  ['Кадр и текст','lobby','обрезать зум подпись отразить', '#frameTab'],
  ['Цвет фона','lobby','серость насыщенность яркость экспозиция ровный свет контраст','#colorsTab'],
  ['Форма радара','hud','круглый квадратный счет табло радар cl_radar_square_with_scoreboard','radar'],
  ['Размер HUD','hud','масштаб худ размер hud_scaling','#hud_scaling'],
  ['Телеметрия','hud','пинг частота кадров потери пакетов сеть fps','#cl_hud_telemetry_frametime_show'],
  ['Чувствительность мыши','camera','dpi сенса мышь sensitivity','#sensitivity'],
  ['Предупреждение за 10 секунд','sound','бомба звук музыка последние 10 секунд таймер','#soundCheck']
];
const options=[
  ['Настройки','general','studio приложение настройки окно трей цвет акцента анимация компактное меню запуск'],
  ['Настройки Dota 2','dota','дота дота2 dota2 установка папка zip перенос сброс проект'],
  ['Настройки CS2','cs2','кс кс2 cs2 предпросмотр частота фон карта оружие пауза'],
  ['Как открыть свой фон в CS2','guide','как выбрать сцену установить фон кс кс2 cs2 лобби ancient установка чёрный экран мастерская workshop tools'],
  ['Файлы игры','cs2','кс кс2 cs2 проверка состояние диагностика восстановление ancient возврат графики','health'],
  ['Мои копии','cs2','кс кс2 cs2 копии возврат восстановление резервная копия откат бэкап','copies'],
  ['История CFG','cs2','кс кс2 cs2 кфг история команд откат','cfg']
];
const aliases={zywoo:'зиву зайву zewu zywu',ropz:'ропс rofs',donk:'донк',m0nesy:'монеси monesy',s1mple:'симпл simple',niko:'нико'};
export function results(base,term,{isCS,settings,choose,target}){
  const origin=isCS();
  const dota=base.filter(([,,,key])=>key!=='settings').map(([label,group,go,key])=>[
    label,'Dota 2 · '+group,()=>{if(isCS())choose(false);go()},'дота дота2 dota2 '+key
  ]);
  const sections=[...tools,...(term?more:[])].map(([label,page,words,id])=>[
    label,'CS2',()=>{choose(true,page);if(id)target(id)},'кс кс2 cs 2 '+words
  ]);
  const preferences=options.slice(0,term?options.length:1).map(([label,page,words,panel])=>[
    label,panel?'CS2 · Настройки':'Studio',()=>settings(page,panel),words
  ]);
  if(!term)return [...(origin?sections:dota.filter(([,g])=>g.endsWith('Раздел'))),...preferences];
  const subject=term.replace(/^(?:cs ?2|кс ?2|дота ?2|dota ?2)\s+|\s+(?:cs ?2|кс ?2|дота ?2|dota ?2)$/g,'').trim()||term;
  const roster=subject.length>=2?players.map(p=>[
    p.name,'CS2 · '+(p.team||'Про-игроки'),()=>{choose(true,'pros');target('player',p.id)},
    'игрок профиль прицел кс кс2 cs 2 '+p.id+' '+(aliases[p.id]||'')
  ]):[];
  // Keep the active workspace first. Rank exact names ahead of keyword matches.
  const source=origin?[...sections,...roster,...preferences,...dota]:[...dota,...preferences,...sections,...roster];
  const score=entry=>{
    const title=entry[0].toLowerCase().replace(/ё/g,'е');
    return title===term||title===subject?0:title.startsWith(subject)?1:title.includes(subject)?2:3;
  };
  return source.sort((a,b)=>score(a)-score(b));
}

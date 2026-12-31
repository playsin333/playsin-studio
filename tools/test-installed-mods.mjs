import assert from 'node:assert/strict';
import {filterMods,outsideProfile} from '../designer/installed-mods.js';
import {menuBlock,menuSlot} from '../designer/mod-links.js';

const entries=[
  {name:'pak02_dir.vpk',title:'Оформление лобби',summary:'Интерфейс',owner:'studio',enabled:true,overlaps:[]},
  {name:'pak03_dir.vpk',title:'Верити',summary:'Модели',owner:'known',enabled:false,overlaps:[{name:'pak07.vpk',changed:2,duplicates:1}]},
  {name:'pak45_dir.vpk',title:'Озвучка диктора',summary:'Звуки',owner:'external',enabled:true,overlaps:[{name:'pak04.vpk',changed:0,duplicates:1}]},
  {name:'pak90_dir.vpk',title:'Перевод',summary:'Текст',owner:'studio',enabled:true,blocked:'Переключение отключено',overlaps:[]}
];
const find=(filter,term='')=>filterMods(entries,filter,term).map(m=>m.name);
assert.deepEqual(find('on'),['pak02_dir.vpk','pak45_dir.vpk','pak90_dir.vpk']);
assert.deepEqual(find('off'),['pak03_dir.vpk']);
assert.deepEqual(find('issues'),['pak03_dir.vpk','pak90_dir.vpk']);
assert.deepEqual(find('all','   ВЕРИТИ  '),['pak03_dir.vpk']);
assert.deepEqual(find('on','сторонний'),['pak45_dir.vpk']);
assert.deepEqual(find('issues','pak07'),['pak03_dir.vpk']);
assert.deepEqual(find('all','.playsin-off'),['pak03_dir.vpk']);
assert.deepEqual(find('on','playsin-off'),[]);
assert.deepEqual(find('all','модели'),['pak03_dir.vpk']);
assert.deepEqual(find('all','лОбБи'),['pak02_dir.vpk']);
assert.deepEqual(find('issues','отключено'),['pak90_dir.vpk']);
const panels=entries.slice(0,3).map((m,i)=>({...m,overlaps:[],playIssue:['old','levels','unknown'][i]}));
assert.deepEqual(filterMods(panels,'issues','Балаган безумия'),panels);
assert.deepEqual(filterMods(panels,'on','выбор сложности'),[panels[0],panels[2]]);
assert.deepEqual(filterMods(panels,'off','уровня'),[panels[1]]);
assert.deepEqual(filterMods(panels,'issues','совместимость'),[panels[2]]);
assert.deepEqual(filterMods(panels,'issues','скрыть все кнопки'),[panels[0]]);
assert.deepEqual(find('all','выбор сложности'),[]);
assert.deepEqual(outsideProfile({files:['PAK02_DIR.VPK','pak03_dir.vpk']},entries),['pak45_dir.vpk','pak90_dir.vpk']);
assert.deepEqual(outsideProfile({files:['pak02_dir.vpk','pak45_dir.vpk','pak90_dir.vpk']},entries),[]);
assert.deepEqual(outsideProfile(null,entries),[]);
assert.equal(menuSlot({state:'running',slot:'disabled'}),'disabled');
assert.equal(menuSlot({state:'disabled'}),'disabled');
assert.match(menuBlock('running','disabled'),/pak02/);
assert.match(menuBlock('running','installed'),/Dota/);
assert.match(menuBlock('occupied','occupied'),/занят/);
assert.equal(menuBlock('available','available'),'');
assert.equal(menuBlock('installed','installed'),'');
console.log('PASS installed mod filters, predicted conflicts, duplicate-only matches and disabled editor guards');

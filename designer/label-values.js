import {labels as menu} from './label-catalog.js';

export async function compressedJson(path){
  const response=await fetch(new URL(path,import.meta.url));
  if(!response.ok)throw Error('Не удалось открыть каталог '+path);
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
}
const extra=await compressedJson('./assets/tooltip-catalog.json.gz');
export const catalogue=new Map();
for(const row of extra)catalogue.set(row.id,row);
for(const row of menu)catalogue.set(row.id,{...row,table:'dota',group:'menu',kind:'Подпись'});
export function plain(text){
  return text.replace(/<br\s*\/?\s*>/gi,' ').replace(/<[^>]*>/g,'').replace(/\\n/g,' ').replace(/\\"/g,'"');
}
export function cleanLabels(input={}){
  const result={ru:{},en:{}};
  for(const lang of ['ru','en']){
    for(const [key,text] of Object.entries(input?.[lang]||{})){
      const number=key.startsWith('@value:'),row=catalogue.get(number?key.slice(7):key);
      if(!row||(number&&!row.stat))continue;
      if(typeof text!=='string'||text.length>3000||/[\x00-\x08\x0b-\x1f\x7f]/.test(text))throw Error('Введите текст длиной до 3000 символов.');
      if(number&&text.trim()&&!/^[\d\s.,/+%−–—-]{1,80}$/.test(text.trim()))throw Error('Для значения используйте цифры и разделители.');
      if(text.trim())result[lang][key]=text.trim();
    }
  }
  return result;
}
function encoded(text){
  return text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/\n/g,'\\n');
}
// Panorama clips a single oversized word instead of wrapping it. Preserve
// normal prose and Dota's substitution tokens; only split unusually long runs.
function descriptionText(text){
  return text.split(/(%[a-zA-Z0-9_]+%|\s+)/u).map(part=>{
    if(/^%[a-zA-Z0-9_]+%$/.test(part))return part;
    if(/^\s+$/.test(part))return part.split('\n').join('<br>');
    const chars=Array.from(part);
    if(chars.length<=32)return encoded(part);
    const lines=[];
    for(let i=0;i<chars.length;i+=18)lines.push(encoded(chars.slice(i,i+18).join('')));
    return lines.join('<br>');
  }).join('');
}
export const confirmationStatus={before:"Подтверждение игры",after:"Габен, твой ход"};
export function labelTables(features,translations){
  const tables=features.english?translations(features.englishGroups):[['ru','dota_russian',new Map()]];
  tables.push(['en','dota_english',new Map()]);
  const values=cleanLabels(features.customLabels);
  for(const [lang,language] of [['ru','russian'],['en','english']]){
    const main=tables.find(t=>t[0]===lang)[2],abilities=new Map();
    for(const key of Object.keys(values[lang])){
      const id=key.replace(/^@value:/,'');const row=catalogue.get(id),before=row[lang];
      let after=before;
      if(Object.hasOwn(values[lang],id)){
        const wrapper=before.match(/^(<font\b[^>]*>)(.*?)(<\/font>)$/i);
        const heading=row.group==='items'&&row.kind==='Описание'&&before.match(/^(<h1>(.*?)<\/h1>)\s*/i);
        if(heading){
          // Item tooltips reserve the native heading row for cooldown and costs.
          const title=plain(heading[2]),draft=values[lang][id];
          const body=draft.startsWith(title)?draft.slice(title.length).trimStart():draft;
          after=heading[1]+' '+descriptionText(body);
        }else if(['Описание','История','Примечание','Aghanim'].includes(row.kind))after=descriptionText(values[lang][id]);
        else after=(wrapper?.[1]||'')+encoded(values[lang][id])+(wrapper?.[3]||'');
      }
      if(values[lang]['@value:'+id])after+='~ps'+statIndex.get(id)+'~';
      (row.table==='abilities'?abilities:main).set(id,{before,after});
    }
    if(lang==='ru' && features.confirmationMeme)main.set('dota_play_searching_server',confirmationStatus);
    tables.push(['abilities-'+language,'abilities_'+language,abilities]);
  }
  return tables;
}
const statIndex=new Map([...catalogue.values()].filter(r=>r.stat).map((r,i)=>[r.id,i]));
export function tooltipNumbers(input){
  const result={};
  for(const [lang,values] of Object.entries(cleanLabels(input))){
    for(const [key,text] of Object.entries(values)){
      if(key.startsWith('@value:'))(result[lang]??={})[statIndex.get(key.slice(7))]=text;
    }
  }
  return result;
}

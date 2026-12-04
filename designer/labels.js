import {catalogue,cleanLabels,plain} from './label-values.js';

export function bindLabels(settings,persist){
  const el=id=>document.getElementById(id);
  const search=el('labelSearch'),language=el('labelLanguage'),input=el('labelInput'),sample=el('labelSample');
  const categories={menu:'Главное меню',items:'Предметы',skills:'Способности',types:'Тип и урон',attributes:'Атрибуты'};
  const rows=[...catalogue.values()].sort((a,b)=>Number(b.id==='dota_play')-Number(a.id==='dota_play'));
  let group='menu',active=catalogue.get('dota_play'),values=cleanLabels(settings.customLabels),limit=40,number=false;
  const key=()=>number?'@value:'+active.id:active.id;
  const stock=()=>number?'Значения Dota':plain(active[language.value]);
  const caption=document.createElement('span'),sizeNote=document.createElement('small');
  sample.replaceChildren(caption);sample.after(sizeNote);sizeNote.className='label-size-note';
  function preview(){
    const text=input.value.trim()||stock(),play=active.id==='dota_play';
    const paragraph=['Описание','История','Примечание','Aghanim'].includes(active.kind);
    const mode=play?'play':paragraph?'paragraph':active.group==='menu'||active.group==='attributes'?'compact':'field';
    sample.dataset.format=mode;
    caption.textContent=text;
    caption.style.removeProperty('font-size');
    sizeNote.textContent='';
    if(mode==='paragraph'){
      const lineHeight=parseFloat(getComputedStyle(sample).lineHeight);
      if(sample.clientHeight>lineHeight*30)sizeNote.textContent='Очень длинная подсказка может выйти за верхний или нижний край игрового экрана.';
      return;
    }
    if(!sample.clientWidth || (mode!=='play'&&mode!=='compact'))return;
    const style=getComputedStyle(sample);
    const available=sample.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
    const original=parseFloat(getComputedStyle(caption).fontSize);
    let size=original;
    while(size>11 && caption.getBoundingClientRect().width>available){
      caption.style.fontSize=--size+'px';
    }
    const tooWide=caption.getBoundingClientRect().width>available;
    sample.classList.toggle('over-limit',tooWide);
    sizeNote.textContent=tooWide?'Строка не помещается даже мелким шрифтом. Сократите текст.':
      size<original?'В этом размере текст уменьшается. Вид в Dota зависит от шрифта и места в меню.':'';
  }
  let previousWidth=0;
  new ResizeObserver(()=>{
    if(sample.clientWidth!==previousWidth){previousWidth=sample.clientWidth;preview()}
  }).observe(sample);
  function select(){
    const edit=values[language.value][key()];
    input.value=edit??(number?'':stock());
    el('labelNumber').hidden=!active.stat;
    el('labelNumber').textContent=number?'Редактировать подпись':'Изменить видимые числа';
    el('labelPlace').textContent=active.place+' · '+(number?'Значения в подсказке':active.kind);
    el('labelStatus').textContent='';preview();
  }
  const tabs=el('labelGroups');
  for(const [id,title] of Object.entries(categories)){
    const b=document.createElement('button');b.textContent=title;b.dataset.group=id;
    b.onclick=()=>{group=id;number=false;limit=40;draw()};tabs.append(b);
  }
  function draw(){
    const lang=language.value,list=el('labelList'),words=search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matches=rows.filter(r=>r.group===group&&words.every(w=>[r.ru,r.en,r.id,r.kind,r.alias,r.place,values[lang][r.id]].join(' ').toLowerCase().includes(w)));
    for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.group===group));
    el('labelMore').hidden=matches.length<=limit;el('labelMore').textContent='Ещё строки · '+Math.max(0,matches.length-limit);
    list.replaceChildren();el('labelPlace').parentElement.hidden=!matches.length;
    if(!matches.length){list.textContent='Совпадений нет';return}
    if(!matches.includes(active)){active=matches[0];number=false}
    for(const row of matches.slice(0,limit)){
      const b=document.createElement('button'),title=document.createElement('strong'),p=document.createElement('small');
      title.textContent=values[lang][row.id]||plain(row[lang]);title.title=title.textContent;p.textContent=row.place+' · '+row.kind+(values[lang][row.id]||values[lang]['@value:'+row.id]?' · изменено':'');
      b.append(title,p);b.setAttribute('aria-pressed',String(row===active));b.onclick=()=>{active=row;number=false;draw()};list.append(b);
    }
    select();
  }
  async function save(reset){
    const lang=language.value,next=cleanLabels(settings.customLabels);
    next[lang][key()]=reset||(!number&&input.value===stock())?'':input.value;
    try{
      const normalized=cleanLabels(next),previous=settings.customLabels;settings.customLabels=normalized;
      if(!await persist()){settings.customLabels=previous;throw Error('Не удалось сохранить строку.')}
      values=normalized;draw();document.dispatchEvent(new Event('studio-labels-change'));el('labelStatus').textContent='Сохранено в проекте';return true;
    }catch(error){el('labelStatus').textContent=error.message;return false}
  }
  document.addEventListener('studio-labels-change',()=>{values=cleanLabels(settings.customLabels)});
  el('labelApply').beforeProjectApply=()=>save(false);
  search.oninput=language.onchange=()=>{limit=40;number=false;draw()};
  el('labelMore').onclick=()=>{limit+=40;draw()};el('labelNumber').onclick=()=>{number=!number;select()};
  input.oninput=preview;el('labelSave').onclick=()=>save(false);el('labelReset').onclick=()=>save(true);
  document.querySelector('[data-page=labels]').addEventListener('click',()=>{values=cleanLabels(settings.customLabels);draw()});draw();
}

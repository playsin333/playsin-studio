import {catalogue,cleanLabels,plain} from './label-values.js';

const byToken=new Map([...catalogue.values()].map(row=>[row.id.toLowerCase(),row]));
function fields(ability){
  const prefix='dota_tooltip_ability_'+ability.toLowerCase();
  return [byToken.get(prefix),byToken.get(prefix+'_description')];
}
export function heroTextEditor(settings,persist,updated){
  const el=id=>document.getElementById(id),lang=el('skillLanguage'),use=el('skillUse');
  const inputs=[el('skillName'),el('skillDescription')];
  let current=null,shown='',saving=false;
  function refresh(){
    if(!current)return;
    const tokens=fields(use.value);
    tokens.forEach((row,i)=>{
      inputs[i].disabled=!row;
      inputs[i].value=row?(settings.customLabels?.[lang.value]?.[row.id]??plain(row[lang.value])):'';
      inputs[i].placeholder=row?'':'Отдельной строки в словаре Dota нет';
    });
    el('skillTextNotice').textContent='';
  }
  function show(row){
    current=row;
    if(shown===row.key)return;
    shown=row.key;
    use.replaceChildren(...row.uses.map(key=>new Option(key,key)));
    use.hidden=row.uses.length<=1;
    el('skillText').hidden=!row.uses.some(k=>fields(k).some(Boolean));
    refresh();
  }
  async function save(reset){
    if(saving||!current)return false;
    const old=settings.customLabels,next=cleanLabels(old),target=next[lang.value];
    for(const [i,row] of fields(use.value).entries()){
      if(!row)continue;
      const text=inputs[i].value.trim();
      if(reset||!text||text===plain(row[lang.value]))delete target[row.id];
      else target[row.id]=text;
    }
    saving=true;
    try{
      settings.customLabels=cleanLabels(next);
      if(!await persist())throw Error('Не удалось сохранить текст.');
      refresh();updated();document.dispatchEvent(new Event('studio-labels-change'));
      el('skillTextNotice').textContent=reset?'Возвращён текст Dota.':'Сохранено в проекте.';return true;
    }catch(error){settings.customLabels=old;el('skillTextNotice').textContent=error.message;return false}
    finally{saving=false}
  }
  use.onchange=refresh;lang.onchange=()=>{refresh();updated()};
  el('skillTextSave').onclick=()=>save(false);el('skillTextReset').onclick=()=>save(true);
  el('skillApply').beforeProjectApply=()=>el('skillText').hidden||save(false);
  document.querySelector('[data-page=heroes]').addEventListener('click',refresh);
  function changed(uses){return uses.some(k=>fields(k).some(r=>r&&['ru','en'].some(l=>settings.customLabels?.[l]?.[r.id])))}
  return {show,changed,title(row){const r=fields(row.uses[0])[0];return (r&&settings.customLabels?.[lang.value]?.[r.id])||row.title}};
}

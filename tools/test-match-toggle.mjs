import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {widgetEntries,widgetScriptConfig} from '../designer/widgets.js';

const settings={widgets:{lastRanked:true},matches:[]};
const entries=()=>widgetEntries(settings);
assert.match(entries()[0].text,/Пока нет/);
assert.equal(widgetEntries(settings,'normal',true)[0].key,'lastRanked');
settings.matches.push({time:100,hero:'Invoker',ranked:true,result:'win',score:'3/1/2',items:[]});
const config=widgetScriptConfig(entries());
assert.equal(config.items[0].key,'lastRanked');
const panels=new Map(),attributes=new Map();
function panel(id){
  const p={style:{},visible:true,GetParent:()=>null,IsValid:()=>true,
    FindChildTraverse:k=>panels.get(k),SetPanelEvent(name,fn){this[name]=fn},
    GetAttributeInt:(key,fallback)=>attributes.get(key)??fallback,SetAttributeInt:(key,value)=>attributes.set(key,value)};
  panels.set(id,p);return p;
}
const page=panel('page'),card=panel('StudioWidget_lastRanked');
panel('StudioWidgetText_lastRanked');
for(const key of Object.keys(config.items[0].parts))panel('StudioMatchPart_'+key);
const ctx={$:{CreatePanel:(_,parent,id)=>panel(id),Schedule(){throw Error('Unexpected retry')},DispatchEvent(){}}};
const script=await readFile(new URL('clock.js',import.meta.url),'utf8');
runInNewContext(script.split('var config=/*CONFIG_SLOT*/null;')[0],ctx);
const draw=items=>ctx.studioWidgetClock(page,{items});
draw(config.items);
assert.equal(panels.has('PlaysinMatchToggle'),false);
draw([]);draw(config.items);
assert.equal(panels.has('PlaysinMatchToggle'),false);
assert.equal(card.visible,true);
console.log('Empty and populated cards render without a floating toggle.');

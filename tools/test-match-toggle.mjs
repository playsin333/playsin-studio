import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {widgetEntries,widgetScriptConfig} from '../designer/widgets.js';

const settings={widgets:{lastRanked:true},matches:[]};
const entries=()=>widgetEntries(settings);
assert.equal(entries().length,0);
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
const toggle=panels.get('PlaysinMatchToggle');
assert.equal(card.style.opacity,'1');toggle.onactivate();assert.equal(card.style.opacity,'0');
draw([]);assert.equal(toggle.visible,false);
draw(config.items);assert.equal(toggle.visible,true);assert.equal(card.style.opacity,'0');
toggle.onactivate();assert.equal(card.style.opacity,'1');
console.log('OK: empty, editor placement, collapse, empty scene, restore.');

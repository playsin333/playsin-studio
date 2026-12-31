import assert from 'node:assert/strict';
import {bindCarnivalTranslation} from '../designer/carnival-translation.js';

// Exercise the real panel and native bridge messages with an in-memory DOM.
class Element {
  children=[];dataset={};hidden=false;disabled=false;textContent='';
  constructor(tag){this.tag=tag}
  setAttribute(k,v){this[k]=v}
  append(...nodes){for(const node of nodes){node.parent=this;this.children.push(node)}}
  replaceChildren(...nodes){this.children=[];this.append(...nodes)}
  after(node){node.parent=this.parent;this.parent.children.splice(this.parent.children.indexOf(this)+1,0,node)}
  querySelectorAll(tag){return this.children.flatMap(n=>[...(n.tag===tag?[n]:[]),...n.querySelectorAll(tag)])}
  click(){if(!this.disabled)this.onclick?.()}
}
globalThis.document=Object.assign(new EventTarget(),{createElement:tag=>new Element(tag)});
const sent=[],host=new EventTarget();
host.postMessage=command=>sent.push(command);
globalThis.window={chrome:{webview:host}};
const reply=(action,state,playIssues,extra={})=>host.dispatchEvent(new MessageEvent('message',{
  data:{type:'carnivalTranslation',action,state,playIssues,...extra}
}));
const root=new Element('div'),preview=new Element('div');root.append(preview);
let renders=0;
const panel=bindCarnivalTranslation(preview,()=>renders++);
const section=root.querySelectorAll('section')[0];
const [install,remove,check,repair]=section.querySelectorAll('button');
const managed={name:'pak02_dir.vpk',issue:'old',repairable:true};
const external={name:'pak45_dir.vpk',issue:'unknown',repairable:false};
panel.show(true);panel.show(true);install.click();
assert.deepEqual(sent,['carnival:status']);
assert.ok(panel.status().busy);
reply('status','absent',[managed,external]);
assert.equal(renders,1);assert.equal(panel.status().owned,false);
assert.ok(panel.status().panelIssue&&!repair.hidden&&!repair.disabled&&remove.hidden);
assert.match(repair.textContent,/Восстановить выбор сложности/);
const link=section.querySelectorAll('button').find(b=>b.dataset.modsLink);
assert.equal(link.dataset.modsLink,external.name);
repair.click();repair.click();panel.action('install');check.click();
assert.ok(section.querySelectorAll('button').every(b=>b.disabled));
assert.deepEqual(sent,['carnival:status','carnival:repair']);
reply('repair','absent',[managed,external]); // cancellation
assert.match(panel.status().message,/Перевод можно установить/);
assert.ok(!panel.status().busy&&!repair.hidden);
repair.click();
reply('repair','absent',[managed],{error:'Сначала закройте Dota 2.'});
assert.match(panel.status().message,/закройте Dota/);
repair.click();
reply('repair','absent',[external],{notice:'Панель восстановлена.'});
assert.equal(panel.status().message,'Панель восстановлена.');
assert.ok(repair.hidden&&panel.status().panelIssue&&remove.hidden);
panel.action('repair');install.click();
assert.equal(sent.at(-1),'carnival:install');
reply('install','installed',[{...managed,issue:'levels'}]);
assert.ok(panel.status().owned&&!remove.hidden&&!repair.hidden);
assert.match(section.querySelectorAll('span')[0].textContent,/уровня «Безумия»/);
repair.click();
reply('repair','installed',[],{notice:'Готово'});
assert.ok(!panel.status().panelIssue&&panel.status().owned&&!remove.hidden&&repair.hidden);
assert.deepEqual(sent.slice(-2),['carnival:install','carnival:repair']);
panel.show(false);panel.show(true);
assert.equal(sent.at(-1),'carnival:status');
reply('status','partial',[{...managed,repairable:false},{...external,repairable:true}]);
assert.ok(repair.hidden&&install.disabled&&!remove.hidden);
assert.deepEqual(section.querySelectorAll('button').filter(b=>b.dataset.modsLink).map(b=>b.dataset.modsLink),[managed.name,external.name]);
remove.click();assert.equal(sent.at(-1),'carnival:remove');
reply('remove','occupied',[managed]);
assert.ok(install.disabled&&remove.hidden&&!repair.hidden&&!repair.disabled);
check.click();
reply('status','unknown',null);
assert.ok(repair.hidden&&!panel.status().panelIssue,'No stale repair action after losing the game folder');
console.log('PASS Carnival UI, independent repair, cancellation, external mods, error recovery and translation states');

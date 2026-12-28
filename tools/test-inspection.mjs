import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

class Element {
  children=[];
  dataset={};
  append(...nodes){this.children.push(...nodes)}
  replaceChildren(){this.children=[]}
  text(){return [this.textContent,...this.children.map(n=>n.text())].filter(Boolean).join('\n')}
}
const output=new Element();
let message;
runInNewContext(readFileSync(new URL('../designer/inspection.js',import.meta.url),'utf8'),{
  document:{getElementById:()=>output,createElement:()=>new Element()},
  requestAnimationFrame:callback=>callback(),
  window:{chrome:{webview:{addEventListener:(type,fn)=>{if(type==='message')message=fn}}}}
});
const show=result=>{
  message({data:{type:'packInspection',state:'ok',file:'mod.zip',count:1,theme:'Лобби',
    modules:[],compared:true,scanned:0,warnings:[],slots:[],...result}});
  return output.text();
};
const noGame=show({compared:false,warnings:['Устаревший экран']});
assert.match(noGame,/Устаревший экран/);
assert.match(noGame,/Сравнение недоступно/);
assert.match(show({target:'occupied'}),/не будет его заменять/);
const external=show({readOnly:true,packages:['external.vpk'],scanned:2,slots:[
  {name:'pak45_dir.vpk',changed:210,duplicates:1,paths:[{path:'sounds/example.vsnd_c',sameCrc:false}]}
]});
assert.match(external,/Только просмотр/);
assert.doesNotMatch(external,/Пакет прошёл проверку CRC/);
assert.match(external,/Общих путей с разным содержимым — 210/);
assert.match(external,/Остальные совпадения — 210/);
assert.match(external,/pak45_dir\.vpk/);
assert.match(show({readOnly:true,packages:['pak02_dir.vpk'],problem:'CRC error'}),/CRC error/);
assert.equal(output.dataset.state,'error');
assert.doesNotMatch(show({state:'busy'}),/CRC error/);
console.log('PASS inspection report, warnings without game, read-only VPK, counts and errors.');

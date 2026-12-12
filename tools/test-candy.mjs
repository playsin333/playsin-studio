import vm from 'node:vm';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const script=readFileSync(new URL('../designer/modules/candy-tracker.js',import.meta.url),'utf8').replace('"prior":1234567890','"prior":0').replace('/*COUNTER_ADDRESS*/null','"http://test/"');
let time=1000000000000,ledger=new Map();
function open(shared={}){
 const label={IsValid:()=>true,actuallayoutwidth:40},queue=[];let current=['A','B'],click,alive=true;
 shared.SetAttributeInt=(k,v)=>{shared[k]=v};
 shared.GetParent=()=>null;
 const root={IsValid:()=>alive,GetParent:()=>shared,FindChildTraverse:id=>id==='RerollButton'?{}:label,FindChildrenWithClassTraverse:()=>current.map((text,i)=>i?{text}:{GetChildCount:()=>1,GetChild:()=>({GetChildCount:()=>1,GetChild:()=>({text})})})};
 const $={GetContextPanel:()=>root,Localize:k=>k,Msg:()=>{},RegisterEventHandler:(_,b,fn)=>click=fn,Schedule:(sec,fn)=>queue.push([time+sec*1000,fn]),CreatePanel:()=>({style:{},IsValid:()=>alive,DeleteAsync(){},SetImage(url){
   const f=url.split('/candy/')[1].split('/'),id=f[0],rolls=Number(f[1]),part=Number(f[3]);
   ledger.set(id,Math.max(rolls,ledger.get(id)||0));
   let prior=[...ledger.values()].reduce((a,b)=>a+b,0)-ledger.get(id);const val=part?prior>>>16:prior&65535;
   this.contentwidth=4*(1+(val&255));this.contentheight=4*(1+(val>>>8));
 }})};
 class Clock extends Date{static now(){return time}}
 vm.runInNewContext(script,{$,Date:Clock});
 function step(ms=1600){const end=time+ms;while(queue.length){queue.sort((a,b)=>a[0]-b[0]);if(queue[0][0]>end)break;const [t,f]=queue.shift();time=t;f()}time=end}
 step();return {label,shared,step,click:()=>click(),reroll(){click();current=['C','D'];step()},
   asyncRoll(){current=[];click();step(600);current=['E','F'];step()},close(){alive=false}};
}
let shop=open();assert.match(shop.label.text,/Круток: 0/);
shop.click();shop.step(13000);assert.match(shop.label.text,/Круток: 0/);
shop.reroll();assert.match(shop.label.text,/Круток: 1/);
shop.close();shop=open(shop.shared);assert.match(shop.label.text,/Круток: 1/);
shop.close();shop=open();assert.match(shop.label.text,/Круток: 1/);
shop.reroll();assert.match(shop.label.text,/Круток: 2/);
assert.equal(shop.shared.playsin_candy_count,2);
shop.asyncRoll();assert.match(shop.label.text,/Круток: 3/);
assert.equal(shop.shared.playsin_candy_count,3);
console.log('PASS failed roll, successful roll, reopen, restart, nested/cleared labels and dashboard synchronization');

import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {candyDisplayTotal,watchCandy} from '../designer/candy.js';

// Neither the Windows player nor Steam is needed to exercise the editor bridge.
const originalTimer=globalThis.setInterval;
const settings={candy:true,prior:12,sessions:{1234:{rolls:5}}};
globalThis.document=Object.assign(new EventTarget(),{hidden:false});
const messages=[];
const bridge=Object.assign(new EventTarget(),{postMessage:msg=>messages.push(msg)});
globalThis.chrome={webview:bridge};
globalThis.setInterval=()=>{};
watchCandy(settings);
globalThis.setInterval=originalTimer;
assert.deepEqual(messages,['candyStatus']);
function send(data){bridge.dispatchEvent(new MessageEvent('message',{data}));}
send({type:'candyStatus',state:'ready',total:22});
assert.equal(candyDisplayTotal(settings),22);
assert.equal(candyDisplayTotal(settings,true),17,'no automatic account data in exports');
send({type:'candyStatus',state:'ready',total:13});
assert.equal(candyDisplayTotal(settings),17,'a loaded seed must never be double-counted');
send({type:'candyStatus',state:'offline'});
assert.equal(candyDisplayTotal(settings),17);
let warning;
document.createElement=()=>({setAttribute(){}});
document.querySelector=()=>({after:n=>{warning=n}});
await import('../designer/music-widget.js?unavailable');
assert.equal(warning.id,'musicServiceWarning');
assert.match(warning.textContent,/Выход/);
delete globalThis.chrome;
delete globalThis.document;

const script=await readFile(new URL('live_scenes.js',import.meta.url),'utf8');
const config={rules:[],musicAddress:'http://music/',candy:{address:'http://worker/',seed:17},
  scenes:[{movie:'lobby',title:'Home',widgets:{items:[{key:'candies',text:'Snapshot'}]}}]};
let now=1000000000000, visible=true, side=1, track=1, listener=true, rolls=70000;
const queue=[], attributes=new Map(), controls=new Map(), images=[];
const movie={GetParent:()=>page},counter={text:'',IsValid:()=>true};
const page={
  IsValid:()=>true,GetParent:()=>null,GetChild:()=>movie,MoveChildAfter(){},
  FindChildTraverse:id=>id==='StudioWidgetText_candies'?counter:movie,
  BHasClass:c=>c==='PageVisible'&&visible,SetHasClass(){},
  GetAttributeInt:(k,fallback)=>attributes.get(k)??fallback,SetAttributeInt:(k,v)=>attributes.set(k,v)
};
function panel(type,parent,id){
  const obj={type,parent,id,style:{},alive:true,IsValid(){return this.alive},
    actualuiscale_x:0.75,actualuiscale_y:0.75,DeleteAsync(){this.alive=false;},
    SetImage(url){
      images.push(url);
      const path=new URL(url).pathname;
      let pair;
      if(path.includes('/candy/count/')){
        const n=path.includes('/count/0/')?rolls&65535:rolls>>>16;
        pair=[n&255,n>>>8];
      }else if(!listener)return;
      else if(path.startsWith('/state'))pair=[track*3+side,track];
      else if(path.startsWith('/position'))pair=[14,0];
      else if(path.startsWith('/duration'))pair=[150,0];
      else if(path.startsWith('/mode'))pair=[16,1];
      else return;
      this.contentwidth=(pair[0]+1)*3;this.contentheight=(pair[1]+1)*3;
    }};
  if(id)controls.set(id,obj);
  return obj;
}
const $={GetContextPanel:()=>page,Msg(){},CreatePanel:panel,Schedule:(sec,fn)=>queue.push([now+Math.round(sec*1000),fn])};
function step(ms){
  const until=now+ms;
  while(queue.length){
    queue.sort((a,b)=>a[0]-b[0]);if(queue[0][0]>until)break;
    const [time,fn]=queue.shift();now=time;fn();
  }
  now=until;
}
class Clock extends Date {static now(){return now;}}
runInNewContext(script.replace('/*LIVE_CONFIG*/null',JSON.stringify(config)),{
  $,Date:Clock,studioLastPlayedMatch:()=>null,studioWidgetClock(){}
});
step(1200);
const dock=controls.get('PlaysinMusicWidget');
assert.equal(dock.visible,true);assert.equal(dock.style.horizontalAlign,'right');
assert.match(counter.text,/70\s000/);
attributes.set('playsin_candy_count',70001);
side=2;step(1000);
assert.match(counter.text,/70\s001/);
assert.equal(dock.style.horizontalAlign,'left');
track++;step(1200);
assert.equal(images.filter(url=>url.includes('/widget')).length,2);
const status=images.filter(url=>url.includes('/state')&&!url.includes('/candy'));
assert.equal(new Set(status).size,status.length,'polling must not reuse cached images');
side=0;step(1100);assert.equal(dock.visible,false);
side=1;step(1100);assert.equal(dock.visible,true);
listener=false;step(2600);assert.equal(dock.visible,false);
listener=true;step(2700);assert.equal(dock.visible,true);
visible=false;step(1100);assert.equal(dock.visible,false);
rolls=80000;visible=true;step(5400);
assert.equal(dock.visible,true);assert.match(counter.text,/80\s000/);
console.log('PASS editor balance, exported seed, lobby count, music transitions, image cache, outage and resume');

// Inspect the exported binary, not just the JS sources that built the template.
const designer=new URL('../designer/',import.meta.url);
globalThis.fetch=async path=>new Response(await readFile(new URL(path,designer)));
globalThis.playsinMusicAddress='http://127.0.0.1:41234/'+'a'.repeat(32)+'/';
globalThis.playsinCandyAddress='http://127.0.0.1:41235/'+'b'.repeat(32)+'/';
const {makePack}=await import('../designer/pack.js');
const cards=[99,349,599].map(y=>({x:1532/19.2,y:y/10.8,w:330/19.2,visible:true}));
const live={rules:[],scenes:[{slot:'normal',state:{cards},title:'Main'}],
  movie:async ()=>(await fetch('assets/neutral.webm')).blob()};
const bytes=Buffer.from(await (await makePack(cards,null,{...settings,widgets:{candies:true,lastFive:true}},{live})).arrayBuffer());
const start=Buffer.from('/*DS_LIVE_BEGIN*/'),end=Buffer.from('/*DS_LIVE_END*/');
const packed=JSON.parse(bytes.subarray(bytes.indexOf(start)+start.length,bytes.indexOf(end)).toString());
assert.equal(packed.candy.address,globalThis.playsinCandyAddress);
assert.equal(packed.candy.seed,17);
assert.equal(packed.musicAddress,globalThis.playsinMusicAddress);
assert.equal(packed.scenes[0].widgets.statsAddress,packed.musicAddress);
assert.equal(packed.scenes[0].widgets.items.find(row=>row.key==='candies').text,'Лавка конфет\nКруток: 17');
assert(bytes.includes(Buffer.from('candy/count/')));
assert(bytes.includes(Buffer.from('ancient_candy_tracker')));
assert(bytes.includes(Buffer.from('playsin_candy_count')));
console.log('PASS packaged game script, separate count and media endpoints, stats and imported seed');

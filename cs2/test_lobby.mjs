// Run without CS2. In particular, alpha alone must never conceal account data.
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {inflateSync} from 'node:zlib';

const dir=new URL('./resources/visual/',import.meta.url);
const sizes={nav:[1856,64],rail:[63,1079],cards:[256,986],agent:[400,840],settings:[32,32]};
assert.deepEqual(readdirSync(dir).filter(n=>n.startsWith('lobby-')).sort(),
  Object.keys(sizes).map(n=>'lobby-'+n+'.png').sort());
function layer(name) {
  const b=readFileSync(new URL('lobby-'+name+'.png',dir));
  const [width,height]=sizes[name];
  assert.equal(b.readUInt32BE(16),width);assert.equal(b.readUInt32BE(20),height);
  assert.deepEqual([...b.subarray(24,29)],[8,6,0,0,0],'expected non-interlaced RGBA');
  const chunks=[];
  for(let off=8;off<b.length;){
    const len=b.readUInt32BE(off),type=b.toString('ascii',off+4,off+8);
    assert.ok(!['eXIf','tEXt','iTXt','zTXt'].includes(type),'unexpected screenshot metadata');
    if(type==='IDAT')chunks.push(b.subarray(off+8,off+8+len));
    off+=len+12;
  }
  const stride=width*4,raw=inflateSync(Buffer.concat(chunks),{maxOutputLength:(stride+1)*height});
  assert.equal(raw.length,(stride+1)*height);
  const pixels=Buffer.alloc(stride*height);
  let input=0;
  for(let y=0;y<height;y++){
    const filter=raw[input++];assert.ok(filter<5);
    for(let i=0;i<stride;i++){
      const at=y*stride+i;
      const a=i>=4?pixels[at-4]:0,b=y?pixels[at-stride]:0,c=i>=4&&y?pixels[at-stride-4]:0;
      const left=Math.abs(b-c),up=Math.abs(a-c),diag=Math.abs(a+b-c*2);
      const paeth=left<=up&&left<=diag?a:up<=diag?b:c;
      const predict=filter===0?0:filter===1?a:filter===2?b:filter===3?(a+b)>>1:paeth;
      pixels[at]=raw[input++]+predict;
    }
  }
  return (x,y,w,h,blank=false)=>{
    for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){
      const off=j*stride+i*4;
      if(blank)assert.equal(pixels.readUInt32BE(off),0,'uncleared pixels in '+name+' '+i+','+j);
      else assert.equal(pixels[off+3],255,'missing pixels in '+name);
    }
  };
}
layer('nav')(0,0,1856,64);
layer('settings')(0,0,32,32);
const rail=layer('rail');
for(let i=0;i<11;i++)rail(11,72+i*58,42,42,true);
const agent=layer('agent');
agent(128,554,149,25,true);
agent(166,586,73,69,true);
agent(172,668,54,85);
const cards=layer('cards');
for(const y of [180,444,708])cards(0,y,256,8,true);
for(const [y,h] of [[0,180],[188,256],[452,256],[716,270]])cards(0,y,256,h);
console.log('PASS · 5 CS2 menu layers, 4 cards, 11 anonymous friend slots, nickname and avatar pixels cleared');

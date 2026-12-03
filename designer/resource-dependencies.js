// Compiled Panorama image references belong in the external resource list (RERL).
const utf8=new TextEncoder(),decode=new TextDecoder();
function resourceId(name){
  const bytes=utf8.encode(name),view=new DataView(bytes.buffer),m=0x5bd1e995;
  let h1=0xedabcdef^bytes.length,h2=0,i=0;
  function mix(h,k){k=Math.imul(k,m);k^=k>>>24;return Math.imul(h,m)^Math.imul(k,m)}
  while(i+8<=bytes.length){h1=mix(h1,view.getUint32(i,true));h2=mix(h2,view.getUint32(i+4,true));i+=8}
  if(i+4<=bytes.length){h1=mix(h1,view.getUint32(i,true));i+=4}
  if(i<bytes.length){
    let tail=0;for(let j=0;i+j<bytes.length;j++)tail|=bytes[i+j]<<(8*j);
    h2=Math.imul(h2^tail,m);
  }
  h1=Math.imul(h1^(h2>>>18),m);h2=Math.imul(h2^(h1>>>22),m);
  h1=Math.imul(h1^(h2>>>17),m);h2=Math.imul(h2^(h1>>>19),m);
  return (BigInt(h1>>>0)<<32n)|BigInt(h2>>>0);
}
function withReferences(data,names){
  const src=new DataView(data.buffer,data.byteOffset,data.byteLength),count=src.getUint32(4,true),start=src.getUint32(0,true);
  const rows=[];
  for(let i=0;i<count;i++){
    const at=start+i*16,s=at+8+Number(src.getBigInt64(at+8,true)),end=data.indexOf(0,s);
    if(s<0||end<s)throw Error('Повреждён список зависимостей способности.');
    const name=decode.decode(data.subarray(s,end)),id=src.getBigUint64(at,true);
    if(id!==resourceId(name))throw Error('Формат игровых идентификаторов изменился.');
    rows.push({name,id});
  }
  for(const name of names)rows.push({name,id:resourceId(name)});
  let offset=8+16*rows.length;
  const out=new Uint8Array(offset+rows.reduce((n,r)=>n+utf8.encode(r.name).length+1,0)),w=new DataView(out.buffer);
  w.setUint32(0,8,true);w.setUint32(4,rows.length,true);
  for(const [i,row] of rows.entries()){
    const ptr=8+i*16,b=utf8.encode(row.name);w.setBigUint64(ptr,row.id,true);
    w.setBigInt64(ptr+8,BigInt(offset-ptr-8),true);out.set(b,offset);offset+=b.length+1;
  }
  return out;
}
export function addImageDependencies(xml,names){
  let found=false;
  return rewriteBlocks(xml,(tag,data)=>{
    if(tag!=='RERL')return data;
    found=true;return withReferences(data,names);
  },()=>found?[]:[['RERL',withReferences(new Uint8Array(8),names)]]);
}
export function rewriteBlocks(xml,transform,extra=()=>[]){
  const src=new DataView(xml.buffer,xml.byteOffset,xml.byteLength),count=src.getUint32(12,true),blocks=[];
  for(let i=0;i<count;i++){
    const at=16+i*12,start=at+4+src.getUint32(at+4,true);
    const tag=decode.decode(xml.subarray(at,at+4));
    blocks.push([tag,transform(tag,xml.subarray(start,start+src.getUint32(at+8,true)))]);
  }
  blocks.push(...extra());
  let size=16+blocks.length*12;
  const positions=blocks.map(([,data])=>{const pos=Math.ceil(size/16)*16;size=pos+data.length;return pos});
  const output=new Uint8Array(size);output.set(xml.subarray(0,16));
  const view=new DataView(output.buffer);view.setUint32(0,size,true);view.setUint32(12,blocks.length,true);
  blocks.forEach(([tag,data],i)=>{
    const at=16+12*i,pos=positions[i];
    output.set(utf8.encode(tag),at);view.setUint32(at+4,pos-at-4,true);
    view.setUint32(at+8,data.length,true);output.set(data,pos);
  });
  return output;
}

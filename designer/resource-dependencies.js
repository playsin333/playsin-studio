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
  const result=rewriteBlocks(xml,(tag,data)=>{
    if(tag!=='RERL')return data;
    found=true;
    return withReferences(data,names);
  });
  if(!found)throw Error('Недоступна таблица зависимостей HUD.');
  return result;
}
export function rewriteBlocks(xml,transform){
  const src=new DataView(xml.buffer,xml.byteOffset,xml.byteLength),count=src.getUint32(12,true),blocks=[];
  let size=16+12*count;
  for(let i=0;i<count;i++){
    const at=16+i*12,start=at+4+src.getUint32(at+4,true);
    let data=xml.subarray(start,start+src.getUint32(at+8,true));
    data=transform(decode.decode(xml.subarray(at,at+4)),data);
    const pos=Math.ceil(size/16)*16;blocks.push({data,pos,at});size=pos+data.length;
  }
  const output=new Uint8Array(size);output.set(xml.subarray(0,16+12*count));
  const view=new DataView(output.buffer);view.setUint32(0,size,true);
  for(const {data,pos,at} of blocks){view.setUint32(at+4,pos-at-4,true);view.setUint32(at+8,data.length,true);output.set(data,pos)}
  return output;
}


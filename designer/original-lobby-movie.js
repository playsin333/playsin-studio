// Inspect only the track headers. A silent 16:9 WebM can play directly in the lobby.
export async function originalLobbyMovie(blob){
  if(blob.type!=='video/webm'||blob.size===0)return false;
  const bytes=new Uint8Array(await blob.slice(0,65536).arrayBuffer());
  function field(at,keepMarker){
    const first=bytes[at];
    if(!first)return null;
    let mask=128,length=1;
    while(!(first&mask)){mask>>=1;length++}
    if(at+length>bytes.length||keepMarker&&length>4)return null;
    let n=keepMarker?first:first-mask;
    for(let i=1;i<length;i++)n=n*256+bytes[at+i];
    return {n,next:at+length};
  }
  function children(start,end){
    const elements=[];
    while(start<end){
      const id=field(start,true),size=id&&field(id.next,false);
      if(!size)break;
      const next=size.next+size.n;
      if(next>end){
        if(id.n===0x18538067)elements.push({id:id.n,start:size.next,end});
        break;
      }
      elements.push({id:id.n,start:size.next,end:next});start=next;
    }
    return elements;
  }
  const find=(nodes,id)=>nodes.find(node=>node.id===id);
  const inside=node=>node?children(node.start,node.end):[];
  const text=node=>node?new TextDecoder().decode(bytes.subarray(node.start,node.end)):'';
  const integer=node=>node&&node.end-node.start<=4?bytes.subarray(node.start,node.end).reduce((v,b)=>v*256+b,0):0;
  const root=children(0,bytes.length);
  if(text(find(inside(find(root,0x1a45dfa3)),0x4282))!=='webm')return false;
  const segment=inside(find(root,0x18538067)),tracks=inside(find(segment,0x1654ae6b)).filter(el=>el.id===0xae);
  if(tracks.length!==1)return false;
  const track=inside(tracks[0]),video=inside(find(track,0xe0));
  const w=integer(find(video,0xb0)),h=integer(find(video,0xba));
  return integer(find(track,0x83))===1&&['V_VP8','V_VP9'].includes(text(find(track,0x86)))&&
    // A native 16:9 export can be rounded to a whole pixel (1198 × 674).
    w>0&&h>0&&w<=1920&&h<=1080&&w===Math.round(h*16/9);
}

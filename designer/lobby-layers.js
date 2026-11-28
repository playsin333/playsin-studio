// Display coordinates in the 1920 × 1080 Panorama canvas.
const bounds={picker:{x:908,y:66,w:104,h:42},profile:{x:32,y:100,w:366,h:889},party:{x:32,y:989,w:366,h:70}};
export function defaultLobbyScene(){
  return {media:null,preset:'stock',studioLayers:{},cards:[99,349,599].map(y=>({x:1532/19.2,y:y/10.8,w:330/19.2,visible:true}))};
}
// Keep the entire identity card visible, even when the empty friends list extends below the canvas.
export const layerAnchorHeight=(key,height)=>key==='profile'?318:height;
const within=(n,limit)=>Math.min(limit,Math.max(0,Math.round(n)));

export function studioLayerRect(value,key){
  const base=bounds[key],saved=value?.[key];
  if(!base)return null;
  return {...base,x:within(Number.isFinite(saved?.x)?saved.x:base.x,1920-base.w),
    y:within(Number.isFinite(saved?.y)?saved.y:base.y,1080-layerAnchorHeight(key,base.h))};
}

export function studioLayers(value){
  const result={};
  for(const [key,base] of Object.entries(bounds)){
    const {x,y}=studioLayerRect(value,key);
    if(x!==base.x||y!==base.y)result[key]={x,y};
  }
  return result;
}

// Static rest pose. All units are CS2 pixels at cl_crosshair_screen_height.
// The same geometry drives the game view, quick choices and the player browser.
export function reticleGeometry(v,factor=1){
  const px=n=>n===0?0:Math.sign(n)*Math.max(1,Math.round(Math.abs(n)*factor));
  const l=px(v.cl_crosshair_length),t=px(v.cl_crosshair_thickness);
  const style=v.cl_crosshairstyle,quad=style===7||style===9,round=style===1||style===3;
  const gap=px(style===2?v.cl_crosshair_gap:Math.max(0,v.cl_crosshair_gap));
  // The gap is measured from the centre to each arm. Keep both sides
  // equidistant even when the thickness and gap have different parity.
  const start=-gap,end=gap,edge=-Math.ceil(t/2);
  const boxes=[];
  const box=(x,y,w,h)=>{if(w>0&&h>0)boxes.push({x,y,w,h})};
  let frame=null;
  if(round||style===8){
    // The static circle and square use the gap, never the hidden length slider.
    if(t)frame={r:(style===1?px(4):gap)+t/2,width:t,round};
  }else if(quad){
    const size=style===9?t:l;
    const spread=style===9?Math.round(t*(v.cl_crosshair_dynamic_maxdist_splitratio??.35)):0;
    for(const x of [start-size-spread,end+spread])for(const y of [start-size-spread,end+spread]){
      if(style!==7||!v.cl_crosshair_t||y===end+spread)box(x,y,size,size);
    }
  }else if(style!==6){
    box(start-l,edge,l,t);box(end,edge,l,t);
    if(!v.cl_crosshair_t)box(edge,start-l,t,l);
    box(edge,end,t,l);
  }
  if(v.cl_crosshairdot||style===6)box(edge,edge,t,t);
  return {boxes,frame};
}

const rgba=(v,prefix)=>['r','g','b','a'].map(c=>v[prefix+'_'+c]);
function paintLayer(shapes,[red,green,blue,a],outline=0){
  if(!a)return '';
  const color=`rgb(${red},${green},${blue})`;
  const b=outline?1:0,far=outline===1?2:b;
  let content=shapes.boxes.map(({x,y,w,h})=>
    `<rect x="${x-b}" y="${y-b}" width="${w+far}" height="${h+far}"/>`).join('');
  if(shapes.frame){
    const {r,width,round}=shapes.frame;
    const edge=outline===2?-.5:0;
    const line=`fill="none" stroke="${color}" stroke-width="${width+far}"`;
    content+=round?`<circle cx="${edge}" cy="${edge}" r="${r}" ${line} shape-rendering="geometricPrecision"/>`:
      `<rect x="${edge-r}" y="${edge-r}" width="${2*r}" height="${2*r}" ${line}/>`;
  }
  return `<g fill="${color}" opacity="${a/255}">${content}</g>`;
}
export function reticleSVG(v,zoom=1,factor=1,dpr=globalThis.devicePixelRatio||1){
  const shape=reticleGeometry(v,factor);
  const stroke=v.cl_crosshair_drawoutline;
  const outline=stroke?paintLayer(shape,rgba(v,'cl_crosshairoutline'),stroke):'';
  const ink=paintLayer(shape,rgba(v,'cl_crosshaircolor'));
  // An explicit zoom magnifies completed pixels, including the outline. On a
  // scaled desktop one unit at 1:1 is still one physical pixel, not a CSS pixel.
  return `<svg width="32" height="32" viewBox="-16 -16 32 32" overflow="visible" aria-hidden="true" shape-rendering="crispEdges"><g transform="scale(${zoom/dpr})">${outline}${ink}</g></svg>`;
}
const lastArt=new WeakMap();
export function drawReticle(node,v,zoom){
  const dpr=globalThis.devicePixelRatio||1;
  const height=node.parentElement.getBoundingClientRect().height*dpr;
  const factor=zoom===0&&height>0?height/v.cl_crosshair_screen_height:1;
  const art=reticleSVG(v,zoom||1,factor,dpr);
  if(lastArt.get(node)!==art){
    node.innerHTML=art;
    lastArt.set(node,art);
  }
}

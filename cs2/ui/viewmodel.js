// Local, pre-rendered Studio cutouts. No original match screenshots are shipped.
const rifle={
  classic:{w:1600,h:900,x:974,y:524},
  ak:{w:1400,h:1050,x:904,y:615}
};
export function composeWeapon(canvas,img,model){
  const frame=rifle[model];
  if(!frame||img.naturalWidth!==frame.w||img.naturalHeight!==frame.h)return false;
  canvas.width=frame.w;canvas.height=frame.h;
  canvas.getContext('2d').drawImage(img,0,0);
  canvas.dataset.model=model;
  return true;
}
export function weaponFrame(v,model){
  const f=rifle[model],x=v.viewmodel_offset_x??2.5,y=v.viewmodel_offset_y??2,z=v.viewmodel_offset_z??-2;
  const fov=v.viewmodel_fov??68, ratio=Math.tan(Math.PI*34/180)/Math.tan(Math.PI*fov/360);
  // A fixed still cannot reproduce perspective or sway. Keep its original aspect,
  // pin the front sight and crop only where a real camera has a frame boundary.
  const left=.609+(x-2.5)*.021+(2-y)*.003;
  const top=.582-(z+2)*.037+(2-y)*.004;
  const size=ratio*(1+(2-y)*.045);
  const height=Math.max(size,(1.004-top)/(1-f.y/f.h),model==='ak'?(1.003-left)*16/9*f.h/(f.w-f.x):0);
  const width=height*(f.w/f.h)*9/16;
  return {width:width*100+'%',height:height*100+'%',left:(left-width*f.x/f.w)*100+'%',top:(top-height*f.y/f.h)*100+'%'};
}
export function showWeapon(q,v,model,base){
  const holder=q('.viewmodel'),img=q('.gunShot'),canvas=q('.weaponFrame');
  holder.hidden=model==='off';
  if(holder.hidden)return;
  const url=base+model+'.png';
  if(img.src!==url){
    canvas.hidden=true;
    img.onload=()=>{
      if(img.src!==url)return;
      canvas.hidden=!composeWeapon(canvas,img,model);
      if(canvas.hidden)img.onerror?.();
    };
    img.src=url;
  }
  holder.style.transform=v.cl_prefer_lefthanded?'scaleX(-1)':'';
  Object.assign(canvas.style,weaponFrame(v,model));
}

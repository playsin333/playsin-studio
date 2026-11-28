import {addImageDependencies,rewriteBlocks} from './resource-dependencies.js';
import {pngTexture} from './items-pack.js';
const side=64,frames=24,limit=8,texturePrefix='panorama/images/dota_studio/ability_motion/';
const layout='panorama/layout/hud/dota_hud_ability_panel.vxml_c';
const style='panorama/styles/hud/dota_hud_ability_panel.vcss_c';
const ascii=new TextEncoder();
async function template(name){
  const r=await fetch(new URL('./modules/'+name,import.meta.url));if(!r.ok)throw Error('Недоступен шаблон анимации HUD.');
  return new Uint8Array(await r.arrayBuffer());
}
function replace(bytes,marker,value,length=marker.length){
  const text=new TextDecoder('latin1').decode(bytes),offset=text.indexOf(marker),data=ascii.encode(value);
  if(offset<0||text.indexOf(marker,offset+1)>=0||data.length>length||offset+length>bytes.length)throw Error('Шаблон анимации HUD не соответствует версии студии.');
  bytes.fill(32,offset,offset+length);bytes.set(data,offset);
}
async function hashKey(key){
  const raw=new Uint8Array(await crypto.subtle.digest('SHA-256',ascii.encode(key)));
  return Array.from(raw,b=>b.toString(16).padStart(2,'0')).join('');
}
async function sprite(gif){
  if(!(gif instanceof Blob)||gif.type!=='image/gif'||gif.size<14||gif.size>32*1024*1024)throw Error('Для анимации HUD нужен доступный исходный GIF до 32 МиБ.');
  if(typeof ImageDecoder==='undefined')throw Error('Для декодирования GIF обновите WebView2 или выключите анимацию HUD.');
  const bytes=await gif.arrayBuffer(),header=new DataView(bytes);
  const w=header.getUint16(6,true),h=header.getUint16(8,true);
  if(!w||!h||w>4096||h>4096)throw Error('Стороны исходного GIF должны быть не более 4096 px.');
  const decoder=new ImageDecoder({data:bytes,type:'image/gif',preferAnimation:true});
  try{
    await decoder.tracks.ready;
    const count=decoder.tracks.selectedTrack?.frameCount||0;
    if(count<2||count>600||count*w*h>128*1024*1024)throw Error('Анимации HUD нужен GIF из 2–600 кадров, до 128 Мп суммарно.');
    const cols=Math.min(32,count);
    const bank=new OffscreenCanvas(cols*side,Math.ceil(count/cols)*side),ctx=bank.getContext('2d');
    ctx.imageSmoothingQuality='high';
    const endTimes=[];let end=0;
    for(let i=0;i<count;i++){
      const {image}=await decoder.decode({frameIndex:i});
      try{
        const dw=image.displayWidth,dh=image.displayHeight,crop=Math.min(dw,dh);
        ctx.drawImage(image,(dw-crop)/2,(dh-crop)/2,crop,crop,i%cols*side,Math.floor(i/cols)*side,side,side);
        end+=image.duration>=20000?image.duration/1000:100;endTimes.push(end);
      }finally{image.close()}
    }
    const interval=Math.max(1,Math.round(end/frames));
    if(interval>99999)throw Error('Цикл GIF слишком длинный. Выберите GIF короче 40 минут или выключите анимацию HUD.');
    const canvas=new OffscreenCanvas(frames*side,side),out=canvas.getContext('2d');
    let index=0;
    for(let f=0;f<frames;f++){
      const time=f===0?0:(f+.5)*end/frames;
      while(index+1<count&&endTimes[index]<=time)index++;
      out.drawImage(bank,index%cols*side,Math.floor(index/cols)*side,side,side,f*side,0,side,side);
    }
    const png=await canvas.convertToBlob({type:'image/png'});
    return {data:await pngTexture(png,canvas.width,canvas.height),interval};
  }finally{decoder.close()}
}
export const personalPrefix='panorama/images/dota_studio/personal_abilities/';
export async function abilityAnimationResources(selected,personalIcons=[]){
  const personal=personalIcons.length>0;
  if(!selected?.length&&!personal)return [];
  if(selected.length>limit)throw Error('В одном игровом HUD можно включить до восьми анимированных способностей.');
  // The dynamic import keeps the ordinary static icon route independent of this module.
  const {abilityByKey}=await import('./abilities-pack.js');
  const [xml,css]=await Promise.all([template((personal?'ability-personal-':'ability-motion-')+selected.length+'.vxml_c'),template('ability-motion.vcss_c')]);
  const resources=[],rules=[],seen=new Set(),bound=new Set();
  const scope=personal?'.IsLocalHero ':'';
  for(const [i,entry] of selected.entries()){
    const ability=abilityByKey.get(entry.key);
    if(!ability||seen.has(ability.key)||!Array.isArray(ability.uses)||!ability.uses.length)throw Error('Неизвестная или повторная анимация способности.');
    seen.add(ability.key);
    const digest=await hashKey(ability.key),sheet=await sprite(entry.gif);
    resources.push({path:texturePrefix+digest+'_png.vtex_c',data:sheet.data});
    replace(xml,('ds_motion_sheet_'+i).padEnd(64,'_'),digest);
    replace(xml,'DStm00'+i,String(sheet.interval).padStart(5,'0')+'ms');
    for(const name of ability.uses){
      if(!/^[a-z0-9_]+$/.test(name)||bound.has(name))throw Error('Нельзя однозначно сопоставить анимацию со способностью.');
      bound.add(name);rules.push(scope+'.'+name+' #AbilityImage #DotaStudioAbilityMotion'+i+'{visibility:visible;}');
    }
  }
  if(personal){
    rules.unshift('#DotaStudioPersonalIcon{width:100%;height:100%;ignore-parent-flow:true;visibility:collapse;background-size:100% 100%;background-repeat:no-repeat;}');
    for(const {key} of personalIcons){
      const names=abilityByKey.get(key).uses;
      const selectors=names.map(name=>scope+'.'+name+' #AbilityImage #DotaStudioPersonalIcon');
      rules.push(selectors.join(',')+'{visibility:visible;background-image:url("s2r://'+personalPrefix+key+'_png.vtex");}');
    }
    // A separate unit-inspection panel can coexist with the main HUD.
    for(const cls of ['QueryUnit','IsLocalPlayerSpectating']){
      for(const id of ['DotaStudioPersonalIcon',...selected.map((_,i)=>'DotaStudioAbilityMotion'+i)]){
        rules.push('.'+cls+' #abilities #AbilityImage #'+id+'{visibility:collapse;}');
      }
    }
  }
  let styled=css;
  if(personal){
    const slot='/*DS_ABILITY_MOTION_RULES*/';
    styled=rewriteBlocks(css,(tag,data)=>{
      if(tag!=='DATA')return data;
      const marker=new TextDecoder('latin1').decode(data).lastIndexOf(slot);
      if(marker<0||marker+4096!==data.length)throw Error('Изменился шаблон стилей способностей.');
      const tail=ascii.encode(rules.join('')),out=new Uint8Array(marker+tail.length);
      out.set(data.subarray(0,marker));out.set(tail,marker);return out;
    });
    styled=addImageDependencies(styled,personalIcons.map(({key})=>personalPrefix+key+'_png.vtex'));
  }else replace(css,'/*DS_ABILITY_MOTION_RULES*/',rules.join(''),4096);
  const compiled=addImageDependencies(xml,resources.map(r=>r.path.slice(0,-2)));
  return [{path:layout,data:compiled},{path:style,data:styled},...resources];
}

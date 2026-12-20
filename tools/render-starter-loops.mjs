// Usage: node tools/render-starter-loops.mjs path/to/original-pngs [ffmpeg.exe]
// Art is held still. Only a separate field of motes travels through space.
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
const dir=fileURLToPath(new URL('../designer/assets/',import.meta.url));
const [src,ffmpeg='ffmpeg']=process.argv.slice(2);
const w=1600,h=900,frames=192,rate=24,tau=2*Math.PI;
const args=['-nostdin','-hide_banner','-v','error','-y'];
async function render(id){
  const fire=id==='cinder', image=join(src,id+'.png');
  execFileSync(ffmpeg,[...args,'-i',image,'-c:v','libwebp','-quality','94','-frames:v','1',join(dir,id+'.webp')]);
  const encoder=spawn(ffmpeg,[...args,'-loop','1','-framerate',String(rate),'-i',image,
    '-f','rawvideo','-pix_fmt','rgba','-s',w+'x'+h,'-framerate',String(rate),'-i','pipe:0',
    '-filter_complex','[0:v]scale=1600:900:flags=lanczos,setsar=1[back];[back][1:v]overlay=shortest=1:format=auto,format=yuv420p',
    '-frames:v',String(frames),'-an','-c:v','libvpx-vp9','-pix_fmt','yuv420p','-row-mt','1','-threads','4',
    '-tile-columns','1','-deadline','good','-cpu-used','3','-b:v','0','-crf','20','-g',String(frames),join(dir,id+'.webm')],
    {stdio:['pipe','ignore','inherit'],windowsHide:true});
  const finished=once(encoder,'exit');
  let seed=fire?207:873;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const dust=Array.from({length:fire?104:67},()=>({
    x:rnd()*w,y:fire?490+rnd()*420:238+rnd()*542,
    phase:rnd(),drift:rnd()*tau,radius:.55+rnd()**3*1.72,
    lift:fire?83+rnd()*185:24+rnd()*69,turn:rnd()<.6?1:2,
    colour:fire?[255,111+Math.round(rnd()*90),52]:rnd()<.6?[116,246,255]:[255,226,145]
  }));
  const pixels=Buffer.alloc(w*h*4);
  for(let f=0;f<frames;f++){
    pixels.fill(0);
    for(const p of dust){
      // Each particle enters and leaves invisibly, including across the loop boundary.
      const t=(f/frames+p.phase)%1, a=tau*t*p.turn+p.drift;
      const x=p.x+(fire?-t*p.lift*.37:13*Math.sin(a*.5))+Math.cos(a)*7;
      const y=p.y-p.lift*t+Math.sin(a)*6, r=p.radius;
      const energy=Math.sin(t*Math.PI)**2*(.76+.2*Math.cos(a*2));
      for(let j=Math.max(0,Math.floor(y-7*r));j<Math.min(h,y+7*r);j++){
        for(let i=Math.max(0,Math.floor(x-7*r));i<Math.min(w,x+7*r);i++){
          const v=(j-y)/r,u=(i-x)/r-(fire?.36*v:0),b=u*u+v*v*(fire?.43:1);
          const alpha=Math.round(255*energy*(.84*Math.exp(-b)+.16*Math.exp(-b*.075)));
          const off=(j*w+i)*4;
          if(alpha>pixels[off+3]){
            pixels[off]=p.colour[0];pixels[off+1]=p.colour[1];pixels[off+2]=p.colour[2];pixels[off+3]=alpha;
          }
        }
      }
    }
    if(!encoder.stdin.write(pixels))await once(encoder.stdin,'drain');
  }
  encoder.stdin.end();
  if((await finished)[0]!==0)throw Error('Could not render '+id);
  console.log(id,frames,'frames');
}
for(const id of ['tide','cinder'])await render(id);

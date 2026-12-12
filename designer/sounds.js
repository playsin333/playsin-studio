import {voiceGroups} from './hero-voices.js';
import {heroCatalog} from './abilities-pack.js';
import {prepareSound,soundEvents} from './sound-pack.js';

const packEvents=new Set([
  'announcer_1stblood_01',
  'announcer_kill_dominate_01',
  'announcer_kill_double_01',
  'announcer_kill_godlike_01',
  'announcer_kill_holy_01',
  'announcer_kill_mega_01',
  'announcer_kill_monster_01',
  'announcer_kill_rampage_01',
  'announcer_kill_spree_01',
  'announcer_kill_triple_01',
  'announcer_kill_ultra_01',
  'announcer_kill_unstop_01',
  'announcer_kill_wicked_01',
  'announcer_ownage_01',
]);

export async function bindSounds(storage){
  const q=id=>document.getElementById(id);
  const list=q('soundEventList'),volume=q('soundVolume'),file=q('soundFile'),play=q('soundPlay');
  let records=await storage('readonly',s=>s.get('soundOverrides'))||{},key=Object.keys(soundEvents)[0],busy=false,url=null;
  const audio=new Audio(),hero=q('voiceHero'),query=q('voiceQuery'),more=q('voiceMore');
  const standard=Object.keys(soundEvents).filter(k=>!k.startsWith('vo/'));
  const heroNames=new Map(heroCatalog.map(h=>[h.key,h.title]));
  for(const id of Object.keys(voiceGroups).sort((a,b)=>heroNames.get(a).localeCompare(heroNames.get(b))))hero.add(new Option(heroNames.get(id),id));
  const preview=new Audio(),sample=q('listenPreset'),wave=q('waveform'),changed=q('soundChanged');
  preview.preload='none';audio.preload='none';
  let limit=48,lastChange=null,paintToken=0;
  async function plot(record){
    const token=++paintToken;
    wave.hidden=true;q('waveHint').hidden=false;
    if(!record)return;
    const pcm=new Int16Array(await record.media.slice(44).arrayBuffer());
    if(token!==paintToken)return;
    const ctx=wave.getContext('2d'),mid=wave.height/2;
    ctx.clearRect(0,0,wave.width,wave.height);
    ctx.fillStyle=getComputedStyle(document.body).getPropertyValue('--accent').trim()||'#66e4bc';
    const bars=150,step=wave.width/bars;
    for(let i=0;i<bars;i++){
      const end=Math.floor((i+1)*pcm.length/bars);
      let peak=0;
      for(let j=Math.floor(i*pcm.length/bars);j<end;j++)peak=Math.max(peak,Math.abs(pcm[j]));
      const h=Math.max(2,Math.round((mid-4)*Math.sqrt(peak/32768)));
      ctx.fillRect(Math.floor(i*step),mid-h,4,h*2);
    }
    wave.hidden=false;q('waveHint').hidden=true;
  }
  wave.onclick=e=>{
    if(Number.isFinite(audio.duration))audio.currentTime=Math.max(0,Math.min(1,e.offsetX/wave.clientWidth))*audio.duration;
  };
  preview.onplay=preview.onpause=preview.onended=()=>{sample.textContent=preview.paused||preview.ended?'Послушать пример':'Остановить пример'};
  sample.onclick=async()=>{
    if(!preview.paused){stop();return}
    stop();note('');
    preview.src=new URL('./assets/pak45/'+key+'.mp3',import.meta.url);
    try{await preview.play()}catch(e){if(e.name!=='AbortError')note('Не удалось воспроизвести пример.')}
  };
  function matches(){
    const keys=hero.value?voiceGroups[hero.value].map(stem=>'vo/'+hero.value+'/'+stem):standard;
    const words=query.value.trim().toLowerCase().split(/\s+/);
    return keys.filter(k=>(!changed.checked||records[k])&&words.every(w=>(soundEvents[k]+' '+k).toLowerCase().includes(w)));
  }
  function filter(){limit=48;key=matches()[0]||'';note('');draw()}
  query.oninput=hero.onchange=changed.onchange=filter;more.onclick=()=>{limit+=48;draw()};

  function note(message){q('soundStatus').textContent=message}
  function stop(){preview.pause();preview.currentTime=0;audio.pause();audio.currentTime=0;play.textContent='Прослушать'}
  function draw(){
    stop();audio.removeAttribute('src');audio.load();
    if(url)URL.revokeObjectURL(url);url=null;
    const keys=matches();
    if(!keys.includes(key))key=keys[0]||'';
    changed.disabled=busy;
    q('soundCount').textContent=keys.length+' из '+(hero.value?voiceGroups[hero.value].length:standard.length);
    sample.hidden=!packEvents.has(key);sample.disabled=busy;
    q('undoSound').disabled=busy||!lastChange;
    more.hidden=keys.length<=limit;
    q('soundChoose').closest('.sound-details').hidden=!key;
    const preset=q('femaleVoice');preset.hidden=!packEvents.has(key);preset.disabled=busy;
    q('femaleVoicePack').disabled=busy;
    const record=records[key];
    plot(record).catch(()=>{wave.hidden=true;q('waveHint').hidden=false});
    if(record){
      url=URL.createObjectURL(record.media);audio.src=url;
      q('soundFileName').textContent=record.name+' · '+((record.media.size-44)/176400).toLocaleString('ru-RU',{maximumFractionDigits:2})+' с';
    }else {q('soundFileName').textContent='Штатный звук Dota 2';if(key.startsWith('vo/'))audio.src='/voice-preview/'+key.slice(3);}
    q('soundCurrent').textContent=soundEvents[key]||'';
    audio.volume=(record?.volume??100)/100;
    volume.value=record?.volume??100;q('soundGain').textContent=volume.value+'%';
    volume.disabled=q('soundReset').disabled=busy||!record;
    play.disabled=busy||(!record&&!key.startsWith('vo/'));
    file.disabled=busy;q('soundChoose').disabled=busy;
    list.replaceChildren();
    if(!keys.length)list.textContent='Совпадений нет';
    for(const id of keys.slice(0,limit)){
      const title=soundEvents[id];
      const button=document.createElement('button');button.type='button';button.dataset.event=id;button.disabled=busy;
      button.setAttribute('aria-pressed',String(id===key));button.textContent=title;
      button.title=title;
      if(records[id]){const tag=document.createElement('small');tag.textContent='Заменён';button.append(tag)}
      button.onclick=()=>{key=id;note('');draw()};list.append(button);
    }
    document.dispatchEvent(new CustomEvent('studio-sounds-change',{detail:{count:Object.keys(records).length}}));
  }
  async function saveChanges(changes,undo=false){
    let next;
    await storage('readwrite',s=>{
      const request=s.get('soundOverrides');
      request.onsuccess=()=>{
        next={...(request.result||{})};
        for(const [id,record] of changes){
          if(record)next[id]=record;else delete next[id];
        }
        s.put(next,'soundOverrides');
      };
      return request;
    });
    lastChange=undo?null:changes.map(([id])=>[id,records[id]||null]);
    records=next;
  }
  const save=(id,record)=>saveChanges([[id,record]]);
  async function change(fn){
    if(busy)return;busy=true;hero.disabled=query.disabled=true;draw();
    try{await fn()}catch(e){note(e.message||'Не удалось сохранить звук.')}
    finally{busy=false;hero.disabled=query.disabled=false;draw()}
  }
  async function usePack(ids){
    const changes=[];
    for(const id of ids){
      const response=await fetch(new URL('./assets/pak45/'+id+'.mp3',import.meta.url));
      if(!response.ok)throw Error('Не удалось загрузить '+soundEvents[id]+'.');
      const media=await prepareSound(await response.blob());
      changes.push([id,{name:'Женская озвучка · '+soundEvents[id],media,volume:records[id]?.volume??100}]);
    }
    await saveChanges(changes);
    note(ids.length===1?'Реплика добавлена в сборку.':'В сборку добавлены все 14 реплик.');
  }
  q('femaleVoice').onclick=()=>change(()=>usePack([key]));
  q('femaleVoicePack').onclick=()=>change(()=>usePack([...packEvents]));
  q('soundChoose').onclick=()=>file.click();
  q('undoSound').onclick=()=>change(async()=>{if(lastChange){await saveChanges(lastChange,true);note('Изменение отменено.')}});
  file.onchange=()=>{const selected=file.files[0];file.value='';if(selected)upload(selected)};
  const drop=document.querySelector('.sound-details');
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('receiving')};
  drop.ondragleave=e=>{if(!drop.contains(e.relatedTarget))drop.classList.remove('receiving')};
  drop.ondrop=e=>{e.preventDefault();drop.classList.remove('receiving');if(e.dataTransfer.files[0])upload(e.dataTransfer.files[0])};
  function upload(selected){
    if(!key||busy)return;
    const id=key;
    change(async()=>{
      note('Подготовка аудио…');
      const media=await prepareSound(selected);
      const name=(selected.name.split(/[\\/]/).pop()||'Звук').slice(0,150);
      await save(id,{name,media,volume:records[id]?.volume??100});note('Звук добавлен в сборку.');
    });
  };
  volume.oninput=()=>{audio.volume=Number(volume.value)/100;q('soundGain').textContent=volume.value+'%'};
  volume.onchange=()=>{
    const id=key,percent=Number(volume.value);
    change(async()=>{await save(id,{...records[id],volume:percent});note('Громкость сохранена.')});
  };
  q('soundReset').onclick=()=>{const id=key;change(async()=>{await save(id,null);note('Замена убрана из следующей сборки.')})};
  play.onclick=async()=>{
    if(!audio.paused){stop();return}
    preview.pause();note('');
    try{await audio.play()}catch(e){
      if(e.name!=='AbortError')note(records[key]?'Не удалось воспроизвести аудио.':'Для прослушивания оригинала нужны игровые файлы Dota 2. Свой звук можно добавить и без игры.');
    }
  };
  audio.onplay=audio.onpause=audio.onended=()=>{play.textContent=audio.paused||audio.ended?'Прослушать':'Остановить'};
  document.addEventListener('studio-preview-refresh',()=>{if(document.body.dataset.page!=='sounds')stop()});
  window.addEventListener('pagehide',()=>{stop();if(url)URL.revokeObjectURL(url)});
  draw();
}

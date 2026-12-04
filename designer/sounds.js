import {voiceGroups} from './hero-voices.js';
import {heroCatalog} from './abilities-pack.js';
import {prepareSound,soundEvents} from './sound-pack.js';

export async function bindSounds(storage){
  const q=id=>document.getElementById(id);
  const list=q('soundEventList'),volume=q('soundVolume'),file=q('soundFile'),play=q('soundPlay');
  let records=await storage('readonly',s=>s.get('soundOverrides'))||{},key=Object.keys(soundEvents)[0],busy=false,url=null;
  const audio=new Audio(),hero=q('voiceHero'),query=q('voiceQuery'),more=q('voiceMore');
  const standard=Object.keys(soundEvents).filter(k=>!k.startsWith('vo/'));
  const heroNames=new Map(heroCatalog.map(h=>[h.key,h.title]));
  for(const id of Object.keys(voiceGroups).sort((a,b)=>heroNames.get(a).localeCompare(heroNames.get(b))))hero.add(new Option(heroNames.get(id),id));
  let limit=48;
  function matches(){
    const keys=hero.value?voiceGroups[hero.value].map(stem=>'vo/'+hero.value+'/'+stem):standard;
    const words=query.value.trim().toLowerCase().split(/\s+/);
    return keys.filter(k=>words.every(w=>(soundEvents[k]+' '+k).toLowerCase().includes(w)));
  }
  function filter(){limit=48;key=matches()[0]||'';note('');draw()}
  query.oninput=hero.onchange=filter;more.onclick=()=>{limit+=48;draw()};

  function note(message){q('soundStatus').textContent=message}
  function stop(){audio.pause();audio.currentTime=0;play.textContent='Прослушать'}
  function draw(){
    stop();audio.removeAttribute('src');audio.load();
    if(url)URL.revokeObjectURL(url);url=null;
    const keys=matches();more.hidden=keys.length<=limit;
    q('soundChoose').closest('.sound-details').hidden=!key;
    const record=records[key];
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
      if(records[id]){const tag=document.createElement('small');tag.textContent='Заменён';button.append(tag)}
      button.onclick=()=>{key=id;note('');draw()};list.append(button);
    }
    document.dispatchEvent(new CustomEvent('studio-sounds-change',{detail:{count:Object.keys(records).length}}));
  }
  async function save(id,record){
    let next;
    await storage('readwrite',s=>{
      const request=s.get('soundOverrides');
      request.onsuccess=()=>{
        next={...(request.result||{})};
        if(record)next[id]=record;else delete next[id];
        s.put(next,'soundOverrides');
      };
      return request;
    });
    records=next;
  }
  async function change(fn){
    if(busy)return;busy=true;hero.disabled=query.disabled=true;draw();
    try{await fn()}catch(e){note(e.message||'Не удалось сохранить звук.')}
    finally{busy=false;hero.disabled=query.disabled=false;draw()}
  }
  q('soundChoose').onclick=()=>file.click();
  file.onchange=()=>{
    const selected=file.files[0];file.value='';if(!selected)return;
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
  play.onclick=async()=>{if(!audio.paused){stop();return}try{await audio.play()}catch{note('Не удалось воспроизвести аудио.')}};
  audio.onplay=audio.onpause=audio.onended=()=>{play.textContent=audio.paused||audio.ended?'Прослушать':'Остановить'};
  document.addEventListener('studio-preview-refresh',()=>{if(document.body.dataset.page!=='sounds')stop()});
  window.addEventListener('pagehide',()=>{stop();if(url)URL.revokeObjectURL(url)});
  draw();
}

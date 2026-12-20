import {ico,range,toggle} from './view.js';
import {general,cues,modes,cuePreset,audioGain} from './audio-model.js';

const eq=['Стандартный','Чёткий','Мягкий'];
const eqSelect=(key,mode)=>`<label class="option">${mode?'Эквалайзер режима':'Эквалайзер'}<select id="${key}">
  ${mode?'<option value="-1">Как в общих</option>':''}${eq.map((s,i)=>`<option value="${i}">${s}</option>`).join('')}</select></label>`;
const generalPanel=`<h2>Громкость</h2>${general.map(([key,title])=>range(key,title,0,100)).join('')}
  <div class="mixSettings"><h2>Наушники</h2>
  ${eqSelect('snd_headphone_eq',false)}
  ${range('snd_spatialize_lerp','Изоляция боковых каналов',0,100)}
  ${toggle('snd_steamaudio_enable_perspective_correction','Коррекция перспективы')}
  </div><div class="mixSettings">
  ${toggle('snd_mute_losefocus','Без звука при сворачивании')}
  ${toggle('snd_mute_mvp_music_live_players','Не играть гимн MVP','Пока в обеих командах есть живые игроки')}
  </div>`;
const speaker=`<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h4l5-4v14l-5-4H3z"/><path class="onAir" d="M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/><path class="muted" d="m16 10 5 5m0-5-5 5"/></svg>`;
const track=(key,name)=>`<div class="soundRow" data-mix="${key}">
    <button class="cueMute" data-mute="${key}">${speaker}</button>
    <label for="${key}">${name}</label>
    <input type="range" min="0" max="100" step="1" id="${key}">
    <output for="${key}" id="${key}Value"></output>
  </div>`;

export function mixer({q,all,update,current,draw,notify}){
  let mode=0,backup=null,audio=null,node=null,timer,playId=0;
  const levels=new Map();
  function stop(){
    playId++;clearTimeout(timer);
    if(node){node.disconnect();node=null}
    const b=q('#soundCheck');if(b)b.setAttribute('aria-pressed','false');
    if(audio?.state==='running')audio.suspend().catch(()=>{});
  }
  window.addEventListener('blur',stop);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
  async function listen(){
    if(node){stop();return}
    const v=current(),key='snd_tensecondwarning_volume'+modes[mode][0];
    const level=Math.sqrt(v.volume*v.snd_musicvolume*v[key]);
    if(!level)return;
    const button=q('#soundCheck'),id=++playId;
    try{
      audio??=new AudioContext();
      await audio.resume();
      if(id!==playId){if(!node&&audio.state==='running')audio.suspend().catch(()=>{});return}
      if(!button?.isConnected||q('#configPage').hidden||document.hidden){stop();return}
      // A quiet original two-tone cue. No game files, speakers or microphone controls.
      const bus=audio.createGain();node=bus;bus.gain.value=.17*level;
      bus.connect(audio.destination);button.setAttribute('aria-pressed','true');
      [622.25,830.61].forEach((frequency,i)=>{
        const start=audio.currentTime+.03+i*.19,osc=audio.createOscillator(),gain=audio.createGain();
        osc.type='sine';osc.frequency.value=frequency;
        gain.gain.setValueAtTime(0,start);
        gain.gain.linearRampToValueAtTime(.9,start+.018);
        gain.gain.exponentialRampToValueAtTime(.001,start+.28);
        osc.connect(gain);gain.connect(bus);osc.start(start);osc.stop(start+.31);
      });
      timer=setTimeout(stop,650);
    }catch{if(id!==playId)return;stop();notify('Не удалось воспроизвести сигнал Studio.',true)}
  }
  function apply(values){
    for(const [key,value] of Object.entries(values))update(key,value);
    draw();
  }
  function show(){
    const [suffix,,override]=modes[mode];
    q('#fields').innerHTML=generalPanel;
    q('#sim').innerHTML=`<div class="soundBody">
      <div class="mixTop"><h2>Музыка по событиям</h2>
        <select id="mixMode" aria-label="Игровой режим">${modes.map(([,name],i)=>`<option value="${i}">${name}</option>`).join('')}</select>
      </div>
      <div class="mixActions">
        <button data-mix-preset="warning" title="Оставить только предупреждение за 10 секунд на 25%">Только 10 с</button>
        <button data-mix-preset="calm">Тихая музыка</button>
        <button data-mix-preset="silent">Без музыки</button>
        <button class="icon" id="undoMix" title="Отменить набор" aria-label="Отменить набор">${ico('undo',17)}</button>
      </div>
      <div class="mixWarning" hidden><span></span><button id="unmuteMusic">Музыка на 30%</button></div>
      <div class="cueList">${cues.map(([k,n])=>track(k+suffix,n)).join('')}</div>
      <div class="mixModeEq">${override?eqSelect(override,true):''}</div>
      <div class="listenBox"><button id="soundCheck" class="outline" aria-pressed="false">${ico('play',15)}Сигнал 10 с</button>
        <small>Два коротких тона с учётом общей громкости, музыки и уровня «Последних 10 секунд».</small></div>
      <small id="mixScope"></small></div>`;
    q('#mixMode').value=String(mode);
    q('#mixMode').onchange=e=>{stop();mode=+e.target.value;backup=null;show();draw()};
    q('#sim').oninput=e=>{
      const el=e.target;
      if(el.type==='range'){stop();update(el.id,audioGain(el.id,el.value));draw()}
      else if(el.id===override&&override){update(override,+el.value);draw()}
    };
    for(const b of all('[data-mute]')){
      b.onclick=()=>{
        stop();
        const key=b.dataset.mute,n=current()[key];
        if(n)levels.set(key,n);
        apply({[key]:n?0:levels.get(key)??.04});
      };
    }
    for(const b of all('[data-mix-preset]'))b.onclick=()=>{
      stop();
      const values=cuePreset(mode,b.dataset.mixPreset),v=current();
      if(Object.entries(values).every(([k,n])=>v[k]===n))return;
      backup=Object.fromEntries(Object.keys(values).map(k=>[k,v[k]]));
      apply(values);
    };
    q('#undoMix').onclick=()=>{if(backup){stop();const old=backup;backup=null;apply(old)}};
    q('#soundCheck').onclick=listen;
    q('#unmuteMusic').onclick=()=>apply({snd_musicvolume:audioGain('snd_musicvolume',30)});
  }
  function refresh(v,keys){
    const danger=q('.mixWarning');
    danger.hidden=!!(v.volume&&v.snd_musicvolume);
    danger.querySelector('span').textContent=!v.volume?'Общая громкость на нуле. Звуки игры выключены.':'Музыка выключена во всех режимах.';
    q('#unmuteMusic').hidden=!!v.snd_musicvolume||!v.volume;
    q('#undoMix').disabled=!backup;
    for(const row of all('[data-mix]')){
      const key=row.dataset.mix,n=v[key],b=row.querySelector('button'),name=row.querySelector('label').textContent;
      const title=(n?'Выключить':'Включить')+' · '+name;
      b.title=title;b.setAttribute('aria-label',title);b.setAttribute('aria-pressed',String(!n));
      row.classList.toggle('isMuted',!n);
    }
    const warn='snd_tensecondwarning_volume'+modes[mode][0];
    q('#soundCheck').disabled=!(v[warn]&&v.volume&&v.snd_musicvolume);
    q('#soundCheck').title=!v[warn]?'Подними громкость «Последние 10 секунд»':danger.hidden?'Послушать пример':'Увеличь общую громкость и громкость музыки';
    const touched=modes.filter(([suffix,,eq])=>keys.includes(eq)||cues.some(([key])=>keys.includes(key+suffix)));
    q('#mixScope').textContent=touched.length?'В CFG войдут настройки музыки для '+(touched.length===1?'режима':'режимов')+' «'+touched.map(([,title])=>title).join('», «')+'».':'Наборы меняют музыку выбранного режима. Общие настройки справа действуют во всех режимах.';
    for(const b of all('[data-mix-preset]')){
      const matches=Object.entries(cuePreset(mode,b.dataset.mixPreset)).every(([key,target])=>v[key]===target);
      b.setAttribute('aria-pressed',String(matches));
    }
  }
  return {show,refresh,stop,reset(){backup=null;levels.clear();stop()}};
}

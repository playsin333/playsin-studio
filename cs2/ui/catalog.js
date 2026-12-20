import {ico} from './view.js';
import {players} from './profiles.js';
import {leaders,clubs,individualSource,clubSource,fromPlayer,lookup} from './player-data.js';
import {reticleSVG} from './reticle.js';

const link=(url,caption)=>`<a href="${url}" target="_blank" rel="noopener noreferrer">${caption} ↗</a>`;
const num=value=>String(value).padStart(2,'0');
const sight=p=>`<span class="sightSample">${reticleSVG(fromPlayer(p).aim)}</span>`;
const rank=p=>p.rank?`<span class="personalRank" title="Место в личном рейтинге HLTV за 2025 год">${num(p.rank)}</span>`:'';
const meta=p=>p.res.replace('x','×')+' · '+p.dpi+' DPI';
const starsKey='cs2.pro.stars';
function favorites(){
  try{
    const list=JSON.parse(localStorage.getItem(starsKey)||'[]');
    return new Set(players.filter(p=>list.includes(p.id)).map(p=>p.id));
  }catch{return new Set()}
}
const info=p=>`${p.name} · ${p.date} · ${meta(p)}`;
const shortlist=(p,compact,active)=>`<button data-pro="${p.id}" aria-pressed="${active}" title="${info(p)}">
  ${rank(p)}${sight(p)}<span class="quickName">${p.name}${compact?'':`<small>${meta(p)}</small>`}</span></button>`;

export function playerCard(p){
  const [length,thickness,gap,r,g,b,,,,height]=p.aim;
  const color='#'+[r,g,b].map(n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
  const stats=[['Мышь',p.dpi+' DPI'],['Чувствительность',p.mouse[0]],['eDPI',+(p.dpi*p.mouse[0]).toFixed(2)],['Разрешение',p.res.replace('x','×')]];
  const geometry=[['Длина',length],['Толщина',thickness],['Зазор',gap]];
  const subtitle=[p.team,p.rank?'№ '+p.rank+' HLTV 2025':''].filter(Boolean).join(' · ');
  return `<div class="proCard">
    <div class="proIdentity">${sight(p)}<div><h2>${p.name}</h2><small>${subtitle||p.match}</small></div>
      <div class="proOrigin">${link(p.source,'ProSettings · '+p.date)}${subtitle?`<small>${p.match}</small>`:''}</div>
    </div>
    <div class="sightReadout" title="Размеры при высоте экрана ${height} пикс.">
      <span class="colorSample" style="--sight:${color}">${color}</span>
      ${geometry.map(([key,value])=>`<span>${key} <b>${value}</b></span>`).join('')}
      <span class="sightHeight">${height}p</span>
    </div>
    <div class="stats">${stats.map(([k,v])=>`<div><small>${k}</small><strong>${v}</strong></div>`).join('')}</div>
  </div>`;
}

export function paintLeaders({q,all,p,compact,select}){
  const panel=q('#profilesPage');
  panel.innerHTML=`<div class="panel rosterPanel">
    <div class="panelHead">
      <h2>${compact?'Быстрый выбор прицела':'Профили игроков'}</h2>
      <span class="rankingRef">${link(individualSource,'Топ-10 HLTV · 2025')}</span>
      ${compact?`<span id="currentSight">${link(p.source,p.name+' · '+p.date)}</span>`:''}
      <button class="outline" id="openCatalog" aria-haspopup="dialog">${ico('users',17)}Все игроки <span>${players.length}</span>${ico('next',14)}</button>
    </div>
    <div class="roster ${compact?'compact':''}">${leaders.map(x=>shortlist(x,compact,x===p)).join('')}</div>
  </div>`;
  for(const btn of all('.roster [data-pro]'))btn.onclick=()=>select(btn.dataset.pro);
  q('#openCatalog').onclick=()=>openCatalog(panel,p,select);
}

export function showCurrentAim(q,all,p,current){
  const active=Object.entries(fromPlayer(p).aim).every(([k,n])=>n===current[k]);
  for(const btn of all('.roster [data-pro]'))btn.setAttribute('aria-pressed',String(active&&btn.dataset.pro===p.id));
  q('#currentSight').hidden=!active;
}

function openCatalog(panel,p,select){
  const dialog=document.createElement('dialog');
  dialog.className='playerLibrary';
  dialog.setAttribute('aria-labelledby','libraryTitle');
  const stars=favorites();
  const state={mode:'all',query:'',team:'',stars};
  const tabs=[['all','Все',players.length],['ranking','Топ-20 игроков',null],['teams','Топ-20 команд',null],['stars','Избранное',stars.size]];
  dialog.innerHTML=`<div class="libraryWindow">
    <header><h2 id="libraryTitle">Каталог игроков</h2><button class="icon" id="closeCatalog" title="Закрыть" aria-label="Закрыть">${ico('close',20)}</button></header>
    <div class="libraryBar">
      <div class="libraryTabs" role="group" aria-label="Список игроков">
        ${tabs.map(([key,name,count])=>`<button data-list="${key}">${name}${count==null?'':` <span>${count}</span>`}</button>`).join('')}
      </div>
      <label class="findPlayer">${ico('search',17)}<input id="findPlayer" type="search" autofocus placeholder="Ник или команда" aria-label="Ник или команда" autocomplete="off" maxlength="70"></label>
    </div>
    <div class="libraryInfo"><span id="listSource"></span>
      <select id="teamFilter" aria-label="Команда" hidden><option value="">Все команды</option>
        ${clubs.map(([n,team])=>`<option value="${n}">${n}. ${team}</option>`).join('')}
      </select>
      <small id="foundPlayers" role="status"></small>
    </div>
    <div id="listResults"></div>
  </div>`;
  const find=s=>dialog.querySelector(s);
  const results=find('#listResults'),query=find('#findPlayer'),teams=find('#teamFilter');
  function item(x){
    const pinned=stars.has(x.id);
    return `<div class="libraryEntry">
      <button data-player="${x.id}" aria-pressed="${x===p}" title="${info(x)}">
        ${sight(x)}<span class="entryName"><strong>${state.mode==='ranking'?rank(x):''}${x.name}</strong>
        <small>${state.mode==='teams'?meta(x):[x.team,x.dpi+' DPI'].filter(Boolean).join(' · ')}</small></span>
      </button>
      <button class="pinPlayer" data-pin="${x.id}" title="${pinned?'Убрать из избранного':'В избранное'}" aria-label="${x.name} в избранном" aria-pressed="${pinned}">${ico('star',16)}</button>
    </div>`;
  }
  function drawList(reset=true){
    const group=state.mode==='teams',personal=state.mode==='ranking';
    dialog.dataset.view=state.mode;
    const list=lookup(state);
    const top=reset?0:results.scrollTop;
    for(const tab of dialog.querySelectorAll('[data-list]'))tab.setAttribute('aria-pressed',String(tab.dataset.list===state.mode));
    find('[data-list=stars] span').textContent=stars.size;
    teams.hidden=!group;
    find('#listSource').innerHTML=group?link(clubSource,'Составы HLTV · 14.12.2026'):personal?link(individualSource,'Личный рейтинг HLTV · 2025'):'Настройки ProSettings · 20.12.2026';
    find('#foundPlayers').textContent='Найдено '+list.length;
    const grid=rows=>`<div class="playerGrid">${rows.map(item).join('')}</div>`;
    if(!list.length){
      const empty=state.mode==='stars'&&!stars.size;
      results.innerHTML=`<div class="playerEmpty">${ico(empty?'star':'search',24)}
        <strong>${empty?'В избранном пока пусто':'Ничего не найдено'}</strong>
        <span>${empty?'Нажми звезду рядом с ником в каталоге.':'Попробуй другой ник или убери фильтры.'}</span>
        <button class="outline" data-reset>Показать всех</button></div>`;
    }else if(group){
      results.innerHTML=clubs.map(([n,team])=>{
        const roster=list.filter(x=>x.teamRank===n);
        return roster.length?`<section><h3><span>${num(n)}</span> ${team}</h3>${grid(roster)}</section>`:'';
      }).join('');
    }else results.innerHTML=grid(list);
    results.scrollTop=top;
  }
  function switchList(mode){
    state.mode=mode;query.value=state.query='';teams.value=state.team='';drawList();
  }
  dialog.onclick=e=>{
    if(e.target===dialog){dialog.close();return}
    const btn=e.target.closest('button');
    if(!btn)return;
    const {list,player,pin}=btn.dataset;
    if(btn.id==='closeCatalog')dialog.close();
    else if(list)switchList(list);
    else if(btn.hasAttribute('data-reset'))switchList('all');
    else if(player){dialog.close();select(player)}
    else if(pin){
      if(stars.has(pin))stars.delete(pin);else stars.add(pin);
      localStorage.setItem(starsKey,JSON.stringify([...stars]));
      drawList(false);
      (find(`[data-pin="${pin}"]`)||query).focus({preventScroll:true});
    }
  };
  query.oninput=()=>{state.query=query.value;drawList()};
  teams.onchange=()=>{state.team=teams.value;drawList()};
  dialog.onclose=()=>{dialog.remove();panel.querySelector('#openCatalog')?.focus({preventScroll:true})};
  drawList();panel.append(dialog);dialog.showModal();
}

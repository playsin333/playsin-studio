import {previewOptions,selection} from './gameplay.js';

const setting=(id,title,help,items)=>`<label class="prefRow"><span>${title}<small>${help}</small></span><select id="${id}">${items}</select></label>`;
const list=pairs=>pairs.map(([k,label])=>`<option value="${k}">${label}</option>`).join('');
export const preferencesMarkup=(ico,toggle)=>`
<section id="prefsPage" class="grid prefsGrid" hidden>
  <article class="panel prefsGroup">
    <div class="panelHead"><h2>Предпросмотр CS2</h2>${ico('lobby',20)}</div>
    ${setting('prefMap','Карта','Для прицела, оружия и радара',previewOptions.maps)}
    ${setting('prefGun','Оружие','Вид в редакторе',previewOptions.models)}
    ${setting('playRate','Видеофон','Частота кадров в лобби Studio',list([['normal','Как в ролике'],['slow','1 кадр в секунду'],['still','Начинать с паузы']]))}
    ${toggle('savePower','Пауза в фоне','Остановить видео в неактивном окне')}
    <div class="prefsBase"><button id="resetPrefs" class="link">${ico('reset',15)}Сбросить предпросмотр</button></div>
  </article>
  <article class="panel prefsGroup prefsTools">
    <div class="panelHead"><h2>Файлы и копии</h2><span class="fileStatus"><i id="led"></i><span id="brief">CS2</span></span></div>
    <button id="openChecks">${ico('check',19)}<span>Файлы игры<small>Состояние CS2 и восстановление Ancient</small></span>${ico('next',16)}</button>
    <button id="manageCopies">${ico('save',19)}<span>Мои копии<small>Прицел, чувствительность, HUD и графика</small></span>${ico('next',16)}</button>
    <button id="openHistory">${ico('clock',19)}<span>История CFG<small>Последние команды и откат</small></span>${ico('next',16)}</button>
  </article>
  <article id="tryGuide" class="panel prefsGroup sceneGuide" tabindex="-1">
    <div class="panelHead"><h2>Как открыть свой фон в CS2</h2>${ico('info',19)}</div>
    <ol><li>В библиотеке Steam открой свойства Counter-Strike 2 → «Доп. контент». Отметь Counter-Strike 2 Workshop Tools и дождись загрузки.</li>
    <li>Закрой CS2, оставь Steam открытым. В «Лобби → Фон» выбери ролик или фото, затем «CS2 · Workshop Tools» и «Открыть в мастерской».</li>
    <li>В окне Counter-Strike 2 выбери сцену «Ancient · день». Если впереди Asset Browser, переключись на игру через Alt+Tab.</li></ol>
    <p>Свой фон виден только в мастерской. Для Premier и FACEIT закрой CS2 и мастерскую, затем запусти обычную игру через Steam. Удалять инструменты не нужно.</p>
    <h3>Обычная CS2</h3>
    <p>Закрой игру, открой «Лобби → Карты» и нажми «Применить сцену» для выбранной карты. Если профилей Steam несколько, выбери карту в самой игре.</p>
    <div class="guideFooter"><p>Если после старой установки меню стало чёрным, открой «Файлы игры» и восстанови Ancient.</p><div>
      <a target="_blank" rel="noopener noreferrer" href="https://help.steampowered.com/ru/faqs/view/22C0-03D0-AE4B-04E8">Поддержка Steam ↗</a>
      <a target="_blank" rel="noopener noreferrer" href="https://support.faceit.com/hc/en-us/articles/360015788779-What-is-deemed-to-be-a-cheat">Правила FACEIT ↗</a>
    </div></div>
  </article>
</section>`;
export const checkMarkup=ico=>`
<section id="checkPage" hidden>
  <div class="recoveryBar">
   <button id="backPrefs" class="link">${ico('next',15)}К настройкам CS2</button>
   <div class="tabs recoveryTabs">
    <button data-panel="health">${ico('shield',17)}Состояние</button>
    <button data-panel="copies">${ico('save',16)}Мои копии</button>
    <button data-panel="cfg">${ico('clock',16)}История CFG</button>
   </div>
   <button class="outline" id="refresh">${ico('reset',16)}Обновить</button>
  </div>
  <div class="grid diagnostics" id="healthPane">
    <div class="left">
      <article class="panel details">
        <div class="panelHead"><h2>Установка CS2</h2><span id="healthLabel" class="healthLabel">Проверяю…</span></div>
        <dl>
          <div><dt>Версия клиента</dt><dd id="gameVersion">…</dd></div>
          <div><dt>Сцена в меню</dt><dd id="activeMap">…</dd></div>
          <div><dt>Дневной Ancient</dt><dd id="stock">…</dd></div>
          <div><dt>Файлы игры</dt><dd id="match">…</dd></div>
          <div><dt>Копия Ancient</dt><dd id="backupResult">…</dd></div>
          <div><dt>Журнал CS2</dt><dd id="logResult">…</dd></div>
          <div><dt>CS2</dt><dd id="gameRunning">…</dd></div>
        </dl>
        <div class="noticeLine">${ico('info',17)}<div id="reason"></div></div>
        <div class="checkActions"><button class="outline" id="restore" disabled>${ico('reset',17)}Восстановить Ancient</button>
          <button class="outline" id="backVideo" disabled>${ico('undo',17)}Откат видео</button></div>
        <small id="videoNote"></small>
      </article>
      <article class="panel details">
        <div class="panelHead"><h2>Файлы Studio</h2><button class="link" id="auditNow">Проверить ещё раз</button></div>
        <div class="auditItems" id="auditItems"></div>
        <p id="auditNote"></p><small id="missingAssets" hidden></small>
        <button id="repairAssets" class="outline" hidden>${ico('reset',16)}Восстановить изображения</button>
      </article>
    </div>
    <div class="left">
      <article class="panel details fileHelp">
        <h2>Как вернуть оригинал</h2>
        <p>Закрой CS2 и нажми «Восстановить» в лобби или «Восстановить Ancient» здесь. Studio проверит исходный файл и вернёт его на место.</p>
        <p>Обновление или проверка файлов в Steam могут вернуть стандартную сцену. Если оригинал недоступен, проверь целостность файлов игры в Steam.</p>
        <button id="howPreview" class="link">Как выбрать сцену ${ico('next',15)}</button>
      </article>
      <article class="panel details fileHelp">
        <h2>Что входит в сцену</h2>
        <p>Свой фон открывается только в Workshop Tools. В обычной CS2 доступны штатные сцены. Экспорт MP4 сохраняет ролик без агента и панелей меню.</p>
      </article>
    </div>
  </div>
  <div class="grid" id="copiesPane" hidden>
    <article class="panel details">
      <div class="panelHead"><h2>Сохранённые настройки</h2><button id="createCopy" class="accent">${ico('plus',17)}Создать копию</button></div>
      <p id="copySummary"></p>
      <div id="copiesList"></div>
      <p id="badCopies" hidden></p>
      <details id="changedSettings" hidden open>
        <summary>Отличия от выбранной копии</summary>
        <table><thead><tr><th>Настройка</th><th>Сейчас</th><th>В копии</th></tr></thead><tbody id="changedRows"></tbody></table>
      </details>
    </article>
    <div class="left">
      <article class="panel details copyTools">
        <div class="panelHead"><h2 id="copyTitle">Возврат настроек</h2>${ico('save',20)}</div>
        <p id="copyDiff">Создай копию или выбери её из списка.</p>
        <button id="copyQuick" class="accent wide" disabled>${ico('folder',17)}Подготовить CFG для CS2</button>
        <button id="copyFile" class="outline wide" disabled>${ico('download',17)}Сохранить CFG в файл</button>
        <button id="copyVideo" class="outline wide" disabled>${ico('video',17)}Восстановить графику</button>
        <small id="copyResult"></small>
      </article>
      <article class="panel details">
        <h2>Что входит в копию</h2>
        <p>Числовые настройки из последнего сохранённого профиля CS2. Изменения в открытой игре могут ещё не попасть в файл.</p>
        <p>CFG применяется через консоль. Качество графики восстанавливается отдельно, после подтверждения. Клавиши, DPI, разрешение и частота в копию не входят.</p>
      </article>
    </div>
  </div>
  <div id="cfgPane" hidden>
    <article class="panel details" id="cfgHistory" hidden>
      <h2>Последние CFG</h2>
      <p>Нажми на команду, чтобы скопировать её в консоль CS2. Команда с окончанием <code>_undo</code> возвращает найденные в профиле значения.</p>
      <div id="recentFiles"></div>
    </article>
    <article class="panel details" id="emptyHistory" hidden>
      <h2>Здесь появятся последние пять CFG</h2>
      <p>Выбери профиль игрока или настрой прицел и нажми «В папку CS2». Studio сохранит здесь команды для установки и отката.</p>
      <button class="outline" id="historyPros">Выбрать профиль ${ico('next',16)}</button>
    </article>
  </div>
</section>`;

const defaults={playRate:'normal',savePower:true};
const previewKey='cs2.preview.r5';
function read(){
  const init={...defaults};
  try{
    const p=JSON.parse(localStorage.getItem(previewKey)||localStorage.getItem('cs2.interface.r2')||'{}');
    if(['normal','slow','still'].includes(p.playRate))init.playRate=p.playRate;
    if(typeof p.savePower==='boolean')init.savePower=p.savePower;
  }catch{}
  return init;
}
export function preferences({q,all,rpc,notify,navigate,cfg,playback}){
  let prefs=read(),panel='health',video=null,selected=null,auditing=false,saving=false,serial=0;
  function show(){
    const {map,model}=selection();
    q('#prefMap').value=map;q('#prefGun').value=model;
    q('#playRate').value=prefs.playRate;
    q('#savePower').checked=prefs.savePower;
  }
  function save(changes){
    prefs={...prefs,...changes};localStorage.setItem(previewKey,JSON.stringify(prefs));show();playback(prefs);
  }
  for(const k of ['playRate','savePower'])q('#'+k).onchange=e=>save({[k]:e.target.type==='checkbox'?e.target.checked:e.target.value});

  q('#prefMap').onchange=e=>localStorage.setItem('cs2.previewMap',e.target.value);
  q('#prefGun').onchange=e=>localStorage.setItem('cs2.previewWeapon',e.target.value);
  q('#resetPrefs').onclick=()=>{
    for(const name of ['cs2.previewMap','cs2.previewWeapon'])localStorage.removeItem(name);
    save(defaults);notify('Вернул стандартные настройки предпросмотра CS2.');
  };
  async function audit(){
    if(auditing)return;
    q('#repairAssets').hidden=q('#missingAssets').hidden=true;
    auditing=true;q('#auditNow').disabled=true;q('#auditNote').textContent='Проверяю файлы и контрольные суммы…';
    try{
      const data=await rpc('audit'),box=q('#auditItems');box.replaceChildren();
      for(const [title,ok,brief] of [
        ['Шаблоны лобби',data.scenes===data.total,data.scenes+' из '+data.total],
        ['Предпросмотр',data.files===data.fileCount,data.files+' из '+data.fileCount],
        ['Инструменты',data.tools,data.tools?'На месте':'Нет файлов'],
        ['Копия Ancient',data.backup!=='bad',data.backup==='missing'?'Нет старой копии':data.backup==='ok'?'Проверена':'Повреждена']
      ]){
        const row=document.createElement('div'),word=document.createElement('small'),value=document.createElement('b');
        word.textContent=title;value.textContent=brief;value.classList.toggle('bad',!ok);row.append(word,value);box.append(row);
      }
      q('#repairAssets').hidden=!data.canRepair||!data.missing.length;
      q('#missingAssets').hidden=!data.missing.length;
      q('#missingAssets').textContent=data.missing.join(' · ');
      q('#auditNote').textContent=!data.canRepair?'Копия изображений отсутствует или повреждена. Верни папку CS2 из комплекта Studio.':
        data.missing.length?'Часть изображений отсутствует или отличается от оригинала. Их можно вернуть из локальной копии.':data.clean?'Файлы Studio проверены. '+(data.backup==='missing'?'Мастерская не заменяет оригинал Ancient.':''):'Проверь комплектность сборки и резервную копию. До восстановления не запускай примерку.';
    }catch(e){q('#auditItems').replaceChildren();q('#auditNote').textContent=e.message}
    finally{auditing=false;q('#auditNow').disabled=false}
  }
  async function readVideo(){
    q('#backVideo').disabled=true;
    try{
      video=await rpc('video');
      q('#backVideo').disabled=!video?.undo;
      q('#videoNote').textContent=video?.undo?'Доступен откат последней записи графики.':video?.conflict?'Графика была изменена вне Studio. Быстрый откат недоступен.':video?.available?'Нет изменений графики для быстрого отката.':'Не найден файл видеонастроек.';
    }catch(e){video=null;q('#videoNote').textContent=e.message}
  }
  function buttons(){
    q('#copyQuick').disabled=q('#copyFile').disabled=!selected||saving;
    q('#copyVideo').disabled=!selected?.graphics||!!selected?.absent||!video?.available||saving;
    q('#createCopy').disabled=saving;
  }
  async function pick(row){
    const stamp=++serial;
    selected=null;buttons();q('#copyResult').textContent='';q('#changedSettings').hidden=true;
    for(const b of all('.copyRow'))b.setAttribute('aria-pressed',String(b.dataset.key===row.key));
    try{
      const [copy]=await Promise.all([rpc('copyRead',{key:row.key}),readVideo()]);
      if(serial!==stamp)return;
      selected={...copy,key:row.key};
      q('#copyTitle').textContent=row.stamp;
      q('#copyDiff').textContent='Отличий в CFG — '+copy.changes+' из '+row.count+'. В графике — '+copy.graphics+' из '+copy.count+'.'+(copy.absent?' Часть полей больше недоступна. Восстановление графики отключено.':'');
      const body=q('#changedRows');body.replaceChildren();
      for(const [name,items] of [['CFG',copy.changed],['Графика',copy.videoDiff]]){
        if(!items.length)continue;
        const head=body.insertRow(),th=document.createElement('th');th.colSpan=3;th.textContent=name;head.append(th);
        for(const item of items){
          const line=body.insertRow();
          for(const cell of [item.name,item.current,item.saved])line.insertCell().textContent=cell??'Нет данных';
        }
      }
      q('#changedSettings').hidden=!body.rows.length;
    }catch(e){if(serial===stamp)q('#copyDiff').textContent=e.message}
    finally{buttons()}
  }
  async function copies(create=false){
    if(saving)return;
    saving=true;selected=null;serial++;buttons();q('#changedSettings').hidden=true;
    try{
      const data=await rpc(create?'copyCreate':'copies'),list=q('#copiesList');list.replaceChildren();
      q('#copySummary').textContent=data.rows.length?'Копии хранятся на этом компьютере. Выбери дату для сравнения.':'В профиле найдено команд — '+data.detected+'. Создай первую копию перед изменением настроек.';
      q('#badCopies').hidden=!data.skipped;q('#badCopies').textContent='Не прошли проверку и пропущены копии — '+data.skipped;
      for(const row of data.rows){
        const b=document.createElement('button'),stamp=document.createElement('b'),desc=document.createElement('small');
        b.dataset.key=row.key;b.className='copyRow';stamp.textContent=row.stamp;
        desc.textContent='CFG · '+row.count+'     Графика · '+row.graphics;
        b.append(stamp,desc);b.onclick=()=>{if(!saving)pick(row)};list.append(b);
      }
      if(data.rows.length)await pick(data.rows[0]);
      else{q('#copyTitle').textContent='Возврат настроек';q('#copyDiff').textContent='Создай копию или выбери её из списка.'}
      if(create)notify('Копия создана и проверена.');
    }catch(e){q('#copySummary').textContent=e.message;notify(e.message,true)}
    finally{saving=false;buttons()}
  }
  async function act(cmd){
    if(saving||(!selected&&cmd!=='videoUndo'))return;
    saving=true;buttons();q('#backVideo').disabled=true;
    try{
      if(cmd==='copyGraphics'||cmd==='videoUndo'){
        const result=await rpc(cmd,{key:selected?.key,token:video.token});
        if(result){
          await cfg.read();notify('Настройки графики восстановлены.');
          if(cmd==='copyGraphics')await pick({key:selected.key,stamp:q('#copyTitle').textContent});
        }
      }else{
        const result=await rpc(cmd,selected.cfg);
        if(result&&cmd==='quick'){
          cfg.register(result,'Моя копия · '+q('#copyTitle').textContent);
          q('#copyResult').textContent='Вставь в консоль CS2 команду '+result.cmd+'. Команда скопирована.';
        }else if(result)notify('Файл CFG сохранён.');
      }
    }catch(e){notify(e.message,true)}
    finally{saving=false;buttons();await readVideo()}
  }
  function tab(name){
    panel=name;
    for(const b of all('[data-panel]')){
      const active=name===b.dataset.panel;
      b.setAttribute('aria-selected',String(active));q('#'+b.dataset.panel+'Pane').hidden=!active;
    }
    q('#emptyHistory').hidden=!q('#cfgHistory').hidden;
    if(name==='copies')copies();
    if(name==='health'){readVideo();audit()}
  }
  q('#backPrefs').onclick=()=>navigate('settings','cs2');
  q('#howPreview').onclick=()=>navigate('settings','guide');
  q('#openHistory').onclick=()=>navigate('check','cfg');
  q('#manageCopies').onclick=()=>navigate('check','copies');
  q('#openChecks').onclick=()=>navigate('check');
  q('#createCopy').onclick=()=>copies(true);
  q('#auditNow').onclick=audit;
  q('#repairAssets').onclick=async()=>{
    if(auditing)return;
    const b=q('#repairAssets');
    b.disabled=q('#auditNow').disabled=true;
    try{
      const answer=await rpc('repairAssets');
      if(!answer)return;
      for(const img of all('.chrome'))img.src=img.src.split('?')[0]+'?repaired='+Date.now();
      notify('Восстановлено изображений — '+answer.restored+'.');
      await audit();
    }catch(e){notify(e.message,true)}
    finally{b.disabled=q('#auditNow').disabled=false}
  };
  q('#backVideo').onclick=()=>act('videoUndo');
  q('#copyVideo').onclick=()=>act('copyGraphics');
  q('#copyQuick').onclick=()=>act('quick');
  q('#copyFile').onclick=()=>act('cfg');
  q('#historyPros').onclick=()=>navigate('pros');
  for(const b of all('[data-panel]'))b.onclick=()=>tab(b.dataset.panel);
  show();
  return {show,tab,refresh:()=>tab(panel),get:()=>prefs};
}

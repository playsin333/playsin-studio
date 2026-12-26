const paths={
  pros:'M7 3h10v5c0 3.9-2.1 6-5 6S7 11.9 7 8Z M7 5H3v2c0 3 2 5 5.4 5 M17 5h4v2c0 3-2 5-5.4 5 M12 14v4 M7.5 21h9 M9 21v-3h6v3',
  aim:'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0 M12 1.8v6 M12 16.2v6 M1.8 12h6 M16.2 12h6 M12 12h.01',
  camera:'M10 3h4a5 5 0 0 1 5 5v6a7 7 0 0 1-14 0V8a5 5 0 0 1 5-5Z M12 3v7 M5 10h14',
  video:'M3 4h18v13H3z M9 21h6 M12 17v4 M7 13v-2 M12 13V9 M17 13V7',
  lobby:'M3 4h18v13H3z M9 21h6m-3 0v-4 M3 14l5-5 5 5 3-3 5 5',
  hud:'M21.2 12a9.2 9.2 0 1 1-9.2-9.2 M17.2 12A5.2 5.2 0 1 1 12 6.8 M12 12 20 4 M12 12h.01 M6.8 5.1h.01 M16 17.4h.01',
  sound:'M3 9h4l5-4v14l-5-4H3z M15.5 8.5a5 5 0 0 1 0 7 M18.5 5.5a9.25 9.25 0 0 1 0 13',
  settings:'M3 6h3 M10 6h11 M3 12h11 M18 12h3 M3 18h5 M12 18h9 M6 4h4v4H6z M14 10h4v4h-4z M8 16h4v4H8z',
  check:'M12 2.5 20 5v6c0 5-3.6 8.6-8 10.5C7.6 19.6 4 16 4 11V5Z M8.5 11.8l2.4 2.4 4.8-5.1',
  search:'M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0 M15.5 15.5 21 21',
  star:'m12 2 3.1 6.3 6.9 1-5 4.8 1.2 6.9-6.2-3.2L5.8 21 7 14.1 2 9.3l6.9-1Z',
  users:'M3 20v-1a6 6 0 0 1 12 0v1 M5 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0 M17 4a3.5 3.5 0 0 1 0 6.5 M18 14a5 5 0 0 1 3.5 5v1',
  map:'M2.5 5.4 9 2.8l6 2.6 6.5-2.6v15.8L15 21.2l-6-2.6-6.5 2.6zM9 3v15.6m6-13v15.6',
  music:'M9 17V5l12-2v12 M9 17a3.2 2.6 0 1 1-3.2-2.6H9M21 15a3.2 2.6 0 1 1-3.2-2.6H21',
  play:'M6 4l13 8-13 8z',pause:'M7 5v14 M17 5v14',close:'M5 5l14 14 M19 5L5 19',
  plus:'M12 5v14 M5 12h14',arrow:'M4 12h16 M14 6l6 6-6 6',
  folder:'M3 18V5h7l2 3h9v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 11h18',
  upload:'M4 15v4h16v-4 M12 15V4 M7 9l5-5 5 5',
  download:'M4 16v4h16v-4 M12 3v12 M7 10l5 5 5-5',copy:'M8 8h12v13H8z M15 5V3H4v13h1',
  fullscreen:'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6',compare:'M12 2v20 M9 5H3v14h6 M15 5a7 7 0 0 1 0 14',
  original:'M3 12c4-5 6-6 9-6s5 1 9 6c-4 5-6 6-9 6s-5-1-9-6z M12 9a3 3 0 1 1-.01 0',
  reset:'M4 4v6h6 M4 10a8.5 8.5 0 1 1 1.5 8',
  next:'M9 5l7 7-7 7',info:'M12 2a10 10 0 1 1-.01 0 M12 11v5 M12 7.5h.01',
  tick:'M4 12.5l5 5 11-11',down:'M5 9l7 7 7-7',shield:'M12 2l8 3v6c0 6-4 9-8 11-4-2-8-5-8-11V5z M12 7v6 M12 16h.01',
  tune:'M3 6h6 M13 6h8 M3 12h11 M18 12h3 M3 18h3 M10 18h11 M9 4v4 M18 10v4 M6 16v4',
  agent:'M5 21v-2a7 7 0 0 1 14 0v2 M12 3a4 4 0 1 1-.01 0',
  cards:'M3 4h7v7H3z M14 4h7v7h-7z M3 15h7v5H3z M14 15h7v5h-7z',
  film:'M3 5h18v14H3z M7 5v14 M17 5v14 M3 10h4 M3 14h4 M17 10h4 M17 14h4',
  cube:'M12 2l9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10',
  clock:'M12 3a9 9 0 1 1-.01 0 M12 7v5l3 2',dots:'M5 12h.01 M12 12h.01 M19 12h.01',
  save:'M5 3h11l5 5v13H3V3z M7 3v6h9V3 M7 21v-7h10v7',
  undo:'M9 5l-6 6 6 6 M4 11h9c5 0 7 3 7 7',
  redo:'M15 5l6 6-6 6 M20 11h-9c-5 0-7 3-7 7',
  alert:'M12 3l10 17H2z M12 9v4 M12 16h.01'
};
export const ico=(key,size=18)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
export const groupNames={lobby:'Лобби CS2',pros:'Про-игроки',video:'Видео и FPS',camera:'Мышь и оружие',aim:'Прицел',hud:'Интерфейс и радар',sound:'Звук'};
const nav=(key,label)=>`<button type="button" data-section="${key}" aria-label="${label}" title="${label}">${ico(key,19)}<span>${label}</span></button>`;
export const csMenu=`<div class="rail-pages" id="csPages" aria-label="Разделы CS2" hidden>
  <div class="rail-group">Главное меню</div>${nav('lobby','Лобби')}
  <div class="rail-group">Настройки игры</div>${nav('pros','Про-игроки')}${nav('aim','Прицел')}${nav('camera','Мышь и оружие')}${nav('video','Видео и FPS')}${nav('hud','HUD и радар')}${nav('sound','Звук')}
</div>`;
const mini=(key,icon,title)=>`<button class="icon" id="${key}" title="${title}" aria-label="${title}">${ico(icon)}</button>`;
export const range=(key,title,min,max,step=1)=>`<label class="control"><span>${title}</span><output for="${key}" id="${key}Value"></output><input type="range" min="${min}" max="${max}" step="${step}" id="${key}"></label>`;
export const toggle=(key,title,note='',icon='')=>`<label class="switch">${icon?ico(icon,19):''}<span>${title}${note?`<small>${note}</small>`:''}</span><input id="${key}" type="checkbox" role="switch"></label>`;
export const games=`<div class="game-switch" role="group" aria-label="Игра"><button type="button" id="toDota" aria-pressed="false">Dota 2</button><button type="button" id="toCs2" aria-pressed="true">CS2</button></div>`;
const asset='https://cs2-studio.local/';
const channel=(name,table)=>`<feFunc${name} type="table" tableValues="${table}"/>`;
const channels=t=>['R','G','B'].map(c=>channel(c,t)).join('');
export const html=`
<link href="cs2/editor.css" rel="stylesheet">
<link href="cs2/extra.css" rel="stylesheet">
<link href="cs2/catalog.css" rel="stylesheet">
<link href="cs2/gameplay.css" rel="stylesheet">
<link href="cs2/preferences.css" rel="stylesheet">
<link href="cs2/mixer.css" rel="stylesheet">
<link href="cs2/controls.css" rel="stylesheet">
<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true">
<defs><filter id="grade" x="0%" y="0%" width="100%" height="100%" color-interpolation-filters="sRGB">
<feComponentTransfer id="tone">${channels('0 1')}</feComponentTransfer>
<feColorMatrix id="sat" type="saturate" values="1"/>
<feComponentTransfer id="engineTone">${channels('0 1')}</feComponentTransfer>
<feColorMatrix id="engineSat" type="saturate" values="1"/>
</filter></defs></svg>
<div class="studio">
<main>
 <div class="wrap">
  <header>
    <h1 id="pageTitle">Лобби CS2</h1>
    <div class="actions" id="lobbyActions">
      <span class="saveState" id="saved" role="status"></span>
      <div class="history">${mini('undo','undo','Отменить • Ctrl+Z')}${mini('redo','redo','Повторить • Ctrl+Y')}</div>
      <button class="outline" id="import">${ico('plus')}Добавить фон</button>
    </div>
    <div class="actions" id="configActions" hidden>
      <button class="outline" id="readCfg">${ico('reset',16)}Из CS2</button>
      <button class="outline" id="copyCfg">${ico('copy',16)}Скопировать</button>
      <button class="outline" id="saveCfg">${ico('download',16)}Сохранить CFG</button>
      <button class="accent" id="quickCfg">${ico('folder',16)}В папку CS2</button>
    </div>
  </header>
  <section id="lobbyPage" class="grid">
    <div class="left">
      <div class="panel stage">
        <div class="frame" id="screen">
          <div class="visual" id="visual">
            <div class="media" id="media">
              <video id="video" playsinline muted loop preload="auto"></video>
              <img id="photo" hidden alt="">
              <span id="previewCaption"></span>
            </div>
            <img id="stockImage" hidden alt=""><div class="shade" id="shade"></div>
            <div class="chrome model" id="model" hidden aria-hidden="true">
              <img src="${asset}lobby-agent.png" alt="">
              <span class="playerName"><span>Игрок</span></span>
              <div class="playerPicture"><img src="${asset}avatar-12.png" alt=""></div>
            </div>
            <img class="chrome cards" id="cardsLayer" src="${asset}lobby-cards.png" alt="">
            <img class="chrome top" src="${asset}lobby-nav.png" alt="">
            <div class="chrome friends" aria-hidden="true">
              <img class="railCapture" src="${asset}lobby-rail.png" alt="">
              ${[3,11,8,1,7,5,6,2,9,10,4].map((n,i)=>`<img class="friendAvatar" style="--row:${i}" src="${asset}avatar-${n}.png" alt="">`).join('')}
            </div>
            <img class="chrome gameOptions" src="${asset}lobby-settings.png" alt="">
            <div class="ghost" hidden id="compareTag">Без коррекции</div>
          </div>
          <div class="fsbar">
            <button id="fsChrome">${ico('original',17)}<span>Скрыть меню</span></button>
            <button id="fsClose">${ico('close',17)}Выйти</button>
          </div>
        </div>
        <div class="player"><span id="stockLabel" hidden></span>
          ${mini('play','pause','Пауза • Пробел')}
          <span id="time">0:00</span><input type="range" aria-label="Время" id="position" min="0" max="8000" step="40" value="0">
          <span id="duration">0:08</span><div class="separator"></div>
          <button id="compare" title="Удерживай, чтобы увидеть сцену без коррекции">${ico('compare',17)}<span>Сравнить</span></button>
          ${mini('full','fullscreen','На весь экран • F')}
        </div>
      </div>
      <div class="panel layers sceneLayers">
        <div class="panelHead"><h2>Вид лобби</h2><span class="map">${ico('cube',15)}16:9</span></div>
        <div class="layerRow">
          ${toggle('agent','Агент','В мастерской и Studio','agent')}
          ${toggle('cards','Карточки слева','Только в предпросмотре','cards')}
        </div>
      </div>
      <div id="lobbyInfo" class="lobbyInfo">${ico('info',16)}<p>Свой фон работает только в Workshop Tools. Для Premier и FACEIT закрой мастерскую и запусти обычную CS2.</p></div>
    </div>
    <div class="panel inspector">
      <div class="tabs">
        <button id="gameTab" aria-selected="false" title="Штатные сцены обычной CS2">Карты</button>
        <button id="sourceTab" aria-selected="true">${ico('lobby',16)}Фон</button>
        <button id="frameTab" aria-selected="false">${ico('fullscreen',15)}Кадр</button>
        <button id="colorsTab" aria-selected="false">${ico('tune',16)}Цвет</button>
      </div>
      <section id="gamePane" hidden>
        <h2>Сцена в игре</h2>
        <label class="personal">Фон главного меню<select id="stockMap" aria-label="Штатная сцена CS2"></select></label>
        <p class="hint">Закрой CS2, выбери карту и нажми «Применить сцену». Изменится только выбор сцены в профиле игры.</p>
        <p class="hint">Слева снимок карты из файлов игры. В самом меню ракурс может отличаться. Агент и карточки меняются только в предпросмотре.</p>
      </section>
      <section id="sources">
        <div class="panelHead"><h2>Мои фоны</h2><span id="count"></span><button id="onlyStars" class="link" aria-pressed="false">☆ Избранное</button></div>
        <div class="library" id="library"></div>
        <p class="hint" id="mediaHint">WebM, MP4, GIF и фото. Видео повторяется по кругу, без звука.</p>
      </section>
      <section id="framing" hidden>
        <div class="panelHead"><h2>Кадр и текст</h2><button class="link" id="resetFrame">Сбросить</button></div>
        ${toggle('mirror','Отразить по горизонтали')}
        ${range('zoom','Приближение',100,160)}
        <div class="pair">${range('panX','Влево / вправо',0,100)}${range('panY','Вверх / вниз',0,100)}</div>
        <label class="personal">Подпись на фоне<input type="text" id="caption" placeholder="Например, playsin" maxlength="24" autocomplete="off"></label>
        <div id="captionConfig">
          <div class="pair">${range('titleX','Позиция X',0,100)}${range('titleY','Позиция Y',0,100)}</div>
          <div class="pair">${range('fontSize','Размер',22,58)}<label class="option">Цвет<input id="fontColor" type="color" value="#ffffff"></label></div>
        </div>
        <p class="hint">Текст станет частью фона. Карточки и агент отображаются поверх него.</p>
      </section>
      <section id="colors" hidden>
        <div class="panelHead"><h2>Коррекция</h2><button class="link" id="resetColor">Сбросить</button></div>
        <div id="presets"><button data-preset="natural">Исходный</button><button data-preset="clear">Чистый</button><button data-preset="rich">Яркий</button></div>
        ${toggle('linear','Ровный свет','Сбросить компенсацию цвета')}
        ${range('strength','Убрать серость',0,100)}
        ${range('light','Экспозиция',-25,25)}
        ${range('contrast','Контраст',75,135)}
        ${range('saturation','Насыщенность',0,150)}
        <p class="hint" id="colorHint">Цвет в CS2 показан приблизительно. Игра добавляет своё затемнение по краям.</p>
      </section>
      <div class="test">
        <div class="sceneState"><i id="buildLed"></i><div><strong id="stageTitle">Проверяю сцену…</strong><small id="stageText">Дневной Ancient</small></div></div>
        <select id="movieQuality" aria-label="Как использовать фон"><option value="workshop" selected>CS2 · Workshop Tools</option><option value="540">Сохранить MP4 · 540p</option><option value="720">Сохранить MP4 · 720p</option><option value="1080">Сохранить MP4 · 1080p</option></select>
        <div class="backgroundActions">
          <button id="build" class="accent" disabled>Открыть в мастерской</button>
          <button id="removeBackground" class="outline" hidden disabled>Восстановить</button>
        </div>
        <button id="safety" class="subtle">Как выбрать сцену ${ico('next',13)}</button>
      </div>
    </div>
  </section>
  <section id="configPage" hidden>
    <div id="installedCfg" class="panel" hidden></div>
    <div id="profilesPage" hidden></div>
    <div id="videoPage" hidden></div>
    <div class="grid">
      <div class="left">
        <div id="sim" class="panel"></div>
        <div class="panel commands">
          <div class="panelHead"><h2>Команды CS2</h2><button class="link" id="rollback">Команды для отката</button></div>
          <pre id="code"></pre>
          <p id="cfgHint">Скопируй команды в консоль CS2 или нажми «В папку CS2». Studio создаст отдельный CFG и скопирует команду запуска.</p>
        </div>
      </div>
      <div class="panel config" id="fields"></div>
    </div>
  </section>
 </div>
</main>
<dialog id="clipPicker" aria-labelledby="clipHeading">
  <div class="panelHead"><h2 id="clipHeading">Выбери 8 секунд</h2><small id="clipDuration"></small></div>
  <small id="clipName"></small>
  <video id="clipMovie" playsinline controls muted loop aria-label="Предпросмотр 8 секунд"></video>
  <div id="clipAdjust">
    <div class="panelHead">
      <label>Начало, с <input type="number" step="0.04" min="0" id="clipSeconds"></label>
      <output id="clipFrom" for="clipStart clipSeconds"></output>
    </div>
    <div class="clipSeek">
      <button id="clipBack" class="outline">−1 с</button>
      <input id="clipStart" aria-label="Начало фрагмента" type="range" min="0" step="40" value="0">
      <button id="clipForward" class="outline">+1 с</button>
    </div>
  </div>
  <div class="clipAdvice">
    <p id="clipNote" role="status"></p><button class="link" id="clipSkip" hidden></button>
    <button class="link" id="clipRetry" hidden>Повторить</button>
  </div>
  <div class="clipButtons">
    <button class="outline" id="clipCancel">Отмена</button>
    <button class="accent" id="clipAccept" disabled>Добавить фрагмент</button>
  </div>
</dialog>
</div>`;

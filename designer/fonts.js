const families = [
  ['play', 'maryday', 'Гротески', 'Play'],
  ['monocraft', 'Monocraft', 'Пиксельные', 'Minecraft'],
  ['russoone', 'Russo One', 'Акцентные'],
  ['lora', 'Lora', 'С засечками'],
  ['manrope', 'Manrope', 'Гротески'],
  ['jetbrainsmono', 'JetBrains Mono', 'Моноширинные'],
  ['unbounded', 'Unbounded', 'Акцентные'],
  ['jura', 'Jura', 'Гротески'],
  ['vollkorn', 'Vollkorn', 'С засечками'],
  ['comfortaa', 'Comfortaa', 'Гротески'],
  ['pressstart2p', 'Press Start 2P', 'Пиксельные'],
  ['rubikmonoone', 'Rubik Mono One', 'Моноширинные'],
  ['literata', 'Literata', 'С засечками'],
  ['commissioner', 'Commissioner', 'Гротески'],
  ['badscript', 'Bad Script', 'Рукописные'],
  ['ptsans', 'PT Sans', 'Гротески'],
  ['rubikglitch', 'Rubik Glitch', 'Акцентные'],
  ['exo2', 'Exo 2', 'Гротески'],
  ['caveat', 'Caveat', 'Рукописные']
];
const defaultText = 'Время побеждать';

export function setupFonts(settings, persist) {
  const section = document.querySelector('article[data-content="fonts"]');
  section.innerHTML = `
    <h1>Шрифты</h1>
    <div class="type-layout"><div class="type-editor"><div class="type-stages"><div class="type-stage">
      <div class="type-meta"><span id="typeFamily"></span><span id="typeClass"></span></div>
      <div id="typeSpecimen" dir="auto"></div>
      <div class="type-digits">Аа Бб Ёё Яя &nbsp; / &nbsp; 0123456789 &nbsp; +24</div>
    </div><div id="compareStage" class="type-stage" hidden>
      <div class="type-meta"><span id="compareFamily"></span><span id="compareClass"></span></div>
      <div id="compareSpecimen" dir="auto"></div>
      <div class="type-digits">Аа Бб Ёё Яя &nbsp; / &nbsp; 0123456789 &nbsp; +24</div>
    </div></div>
    <div class="type-controls">
      <label>Текст образца<input id="sampleText" type="text" maxlength="100" autocomplete="off"></label>
      <label>Размер <output id="typeSizeValue"></output><input id="typeSize" type="range" min="18" max="64" step="1" aria-label="Размер образца в пикселях"></label>
      <label>Сравнить с<select id="compareFont"><option value="">Без сравнения</option></select></label>
    </div>
    <div class="type-downloads"><output id="gameFontState" aria-live="polite"></output>
      <div class="type-actions"><button type="button" id="applyGameFont" disabled>Применить шрифт</button>
      <button type="button" id="restoreGameFont" disabled>Вернуть прежний</button>
      <a id="fontDownload" download>Скачать ZIP</a></div></div>
    </div><div class="type-gallery"><div class="type-gallery-head"><h2>Каталог <span id="typeCount"></span></h2>
      <div class="type-filters"><input id="typeSearch" type="search" placeholder="Найти шрифт" aria-label="Поиск по названию шрифта">
      <select id="typeFilter" aria-label="Стиль шрифта"><option value="">Все стили</option></select></div>
    </div>
    <div id="fontList" class="type-grid" role="group" aria-label="Семейства шрифтов"></div>
    <p id="typeEmpty" hidden>Шрифтов с таким названием или стилем нет. Измените запрос или выберите «Все стили».</p></div></div>`;
  const $ = id => section.querySelector('#' + id);
  const buttonByKey = new Map();
  const bridge = window.chrome?.webview;
  let gameState = 'pending';
  let installedKey = null;
  function paintGameState() {
    const installed = families.find(row => row[0] === installedKey);
    const captions = {
      pending: 'Проверяем шрифт в папке игры…',
      available: 'В папке игры можно установить шрифт.',
      external: 'В игре уже есть файл шрифта. Студия сохранит его перед заменой.',
      installed: 'В игре установлен ' + (installed?.[1] || 'шрифт студии') + '.',
      changed: 'Файл изменился или резервная копия недоступна. Установка и восстановление приостановлены.',
      unknown: 'Папка игры не найдена. При установке выберите её вручную.',
      running: 'Закройте Dota 2 для изменения шрифта.',
      browser: 'Открыто в браузере. Для ручной установки скачайте ZIP.'
    };
    const blocked = !['available', 'external', 'installed', 'unknown'].includes(gameState);
    $('gameFontState').textContent = captions[gameState] || 'Не удалось определить состояние шрифта.';
    $('applyGameFont').disabled = blocked || (gameState === 'installed' && installedKey === settings.font);
    $('restoreGameFont').disabled = gameState !== 'installed';
  }
  function requestGameState() {
    if (bridge) bridge.postMessage('fontStatus');
    else { gameState = 'browser'; paintGameState(); }
  }
  bridge?.addEventListener('message', event => {
    if (event.data?.type !== 'fontStatus') return;
    gameState = event.data.state;
    installedKey = event.data.currentKey;
    paintGameState();
  });
  $('applyGameFont').onclick = () => bridge?.postMessage('fontInstall:' + settings.font);
  $('restoreGameFont').onclick = () => bridge?.postMessage('fontRestore');
  document.querySelector('[data-page=fonts]').addEventListener('click', requestGameState);
  window.addEventListener('focus', () => { if (!section.hidden) requestGameState(); });
  for (const style of new Set(families.map(row => row[2]))) {
    $('typeFilter').add(new Option(style, style));
  }
  for (const [key, name, style, alias] of families) {
    const face = new FontFace('sample-' + key, 'url(fonts/' + key + '/regular.ttf)');
    document.fonts.add(face);
    $('compareFont').add(new Option(name, key));
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'type-card';
    button.dataset.font = key;
    button.setAttribute('aria-label', [name, alias, style].filter(Boolean).join(', '));
    const caption = document.createElement('span');
    caption.className = 'type-card-name';
    caption.textContent = name;
    const specimen = document.createElement('span');
    specimen.className = 'type-card-sample';
    specimen.setAttribute('aria-hidden', 'true');
    specimen.style.fontFamily = '"sample-' + key + '", sans-serif';
    specimen.textContent = 'Победа';
    const category = document.createElement('small');
    category.textContent = style;
    button.append(caption, specimen, category);
    button.onclick = () => {
      if (settings.fontCompare === key) settings.fontCompare = settings.font;
      settings.font = key;
      selectFont();
      persist();
    };
    buttonByKey.set(key, button);
    $('fontList').append(button);
  }

  function selectFont() {
    const [key, name, style, alias] = families.find(row => row[0] === settings.font) || families[0];
    settings.font = key;
    for (const [id, button] of buttonByKey) {
      button.setAttribute('aria-pressed', String(id === key));
    }
    $('typeFamily').textContent = name + (key === 'play' ? ' / ' + alias : '');
    $('typeClass').textContent = style;
    section.style.setProperty('--sample-font', '"sample-' + key + '", sans-serif');
    $('fontDownload').href = 'fonts/' + key + '/dota-font.zip';
    $('fontDownload').download = key + '-Dota.zip';
    $('applyGameFont').title = 'Установить в игру: ' + name;
    for (const option of $('compareFont').options) option.disabled = option.value === key;
    const compare = families.find(row => row[0] === settings.fontCompare && row[0] !== key);
    $('compareFont').value = compare?.[0] || '';
    $('compareStage').hidden = !compare;
    section.classList.toggle('type-comparing', !!compare);
    if (compare) {
      $('compareFamily').textContent = compare[1];
      $('compareClass').textContent = compare[2];
      $('compareStage').style.setProperty('--sample-font', '"sample-' + compare[0] + '", sans-serif');
    }
    paintGameState();
  }
  function filter() {
    const query = $('typeSearch').value.trim().toLocaleLowerCase('ru');
    let count = 0;
    for (const [key, name, style, alias] of families) {
      const matches = (!$('typeFilter').value || $('typeFilter').value === style) &&
        [name, key, alias || ''].some(value => value.toLocaleLowerCase('ru').includes(query));
      buttonByKey.get(key).hidden = !matches;
      if (matches) count++;
    }
    $('typeCount').textContent = String(count);
    $('typeEmpty').hidden = count !== 0;
  }
  function renderText() {
    const text = $('sampleText').value.trim() || defaultText;
    $('typeSpecimen').textContent = text;
    $('compareSpecimen').textContent = text;
    const size = $('typeSize').valueAsNumber;
    section.style.setProperty('--sample-size', size + 'px');
    $('typeSizeValue').textContent = size + ' px';
  }
  $('sampleText').value = typeof settings.fontText === 'string' ? settings.fontText : defaultText;
  $('typeSize').value = settings.fontSize ?? 46;
  $('sampleText').oninput = $('typeSize').oninput = renderText;
  $('sampleText').onchange = () => { settings.fontText = $('sampleText').value; persist(); };
  $('typeSize').onchange = () => { settings.fontSize = $('typeSize').valueAsNumber; persist(); };
  $('typeSearch').oninput = $('typeFilter').onchange = filter;
  $('compareFont').onchange = () => { settings.fontCompare = $('compareFont').value; selectFont(); persist(); };
  selectFont();
  renderText();
  filter();
}

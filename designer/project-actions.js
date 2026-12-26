export function bindProjectActions(build, notify) {
  const bridge = window.chrome?.webview;
  const all = selector => [...document.querySelectorAll(selector)];
  const apply = all('[data-project-apply]'), remove = all('[data-project-remove]');
  const backup = document.getElementById('restoreMenuBackup');
  let pending = null, state = 'unknown', slot = 'unknown', font = 'unknown', hasBackup = false;
  function feedback(message) {
    for (const node of all('[data-project-feedback]')) node.textContent = message;
    notify(message);
  }
  function draw() {
    const stopped = state === 'running', blocked = slot === 'occupied';
    const reason = stopped ? 'Закройте Dota 2.' : blocked ? 'Слот pak02 занят другим или изменённым файлом.' : '';
    for (const button of apply) {
      button.disabled = !bridge || !!pending || stopped || blocked;
      button.title = reason || 'Собрать текущий проект и применить в Dota 2';
    }
    for (const button of remove) {
      button.disabled = !bridge || !!pending || stopped || (slot !== 'installed' && font !== 'installed' && slot !== 'unknown' && font !== 'unknown');
      button.title = stopped ? reason : 'Выбрать установленный пакет или шрифт для отката';
    }
    backup.hidden = !hasBackup;
    backup.disabled = !bridge || !!pending || stopped || blocked;
  }
  function refresh() {
    bridge?.postMessage('statusInstall');
    bridge?.postMessage('fontStatus');
  }
  for (const button of apply) button.onclick = async () => {
    if (pending || !bridge) return;
    const id = crypto.randomUUID();
    pending = id; draw(); feedback('Собираем текущий проект…');
    try {
      if(button.beforeProjectApply && !await button.beforeProjectApply())throw Error('Проверьте текст надписи.');
      await build(id,feedback);
      if (pending === id) feedback('Проверяем сборку и устанавливаем её в Dota…');
    } catch (e) { pending = null; feedback(e.message); draw(); refresh(); }
  };
  for (const button of remove) button.onclick = () => bridge?.postMessage('restore');
  backup.onclick = () => bridge?.postMessage('restoreBackup');
  bridge?.addEventListener('message',e => {
    const reply = e.data;
    if(reply?.type==='updateProgress'){
      for(const b of all('[data-native=updates]')){b.disabled=reply.busy;b.textContent=reply.title}
      return;
    }
    if (reply?.type === 'installStatus') {
      state = reply.state; slot = reply.slot || state; hasBackup = !!reply.hasBackup;
    } else if (reply?.type === 'fontStatus') {
      font = reply.state;
    } else if (reply?.type === 'projectInstall' && pending && reply.token === pending) {
      pending = null; feedback(reply.message); refresh();
      if(reply.state==='installed'){
        const check=document.createElement('button');check.type='button';check.textContent='Проверить установку';
        check.onclick=()=>bridge.postMessage('inspectInstalled');
        document.querySelector('.home-status [data-project-feedback]')?.append(check);
      }
    } else if (reply?.type === 'projectRollback') {
      feedback(reply.message); refresh();
    } else if (reply?.type === 'itemInstall') {
      refresh();
    } else return;
    draw();
  });
  for (const selector of ['[data-page=home]','[data-page=features]','[data-page=settings]','[data-page=labels]','[data-page=sounds]'])
    document.querySelector('.sections '+selector)?.addEventListener('click',refresh);
  draw();refresh();
}

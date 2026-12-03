const options=[
  ['dashboardBackground','Фон на вкладках','Показывать фон лобби на вкладках главного меню и в профиле.'],
  ['compactRanked','Прозрачная панель «Играть»','Показывать режимы, роли и поиск поверх фона лобби.'],
  ['profile','Убрать подложку мини-профиля и друзей'],
  ['search','Плоский поиск друзей'],
  ['play','Только надпись «Играть»']
];

export const transparencySearch=options.map(([,label])=>label).join(' ');

export function bindTransparency(preview,settings,persist,lobbyScene,refresh){
  const panel=document.createElement('section');
  panel.id='lobbyTransparency';panel.className='lobby-transparency';panel.hidden=true;
  const scene=document.getElementById('scene'),select=document.createElement('select');
  const current=document.createElement('label');
  current.append('Сцена ',select);
  for(const entry of scene.options)select.add(new Option(entry.text,entry.value));
  select.onchange=()=>{scene.value=select.value;scene.dispatchEvent(new Event('change'))};
  const notice=document.createElement('output');
  notice.setAttribute('role','status');
  const inputs=new Map();
  function group(title){
    const box=document.createElement('fieldset'),legend=document.createElement('legend');
    legend.textContent=title;box.append(legend);panel.append(box);return box;
  }
  const global=group('Во всех сценах'),local=group('Для выбранной сцены');
  local.append(current);
  const isGlobal=key=>key==='dashboardBackground'||key==='compactRanked';
  const checked=key=>isGlobal(key)?!!settings[key]:lobbyScene.model().panelSkins?.[key]?.transparent===true;
  let latest=0;
  for(const [key,title,description] of options){
    const box=isGlobal(key)?global:local;
    const label=document.createElement('label'),input=document.createElement('input');
    const words=document.createElement('span');
    input.type='checkbox';input.id=key+'Enabled';inputs.set(key,input);
    words.append(title);
    if(description){const note=document.createElement('small');note.textContent=description;words.append(note)}
    label.append(input,words);box.append(label);
    input.onchange=async()=>{
      const next=input.checked,seq=++latest,slot=scene.value;
      input.disabled=true;notice.textContent='Сохранение…';
      try{
        let ok;
        if(isGlobal(key)){
          const before=settings[key];settings[key]=next;refresh();
          ok=await persist();
          if(!ok && settings[key]===next)settings[key]=before;
        }else ok=await lobbyScene.setSceneTransparency(key,next);
        refresh();
        if(seq===latest && (isGlobal(key)||slot===scene.value))
          notice.textContent=ok?'Сохранено в проекте':'Не удалось сохранить изменение';
        return ok;
      }finally{input.disabled=false}
    };
  }
  const hint=document.createElement('p');hint.textContent='Изменения сохраняются автоматически. Чтобы увидеть их в игре, нажмите «Применить в Dota».';
  panel.append(hint,notice);preview.after(panel);
  function sync(open){
    if(select.value!==scene.value){notice.textContent='';select.value=scene.value}
    panel.hidden=!open;
    for(const [key,input] of inputs)input.checked=checked(key);
  }
  return {sync,activeKeys:()=>options.filter(([key])=>checked(key)).map(([key])=>key)};
}

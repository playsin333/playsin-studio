// Only switches sharing resources need a snapshot. The native catalog reads
// independently identifiable features from the installed VPK itself.
const storageKey='mods:featureStates';
const sceneKeys=['profile','search','play'];
const needsLobby=new Set(['quietLobby','backgroundDim','backgroundMono','dashboardBackground',...sceneKeys]);
// Compare the effective build, including dependencies, not just the checkbox.
export function featurePlan(key,selected,settings,flags){
  const lobby=settings.includeLobby!==false;
  const pending=needsLobby.has(key)&&!lobby;
  const implicit=key==='eventMapFix'&&lobby&&!!settings.dashboardBackground;
  const conditional=lobby&&!!settings.sceneRulesAtBuild&&!settings.sceneRulesLive&&sceneKeys.includes(key);
  const inBuild=!!selected&&!pending&&!implicit;
  const known=typeof flags[key]==='boolean';
  return {pending,implicit,conditional,inBuild,known,different:known&&!conditional&&!implicit&&inBuild!==flags[key]};
}
let staged;
export function stageFeatureState(token,settings,panels,scene){
  const lobby=settings.includeLobby!==false;
  const flags={
    english:!!settings.english,confirmationMeme:!!settings.confirmationMeme,
    backgroundDim:lobby&&!!settings.backgroundDim,backgroundMono:lobby&&!!settings.backgroundMono,
    quietLobby:lobby&&!!settings.quietLobby
  };
  for(const key of sceneKeys)flags[key]=lobby&&panels?.[key]?.transparent===true;
  staged={token,flags,scene};
}
export function confirmFeatureState(reply){
  if(reply?.type!=='projectInstall'||!staged||reply.token!==staged.token)return;
  const job=staged;staged=null;
  if(reply.state!=='installed'||!/^[A-F0-9]{64}$/.test(reply.hash))return;
  return {hash:reply.hash,flags:job.flags,scene:job.scene};
}
export function installedFlags(mod,records){
  if(!mod||mod.owner!=='studio'||mod.blocked||!mod.hash)return {};
  const record=records.find(entry=>entry.hash===mod.hash);
  return {...record?.flags,...mod.features};
}
export function trackFeatureStates(storage,refresh){
  let records=[];
  const ready=storage('readonly',s=>s.get(storageKey)).then(saved=>{
    if(Array.isArray(saved))records=saved.filter(row=>row?.hash&&row.flags).slice(0,12);
  }).catch(()=>{}).then(refresh);
  window.chrome?.webview?.addEventListener('message',async({data})=>{
    const record=confirmFeatureState(data);
    if(!record)return;
    await ready;
    records=[record,...records.filter(r=>r.hash!==record.hash)].slice(0,12);
    refresh();
    // Missing metadata must not change the result of a successful install.
    await storage('readwrite',s=>s.put(records,storageKey)).catch(()=>{});
  });
  return mod=>installedFlags(mod,records);
}

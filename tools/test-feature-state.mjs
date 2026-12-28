import assert from 'node:assert/strict';
import {stageFeatureState,confirmFeatureState,installedFlags,featurePlan} from '../designer/feature-state.js';

const hash='A'.repeat(64),mod={hash,owner:'studio',features:{includeLobby:true,autoAccept:false}};
const settings={english:true,backgroundDim:true,confirmationMeme:false};
const reply={type:'projectInstall',token:'1',hash,state:'installed'};
stageFeatureState('1',settings,{play:{transparent:true}},'loss');
settings.english=false;
assert.equal(confirmFeatureState({...reply,token:'2'}),undefined);
assert.equal(confirmFeatureState({...reply,type:'itemInstall'}),undefined);
const record=confirmFeatureState(reply);
assert.equal(record.flags.english,true);
assert.equal(record.flags.play,true);
assert.equal(record.flags.search,false);
assert.equal(confirmFeatureState(reply),undefined);
assert.equal(installedFlags(mod,[record]).english,true);
assert.equal(installedFlags(mod,[record]).autoAccept,false);
assert.deepEqual(installedFlags({...mod,blocked:'blocked'},[record]),{});
assert.deepEqual(installedFlags({...mod,owner:'external'},[record]),{});
assert.deepEqual(installedFlags({...mod,hash:'B'.repeat(64)},[record]),mod.features);
for(const state of ['error','cancelled']){
  stageFeatureState('1',settings,{},'win');
  assert.equal(confirmFeatureState({...reply,state}),undefined);
  assert.equal(confirmFeatureState(reply),undefined);
}
stageFeatureState('1',{...settings,includeLobby:false},{profile:{transparent:true}},'normal');
const disabled=confirmFeatureState(reply);
assert(!disabled.flags.backgroundDim&&!disabled.flags.profile);
const noLobby={includeLobby:false,sceneRulesAtBuild:true};
for(const key of ['profile','play','search','backgroundDim','quietLobby','dashboardBackground']){
  const off=featurePlan(key,true,noLobby,{[key]:true});
  assert(off.pending&&off.different&&!off.inBuild&&!off.conditional);
}
assert(featurePlan('compactRanked',true,noLobby,{compactRanked:false}).different);
assert(!featurePlan('english',true,{},{}).different);
assert(!featurePlan('profile',true,{sceneRulesAtBuild:true},{profile:false}).different);
assert(featurePlan('profile',true,{sceneRulesLive:true,sceneRulesAtBuild:true},{profile:false}).different);
assert(!featurePlan('eventMapFix',false,{dashboardBackground:true},{eventMapFix:true}).different);
assert(featurePlan('eventMapFix',true,{includeLobby:false,dashboardBackground:true},{eventMapFix:false}).different);
console.log('PASS feature switches and installed VPK snapshots, stale events, conflicts, failed installs and disabled lobby');

import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {defaultLobbyCards} from '../designer/lobby-cards.js';

const designer=new URL('../designer/',import.meta.url);
globalThis.fetch=async input=>new Response(await readFile(new URL(input,designer)));
const {abilityAnimationResources,personalPrefix}=await import('../designer/ability-animation-pack.js');
const {abilityCatalog}=await import('../designer/abilities-pack.js');
const {makePack}=await import('../designer/pack.js');
const resource=name=>readFile(new URL('modules/'+name,designer));

// Check compiled layouts rather than the original XML stored alongside them.
function block(bytes,tag){
  const b=Buffer.from(bytes);
  assert.equal(b.readUInt32LE(0),b.length);
  for(let i=0;i<b.readUInt32LE(12);i++){
    const at=8+b.readUInt32LE(8)+12*i;
    if(b.toString('ascii',at,at+4)!==tag)continue;
    const start=at+4+b.readUInt32LE(at+4),end=start+b.readUInt32LE(at+8);
    assert.ok(end<=b.length);
    return b.subarray(start,end);
  }
  assert.fail('Missing '+tag);
}
function check(bytes,...tokens){
  for(const token of tokens)assert.ok(bytes.includes(token),'Missing '+token);
}
const panels=['ItemOverlayEmoticon','AffixContainer','AbilityLevelLabel'];
const selectors=['#ItemOverlayEmoticon','.AffixContainer','#AbilityLevelLabel','.DarkCarnivalEventMode'];
for(const personal of [false,true]){
  for(let count=personal?0:1;count<=8;count++){
    const layout=block(await resource('ability-'+(personal?'personal':'motion')+'-'+count+'.vxml_c'),'LaCo');
    check(layout,...panels,'DOTAHUDAbilityShowTooltip()');
    assert.equal(layout.includes('DotaStudioPersonalIcon'),personal);
    for(let i=0;i<8;i++){
      assert.equal(layout.includes('DStm00'+i),i<count);
      assert.equal(layout.includes(('ds_motion_sheet_'+i).padEnd(64,'_')),i<count);
    }
  }
}
check(block(await resource('ability-motion.vcss_c'),'DATA'),...selectors,'/*DS_ABILITY_MOTION_RULES*/');
const ability=abilityCatalog.find(a=>!a.cosmetic&&a.uses?.length);
const [layout,style]=await abilityAnimationResources([], [ability]);
check(block(layout.data,'LaCo'),...panels,'DotaStudioPersonalIcon');
check(block(style.data,'DATA'),...selectors,'.IsLocalHero .'+ability.uses[0]);
check(block(style.data,'RERL'),personalPrefix+ability.key+'_png.vtex');

// The animated ranked variant is generated from panel-play-motion.vxml_c.
const action='DOTAPlayMenuShowInsanityPicker()';
for(const stem of ['panel-play-motion','ranked-play','ranked-play-motion']){
  const play=block(await resource(stem+'.vxml_c'),'LaCo');
  check(play,action,'InsanityPickerDropdown','DOTAPlayButtonClicked()');
  assert.equal(play.includes('DotaStudioPlayMotion'),stem.endsWith('-motion'));
  assert.equal(play.includes('PlaysinRankedSettings'),stem.startsWith('ranked-'));
}
const playSelectors=['.InsanityPickerDropdown','.HideDarkCarnivalTutorialToggle','#CustomGameDifficultyInfinite'];
check(block(await resource('panel-play.vcss_c'),'DATA'),...playSelectors,'/*DS_PANEL_SKIN*/');
const pack=await makePack(defaultLobbyCards(),null,{compactRanked:true});
check(Buffer.from(await pack.arrayBuffer()),...playSelectors,action,'PlaysinRankedSettings');
console.log('Dota 7052 ability variants, personal icon export and Play panel templates passed.');

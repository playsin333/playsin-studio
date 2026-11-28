"""Prepare exact-class HUD animation templates from the installed game's ability panel."""
import argparse
from copy import deepcopy
from pathlib import Path
from panorama import attribute, attrs, background_tree, blocks, items, name, pid, readkv, replace_laco, value, walk, writekv
from prepare_portrait import append_styles, panel

BASE = 'dota_hud_ability_panel'
LAYOUT = 'panorama/layout/hud/' + BASE + '.vxml_c'
STYLE = 'panorama/styles/hud/' + BASE + '.vcss_c'
DONOR = 'panorama/layout/battle_pass/crownfall/bp_page_crownfall_credits.vxml_c'
OUTPUT = Path(__file__).resolve().parents[1] / 'designer/modules'
LIMIT = 8
CSS_SLOT = '/*DS_ABILITY_MOTION_RULES*/'

def build(vpk):
    files = items(vpk, lambda p: p in (LAYOUT, STYLE, DONOR))
    original = dict(blocks(files[LAYOUT]))[b'LaCo']
    tree = background_tree(original)
    example = panel(background_tree(dict(blocks(files[DONOR]))[b'LaCo'])['m_AST']['m_pRoot'], 'ValveHeadAnim')
    assert name(example) == 'AnimatedImageStrip' and name(attrs(example)['framecount']) == '67'
    base_css = dict(blocks(files[STYLE]))[b'DATA']
    for selector in [b'.kez_switch_weapons', b'.largo_song_double_time', b'.largo_song_fight_song', b'.largo_song_good_vibrations']:
        assert selector in base_css
    base = panel(tree['m_AST']['m_pRoot'], 'AbilityButton')
    assert name(base) == 'DOTAAbilityButton' and name(panel(base,'AbilityImage')) == 'DOTAAbilityImage'
    assert name(attrs(base)['onmouseover']) == 'DOTAHUDAbilityShowTooltip()'
    for count in range(LIMIT+1):
        template = deepcopy(tree)
        image = panel(template['m_AST']['m_pRoot'], 'AbilityImage')
        for i in range(count):
            marker = ('ds_motion_sheet_' + str(i)).ljust(64, '_')
            src = 'panorama/images/dota_studio/ability_motion/' + marker + '_png.vtex'
            node = {'eType':value('PANEL'), 'name':value('AnimatedImageStrip'), 'vecChildren':[
                attribute(k,v) for k,v in {'id':'DotaStudioAbilityMotion' + str(i), 'class':'DotaStudioAbilityMotion',
                'hittest':'false','hittestchildren':'false','framewidth':'64','frameheight':'64',
                'framecount':'24','frametime':'DStm00' + str(i),'defaultframe':'0','animating':'true',
                'loop':'true','scaling':'stretch-to-cover-preserve-aspect','src':src}.items()]}
            attrs(node)['src']['eType'] = value('REFERENCE_COMPILED')
            image['vecChildren'].append(node)
        if count:
            compiled = replace_laco(files[LAYOUT], writekv(template,b'\x043VK'+original[4:20]))
            checked = readkv(dict(blocks(compiled))[b'LaCo'])
            del panel(checked['m_AST']['m_pRoot'],'AbilityImage')['vecChildren'][-count:]
            assert checked == tree
            (OUTPUT / ('ability-motion-'+str(count)+'.vxml_c')).write_bytes(compiled)
        # The stock image still supplies cast, hover, cooldown and cosmetic states.
        # Put the static overlay beneath animated strips in the native image.
        static = {'eType':value('PANEL'), 'name':value('Panel'), 'vecChildren':[
            attribute('id','DotaStudioPersonalIcon'), attribute('hittest','false'),
            attribute('hittestchildren','false')]}
        image['vecChildren'].insert(len(image['vecChildren'])-count, static)
        personal = replace_laco(files[LAYOUT],writekv(template,b'\x043VK'+original[4:20]))
        assert readkv(dict(blocks(personal))[b'LaCo']) == template
        (OUTPUT / ('ability-personal-'+str(count)+'.vxml_c')).write_bytes(personal)
    rules = b'.DotaStudioAbilityMotion{width:100%;height:100%;ignore-parent-flow:true;visibility:collapse;}'
    css = append_styles(files[STYLE],rules + CSS_SLOT.encode('ascii').ljust(4096,b' '))
    (OUTPUT/'ability-motion.vcss_c').write_bytes(css)
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('vpk',type=Path);build(p.parse_args().vpk)


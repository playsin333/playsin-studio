"""Prepare two stock stylesheets with bounded slots for home-panel decoration."""
import argparse
import struct
from pathlib import Path
from PIL import Image
from panorama import items, blocks, background_tree, pid, walk, attrs, name, value, attribute, writekv, replace_laco, readkv
from prepare_portrait import append_styles
from prepare_lobby_positions import build

HOME_LOGO='panorama/images/control_icons/dota_logo_white_png.vtex_c'

def save_home_logo(stock, target):
    data=dict(blocks(stock))[b'DATA']
    width,height=struct.unpack_from('<HH',data,20)
    offset=struct.unpack_from('<I',stock)[0]
    pixels=stock[offset:]
    assert data[26:28]==bytes((28,1)) and len(pixels)==width*height*4, 'Expected a single uncompressed BGRA image'
    Image.frombytes('RGBA',(width,height),pixels,'raw','BGRA').save(target)

def prepare(vpk):
    output=Path(__file__).resolve().parents[1]/'designer/modules'
    paths={f'panorama/{folder}/{part}.{ext}' for folder,ext in [('layout','vxml_c'),('styles','vcss_c')] for part in ('play','dashboard')}
    paths.add(HOME_LOGO)
    res=items(vpk,paths.__contains__)
    save_home_logo(res[HOME_LOGO],output.parent/'assets/topbar-home.png')
    def panels(which):
        tree=background_tree(dict(blocks(res[f'panorama/layout/{which}.vxml_c']))[b'LaCo'])
        return {pid(n):n for n in walk(tree['m_AST']['m_pRoot']) if pid(n)}
    dash,play=panels('dashboard'),panels('play')
    assert name(attrs(dash['GuildButton'])['onactivate'])=='DOTAShowDefaultGuildPage()'
    assert name(attrs(play['PlayButton'])['onactivate'])=='DOTAPlayButtonClicked()'
    assert 'TopBarBackground' in dash and 'TopBarMainNav' in dash
    style=res['panorama/styles/play.vcss_c']
    assert b'#PlayButton:activationdisabled' in dict(blocks(style))[b'DATA']
    for filename,resource in [('panel-home',build(vpk)),('panel-play',style)]:
        (output/(filename+'.vcss_c')).write_bytes(append_styles(resource,b'/*DS_PANEL_SKIN*/'.ljust(1024,b' ')))
    stock=res['panorama/layout/play.vxml_c']
    chunk=dict(blocks(stock))[b'LaCo']
    original=background_tree(chunk)
    button=next(n for n in walk(original['m_AST']['m_pRoot']) if pid(n)=='PlayButton')
    first=next(i for i,n in enumerate(button['vecChildren']) if n['eType']==value('PANEL'))
    assert name(button['vecChildren'][first])=='Label'
    fields={'id':'DotaStudioPlayMotion','hittest':'false','hittestchildren':'false','framewidth':'330','frameheight':'49',
            'framecount':'DScnt','frametime':'DStime0','defaultframe':'0','animating':'true','loop':'true',
            'scaling':'stretch-to-cover-preserve-aspect','src':'panorama/images/dota_studio/panel_play_motion_png.vtex'}
    layer={'eType':value('PANEL'),'name':value('AnimatedImageStrip'),'vecChildren':[attribute(k,v) for k,v in fields.items()]}
    attrs(layer)['src']['eType']=value('REFERENCE_COMPILED')
    button['vecChildren'].insert(first,layer)
    compiled=replace_laco(stock,writekv(original,b'\x043VK'+chunk[4:20]))
    assert readkv(dict(blocks(compiled))[b'LaCo'])==original
    button['vecChildren'].pop(first)
    assert original==background_tree(chunk)
    (output/'panel-play-motion.vxml_c').write_bytes(compiled)
if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__);cli.add_argument('vpk',type=Path);prepare(cli.parse_args().vpk)

"""Prepare the home page and stylesheet for client-side scene rules."""
import argparse
import struct
from pathlib import Path

from panorama import attribute, attrs, blocks, items, name, pid, readkv, replace_laco, value, walk, writekv


def build(vpk):
    designer = Path(__file__).resolve().parents[1] / 'designer'
    source = (designer / 'assets/layout-film-clock.bin').read_bytes()
    chunk = dict(blocks(source))[b'LaCo']
    data = readkv(chunk)
    root = data['m_AST']['m_pRoot']
    page = next(node for node in walk(root) if name(node) == 'DOTAHomePage')
    attrs(page)['class']['name'] = value(name(attrs(page)['class']) + ' DotaStudioScene0')
    script = next(node for node in root['vecChildren'] if node['eType'] == value('SCRIPTS'))
    script['vecChildren'][0]['child']['name'] = value('panorama/scripts/dota_studio_live.vjs')
    for node in walk(page):
        style = attrs(node).get('style')
        if not style or not name(style).startswith('DS_'):
            continue
        marker = name(style).strip()
        node['vecChildren'] = [c for c in node['vecChildren'] if name(c) != 'style']
        if marker.startswith('DS_CARD_'):
            card = 'DotaStudioCard' + marker.split('_')[2]
            prop = attrs(node).get('class')
            if prop:
                prop['name'] = value(name(prop) + ' ' + card)
            else:
                node['vecChildren'].append(attribute('class', card))
        elif marker.startswith('DS_LOBBY_MOVIE'):
            node['vecChildren'].extend([attribute('id','DotaStudioLobbyMovie'),attribute('style','width:100%;height:100%;')])
    output = replace_laco(source, writekv(data, b'\x043VK' + chunk[4:20]))
    assert readkv(dict(blocks(output))[b'LaCo']) == data
    (designer / 'assets/layout-live.bin').write_bytes(output)
    style = 'panorama/styles/dashboard_page_home.vcss_c'
    (designer / 'modules/live-home.vcss_c').write_bytes(items(vpk, lambda p: p == style)[style])
    build_script(designer)


def build_script(designer):
    scripts = Path(__file__).parent
    clock = (scripts / 'clock.js').read_text('utf-8').split('var config=/*CONFIG_SLOT*/null;')[0]
    match = (scripts / 'live_match.js').read_text('utf-8')
    js = (clock + '\n' + match + '\n' + (scripts / 'live_scenes.js').read_text('utf-8')).encode()
    donor = (designer / 'modules/dota_studio_clock.vjs_c').read_bytes()
    chunks = list(blocks(donor))
    binary = bytearray(donor[:16+12*len(chunks)])
    for i, (tag, payload) in enumerate(chunks):
        binary.extend(bytes(-len(binary) % 16))
        at = 16+i*12
        if tag == b'DATA':
            payload = js
        struct.pack_into('<4sII',binary,at,tag,len(binary)-at-4,len(payload))
        binary.extend(payload)
    struct.pack_into('<I',binary,0,len(binary))
    (designer / 'modules/live-scenes.vjs_c').write_bytes(binary)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('vpk', type=Path)
    build(parser.parse_args().vpk)

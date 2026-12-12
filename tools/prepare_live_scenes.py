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
    clock_source = (scripts / 'clock.js').read_text('utf-8-sig')
    clock, _ = clock_source.split('var config=/*CONFIG_SLOT*/null;')
    match = (scripts / 'live_match.js').read_text('utf-8')
    js = (clock + '\n' + match + '\n' + (scripts / 'live_scenes.js').read_text('utf-8')).encode()
    donor = (designer / 'modules/dota_studio_clock.vjs_c').read_bytes()
    (designer / 'modules/live-scenes.vjs_c').write_bytes(script_with_data(donor, js))


def build_clock(designer):
    template = designer / 'modules/dota_studio_clock.vjs_c'
    source = Path(__file__).with_name('clock.js').read_text('utf-8-sig').encode()
    marker = b'/*CONFIG_SLOT*/null'
    assert source.count(marker) == 1
    template.write_bytes(script_with_data(template.read_bytes(), source.replace(marker, marker + b' ' * 8192)))


def script_with_data(donor, js):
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
    assert dict(blocks(binary))[b'DATA'] == js
    return binary


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('vpk', type=Path, nargs='?')
    parser.add_argument('--scripts-only', action='store_true', help='Refresh both packaged scripts using local templates only')
    options = parser.parse_args()
    if options.scripts_only:
        target = Path(__file__).resolve().parents[1] / 'designer'
        build_clock(target)
        build_script(target)
    elif options.vpk:
        build(options.vpk)
    else:
        parser.error('Pass a VPK path or --scripts-only')

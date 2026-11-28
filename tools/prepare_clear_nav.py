"""Keep lobby controls in Valve's padded content area while the movie fills the page."""
from pathlib import Path
from panorama import attribute, blocks, name, pid, readkv, replace_laco, value, walk, writekv

assets = Path(__file__).resolve().parents[1] / 'designer/assets'
for stem in ('layout-film', 'layout-film-clock', 'layout-live'):
    source = (assets / (stem + '.bin')).read_bytes()
    chunk = dict(blocks(source))[b'LaCo']
    tree = readkv(chunk)
    page, = [n for n in walk(tree['m_AST']['m_pRoot']) if name(n) == 'DOTAHomePage']
    children = page['vecChildren']
    movie, = [n for n in children if name(n) == 'Movie']
    controls = [n for n in children if n['eType'] == value('PANEL') and n is not movie]
    content = {'eType': value('PANEL'), 'name': value('Panel'), 'vecChildren': [
        attribute('id', 'PlaysinPageContent'), attribute('hittest', 'false'),
        attribute('style', 'width:100%;height:100%;padding-top:56px;'), *controls]}
    page['vecChildren'] = [n for n in children if n['eType'] != value('PANEL')] + [
        attribute('style', 'padding-top:0px;'), movie, content]
    result = replace_laco(source, writekv(tree, chunk[:20]))
    assert readkv(dict(blocks(result))[b'LaCo']) == tree
    (assets / (stem + '-clear-nav.bin')).write_bytes(result)

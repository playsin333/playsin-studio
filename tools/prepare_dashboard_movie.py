"""Add one video behind DashboardForeground, shared by all dashboard pages."""
import argparse
from pathlib import Path

from panorama import attribute, attrs, background_tree, blocks, items, name, pid, readkv, replace_laco, value, walk, writekv
from prepare_portrait import append_styles


def save(source, tree, chunk, target):
    output = replace_laco(source, writekv(tree, b'\x043VK' + chunk[4:20]))
    assert readkv(dict(blocks(output))[b'LaCo']) == tree
    target.write_bytes(output)


def carnival_style(vpk):
    # Event controls and navigation are owned by the current seasonal client.
    key = 'panorama/styles/events/dark_carnival/dark_carnival_shared.vcss_c'
    return items(vpk, lambda path: path == key)[key]


def prepare(vpk):
    designer = Path(__file__).resolve().parents[1] / 'designer'
    home = (designer / 'assets/layout-live.bin').read_bytes()
    chunk = dict(blocks(home))[b'LaCo']
    tree = readkv(chunk)
    page, = [n for n in walk(tree['m_AST']['m_pRoot']) if name(n) == 'DOTAHomePage']
    movie, = [n for n in page['vecChildren'] if pid(n) == 'DotaStudioLobbyMovie']
    page['vecChildren'].remove(movie)
    save(home, tree, chunk, designer / 'assets/layout-live-dashboard.bin')

    key = 'panorama/layout/dashboard.vxml_c'
    source = items(vpk, lambda path: path == key)[key]
    (designer / 'modules/event-map-dashboard.vxml_c').write_bytes(source)
    chunk = dict(blocks(source))[b'LaCo']
    tree = background_tree(chunk)
    core, = [n for n in walk(tree['m_AST']['m_pRoot']) if pid(n) == 'DashboardCore']
    layers = core['vecChildren']
    index = next(i for i, node in enumerate(layers) if pid(node) == 'DashboardBackgroundManager')
    assert next(i for i, node in enumerate(layers) if pid(node) == 'DashboardForeground') > index
    attrs(movie)['id']['name'] = value('PlaysinDashboardMovie')
    layers.insert(index + 1, movie)
    save(source, tree, chunk, designer / 'modules/shared-dashboard.vxml_c')

    # The loadout draws its hero-specific image, tint and vignette over the dashboard.
    # The model and equipment UI belong to separate siblings of this decorative layer.
    style_key = 'panorama/styles/hero_loadout_background_images.vcss_c'
    page_key = 'panorama/layout/dashboard_page_hero_new_v2.vxml_c'
    stock = items(vpk, lambda path: path in (style_key, page_key))
    hero = background_tree(dict(blocks(stock[page_key]))[b'LaCo'])['m_AST']['m_pRoot']
    page, = [n for n in walk(hero) if name(n) == 'DOTAHeroPageNewV2']
    art, = [n for n in page['vecChildren'] if pid(n) == 'HeroLoadoutBackgroundImageContainer']
    model, = [n for n in page['vecChildren'] if pid(n) == 'HeroSceneGroup']
    assert any(pid(n) == 'HeroLoadoutBackgroundImage' for n in walk(art))
    assert any(pid(n) == 'FocusedHeroSetPreview' for n in walk(model))
    rule = b'DOTAHeroPageNewV2 #HeroLoadoutBackgroundImageContainer{visibility:collapse;}'
    (designer / 'modules/shared-hero-loadout.vcss_c').write_bytes(append_styles(stock[style_key], rule))
    (designer / 'modules/shared-dark-carnival.vcss_c').write_bytes(carnival_style(vpk))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('vpk', type=Path)
    prepare(parser.parse_args().vpk)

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
    event = 'events/dark_carnival/'
    shared = 'panorama/styles/' + event + 'dark_carnival_shared.vcss'
    candy = 'panorama/layout/' + event + 'page_dark_carnival_candy_shop.vxml_c'
    fortune = 'panorama/layout/' + event + 'page_dark_carnival_fortune_teller.vxml_c'
    store = 'panorama/layout/' + event + 'page_dark_carnival_store.vxml_c'
    store_style = 'panorama/styles/' + event + 'page_dark_carnival_store.vcss_c'
    layouts = (candy, fortune, store)
    files = items(vpk, lambda path: path in (*layouts, shared + '_c', store_style))
    pages = {path: background_tree(dict(blocks(files[path]))[b'LaCo'])['m_AST']['m_pRoot']
             for path in layouts}
    for root in pages.values():
        assert any(name(n.get('child', {})) == shared for n in walk(root))
        ribbon, = [n for n in walk(root) if name(attrs(n).get('class', {})) == 'NavigationTabsBackground']
        assert name(attrs(ribbon)['hittest']) == 'false'
        assert {name(attrs(n).get('class', {})) for n in ribbon['vecChildren'] if name(n) == 'Panel'} == {
            'NavigationTabsBackgroundCircleBlur', 'NavigationTabsBackgroundCircle', 'NavigationTabsBackgroundCircleTexture'}
    contents, = [n for n in walk(pages[fortune]) if name(attrs(n).get('class', {})) == 'MainContents']
    direct = [n for n in contents['vecChildren'] if n['eType'] == value('PANEL')]
    scene, = [n for n in direct if pid(n) == 'FortuneTellerMap']
    assert name(scene) == 'DOTAScenePanel' and name(attrs(scene)['deferredalpha']) == 'true'
    # The two static images each have a single compiled class attribute.
    classes = {name(n['child']['child']) for n in direct if name(n.get('child', {})) == 'class'}
    assert {'BackgroundImage', 'BannersImage'} <= classes
    store_root, = [n for n in walk(pages[store]) if name(n) == 'DOTADarkCarnivalStorePage']
    carousel, = [n for n in walk(store_root) if pid(n) == 'StoreCarousel']
    cards = [n for n in carousel['vecChildren'] if 'StoreItem' in name(attrs(n).get('class', {})).split()]
    assert cards
    for card in cards:
        # A single class attribute identifies the stock flag panel. Models and
        # controls sit in a separate StoreItemContents panel alongside it.
        children = [n for n in card['vecChildren'] if n['eType'] == value('PANEL')]
        assert any(name(n.get('child', {}).get('child', {})).split()[:1] == ['FlagBackground'] for n in children)
        assert any(name(attrs(n).get('class', {})) == 'StoreItemContents' for n in children)
    store_css = dict(blocks(files[store_style]))[b'DATA']
    assert b'.FlagBackground{width: 1920px;height: 1080px;' in store_css
    rules = (
        b'DOTADarkCarnivalCandyShopPage .NavigationTabsBackground,'
        b'DOTADarkCarnivalStorePage .NavigationTabsBackground,'
        b'DOTADarkCarnivalFortuneTellerPage .NavigationTabsBackground{visibility:collapse;}'
        # Only the ropes occupy the top 168 rows of the 2880 x 1620 stock flags.
        # Crop those rows at dashboard scale while keeping the cloth aligned.
        b'DOTADarkCarnivalStorePage .StoreItem > .FlagBackground{y:112px;height:968px;'
        b'background-size:1920px 1080px;background-position:0px -112px;background-repeat:no-repeat;}'
        b'DOTADarkCarnivalFortuneTellerPage.FullDashboardPage{background-color:#0000;}'
        b'DOTADarkCarnivalFortuneTellerPage .MainContents > .BackgroundImage,'
        b'DOTADarkCarnivalFortuneTellerPage .MainContents > .BannersImage{visibility:collapse;}'
        b'DOTADarkCarnivalCandyShopPage .PageTitleContainer .PageTitle,'
        b'DOTADarkCarnivalCandyShopPage #HelpText .HelpText,'
        b'DOTADarkCarnivalCandyShopPage #HelpText #TextLink .TextLink,'
        b'DOTADarkCarnivalFortuneTellerPage .FortuneTellerTicketsContainer .FortuneTellerTicketsContents .TicketCount,'
        b'DOTADarkCarnivalFortuneTellerPage .StoryTitleContainer Label{text-shadow:0px 1px 3px 2 #000e;}'
    )
    return append_styles(files[shared + '_c'], rules)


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

"""Add one video behind DashboardForeground, shared by all dashboard pages."""
import argparse
from pathlib import Path

from panorama import attribute, attrs, background_tree, blocks, items, name, pid, readkv, replace_laco, value, walk, writekv


def save(source, tree, chunk, target):
    output = replace_laco(source, writekv(tree, b'\x043VK' + chunk[4:20]))
    assert readkv(dict(blocks(output))[b'LaCo']) == tree
    target.write_bytes(output)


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


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('vpk', type=Path)
    prepare(parser.parse_args().vpk)

"""Build the shared profile stylesheet from the installed client and the Studio overrides."""
import argparse
from pathlib import Path

from panorama import attrs, background_tree, blocks, items, name, pid, value, walk
from prepare_portrait import append_styles


STYLE = 'panorama/styles/dashboard_page_profile_stats_shared.vcss'
PAGES = {
    'dashboard_page_profile_hero_stats': ('DOTAProfileHeroStatsPage', ('StatsContents', 'RecentGamesTable')),
    'dashboard_page_profile_battle_stats': ('DOTAProfileBattleStatsPage', ('BattleReportStats', 'ProfileBattleReportFilters', 'HeroesTable')),
    'dashboard_page_profile_teammate_stats': ('DOTAProfileTeammateStatsPage', ('TeammateStats', 'FrostedContainer')),
    'dashboard_page_trophies': ('DOTATrophiesPage', ('TrophyPage', 'BottomSection', 'LevelProgress', 'TrophiesCarousel')),
    'dashboard_page_profile_league_passes': ('DOTAProfileLeaguePassPage', ('ProfileContainer', 'LeaguePassGrid', 'LeaguePassCountLabel')),
}


def panel_id(node):
    # Single attributes can be inline in a compiled XML node.
    attribute = node.get('child', {})
    return pid(node) or (name(attribute['child']) if name(attribute) == 'id' else '')


def prepare(vpk):
    layouts = {f'panorama/layout/{page}.vxml_c': identifiers for page, identifiers in PAGES.items()}
    files = items(vpk, lambda path: path == STYLE + '_c' or path in layouts)
    for path, (root_name, required_ids) in layouts.items():
        tree = background_tree(dict(blocks(files[path]))[b'LaCo'])['m_AST']['m_pRoot']
        assert any(name(n.get('child', {})) == STYLE for n in walk(tree)), path
        root, = [n for n in walk(tree) if n.get('eType') == value('PANEL') and
                 (name(n) == root_name or root_name in name(attrs(n).get('class', {})).split())]
        by_id = {panel_id(n): n for n in walk(root) if n.get('eType') == value('PANEL')}
        assert {'Header', 'ShowcaseBackgroundContainer', *required_ids} <= by_id.keys(), path
        backdrop = by_id['ShowcaseBackgroundContainer']
        children = [n for n in backdrop['vecChildren'] if n.get('eType') == value('PANEL')]
        assert [name(n) for n in children] == ['DOTAShowcaseBackground'], path
    folder = Path(__file__).resolve().parents[1] / 'designer' / 'modules'
    rules = b'\n'.join((folder / f'shared-profile-{part}.css').read_bytes().replace(b'\r\n', b'\n')
                        for part in ('tables', 'collections'))
    style = append_styles(files[STYLE + '_c'], rules)
    (folder / 'shared-profile-tables.vcss_c').write_bytes(style)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('vpk', type=Path)
    prepare(parser.parse_args().vpk)

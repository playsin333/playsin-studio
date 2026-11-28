"""Build lobby-only background overrides on top of the installed stock stylesheets."""
import sys
from pathlib import Path
from panorama import items
from prepare_portrait import append_styles

def prepare(vpk):
    root=Path(__file__).resolve().parents[1]/'designer/modules'
    clear='{background-image:none;background-color:#0000;box-shadow:none;border-color:#0000;}'
    scope='.OnHomePage #FriendMenu '
    rules={
        'panorama/styles/friend_menu.vcss_c':','.join(scope+s for s in (
            '.LeftRailContain','#FriendsPanelHeader','#FriendsOpenParties','#FriendsOnline',
            '#FriendsPending','#FriendsOffline','#FriendsInParties','#FriendsHeader','#FriendSearch TextEntry'))+clear,
        'panorama/styles/showcase/mini_showcase.vcss_c':'.OnHomePage #MiniShowcase .Header,.OnHomePage #MiniShowcase .ShowcaseData'+clear
    }
    sources=items(vpk,rules.__contains__)
    for path,rule in rules.items():
        (root/('clear-'+Path(path).name)).write_bytes(append_styles(sources[path],rule.encode()))
    friend = 'panorama/styles/friend_menu.vcss_c'
    flat = ','.join(scope + selector for selector in (
        '#FriendsPanelHeader', '#FriendSearch TextEntry', '#FriendSearch TextEntry:hover',
        '#FriendSearch.IsSearching TextEntry', '#FriendSearch TextEntry:focus')) + clear
    flat += scope + '#FriendSearch TextEntry:focus{border-bottom:1px solid #a8b7be;}'
    for prefix, css in [('flat-', flat), ('clear-flat-', rules[friend] + flat)]:
        (root / (prefix + 'friend_menu.vcss_c')).write_bytes(append_styles(sources[friend], css.encode()))

if __name__=='__main__':
    prepare(Path(sys.argv[1]))

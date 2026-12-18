"""Attach Studio's optional UI scripts to the corresponding stock or compact layout."""
import sys
from pathlib import Path
from panorama import background_tree, blocks, items, name, readkv, replace_laco, value, writekv

folder = Path(__file__).resolve().parents[1] / 'designer/modules'
layouts = {
    'rank-mini':'friend_menu',
    'stats-player': 'showcase/dashboard_page_showcase',
    'stats-match': 'dashboard_page_post_game',
    'auto-stock': 'popups/popup_accept_match',
}
def attach(binary, script):
    payload = dict(blocks(binary))[b'LaCo']
    tree = (background_tree if payload[0] == 5 else readkv)(payload)
    nodes = tree['m_AST']['m_pRoot']['vecChildren']
    loader = next((node for node in nodes if node['eType'] == value('SCRIPTS')), None)
    if loader is None:
        loader = {'eType':value('SCRIPTS'), 'vecChildren':[]}
        nodes.insert(next(i for i,n in enumerate(nodes) if n['eType'] == value('PANEL')), loader)
    # Valve stores a single include in child. Keep it first when adding a second script.
    if 'child' in loader:
        loader.setdefault('vecChildren', []).insert(0, loader.pop('child'))
    loader.setdefault('vecChildren', []).append({'eType':value('INCLUDE'), 'child':{
        'eType':value('REFERENCE_COMPILED'), 'name':value('panorama/scripts/'+script+'.vjs')}})
    return replace_laco(binary,writekv(tree,b'\x043VK'+payload[4:20]))

def build_rank_profile(vpk):
    from panorama import walk, pid, attrs, attribute
    def panel(kind, **properties):
        return {"eType": value("PANEL"), "name": value(kind),
                "vecChildren": [attribute(k,v) for k,v in properties.items()]}
    key = 'panorama/layout/dashboard_page_profile_hero_stats.vxml_c'
    history = attach(items(vpk,lambda path:path==key)[key],'playsin_rank_editor')
    chunk = dict(blocks(history))[b'LaCo']
    tree = readkv(chunk)
    nodes = list(walk(tree['m_AST']['m_pRoot']))
    badge = next(n for n in nodes if pid(n)=='RankBadge')
    assert 'SelfOnly' in name(attrs(badge)['class'])
    parent = next(n for n in nodes if badge in n.get('vecChildren',[]))
    overlay = panel('Panel',id='PlaysinHistoryBadge',**{'class':'RankBadge SelfOnly'},hittest='false')
    parent['vecChildren'].insert(parent['vecChildren'].index(badge)+1,overlay)
    box = next(n for n in nodes if name(attrs(n).get('class',{}))=='MMRNumberContainer')
    box['vecChildren'].append(panel('Label',id='PlaysinLocalMMR',**{'class':'MMRValue'},text=''))
    # Use one hit target for both stock labels, preserving the original vertical flow.
    rating = next(n for n in nodes if box in n.get('vecChildren',[]))
    assert name(rating)=='Panel' and 'MMRValueContainer' in name(attrs(rating)['class'])
    rating['name']=value('Button')
    rating['vecChildren'].extend([attribute('id','PlaysinEditRank'),attribute('hittestchildren','false'),
        panel('Label',id='PlaysinRankEditHint',text='Изменить ПТС',hittest='false')])
    return replace_laco(history,writekv(tree,chunk[:20]))

if __name__ == '__main__':
    files = items(Path(sys.argv[1]),lambda path: path in {'panorama/layout/'+s+'.vxml_c' for s in layouts.values()})
    for key, path in layouts.items():
        binary = files['panorama/layout/'+path+'.vxml_c']
        script = 'playsin_own_medal' if key=='rank-mini' else 'playsin_stat_site' if key.startswith('stats') else 'playsin_auto_accept'
        (folder/(key+'.vxml_c')).write_bytes(attach(binary,script))
    (folder/'auto-compact.vxml_c').write_bytes(attach((folder/'popup_accept_match.vxml_c').read_bytes(),'playsin_auto_accept'))


    (folder/'own-rank.vxml_c').write_bytes(build_rank_profile(Path(sys.argv[1])))
    style_key='panorama/styles/dashboard_page_profile_stats_shared.vcss_c'
    (folder/'rank-history-stock.vcss_c').write_bytes(items(Path(sys.argv[1]),lambda path:path==style_key)[style_key])

    from prepare_portrait import append_styles
    for page, selectors in [('lobby_browser',['#FindLobby','#LobbyList']),
                            ('lobby',['#LobbyContent','#PlayersSection','#UnassignedPlayers','#SettingsContainer'])]:
        key = 'panorama/styles/'+page+'.vcss_c'
        css = ','.join(selectors)+'{background-image:none;background-color:#0000;box-shadow:none;}'
        (folder/('play-'+page+'.vcss_c')).write_bytes(append_styles(items(Path(sys.argv[1]),lambda p:p==key)[key],css.encode()))

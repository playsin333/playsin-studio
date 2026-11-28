"""Build the editable home-page resource from the user's installed Dota 2 layouts."""
import argparse
from copy import deepcopy
from pathlib import Path
from panorama import items, blocks, background_tree, writekv, replace_laco, walk, pid, name, value, attribute

parser = argparse.ArgumentParser()
parser.add_argument('vpk', type=Path)
args = parser.parse_args()
home = 'panorama/layout/dashboard_page_home.vxml_c'
news = 'panorama/layout/frontpage_contents.vxml_c'
tabs = 'panorama/layout/events/dark_carnival/tabs_dark_carnival.vxml_c'
files = items(args.vpk, lambda path: path in (home, news, tabs))

def read(key):
    data = dict(blocks(files[key]))[b'LaCo']
    return background_tree(data), b'\x043VK' + data[4:20]

tree, template = read(home)
page = next(n for n in walk(tree['m_AST']['m_pRoot']) if name(n) == 'DOTAHomePage')
source = next(n for n in walk(read(news)[0]['m_AST']['m_pRoot']) if name(n) == 'DOTAFrontpageContents')
panels = [deepcopy(n) for n in source['vecChildren'] if n['eType'] == value('PANEL')]
assert len(panels) == 3
from panorama import attrs
assert '742' in name(attrs(panels[0])['layout']) and name(panels[1]) == 'DOTAFrontpageCellDarkCarnival' and pid(panels[2]) == 'QuarteroCell'
page['vecChildren'] = [n for n in page['vecChildren'] if pid(n) != 'TodayPages']
for index, panel in enumerate(panels):
    panel['vecChildren'] = [n for n in panel.get('vecChildren', []) if name(n) != 'style' and not (index==1 and name(n)=='class')]
    if index == 1:
        actions = [name(attrs(n).get('onactivate', {})) for n in walk(read(tabs)[0]['m_AST']['m_pRoot'])]
        shop, = [action for action in actions if action.startswith('DOTAShowDarkCarnivalCandyShopPage(')]
        panel['vecChildren'].extend(attribute(k,v) for k,v in {
            'class':'FrontpageCell FrontPageDarkCarnivalCell','style':'width: 100%; height: 100%;',
            'hittest':'false','hittestchildren':'false'}.items())
        panel = {'eType':value('PANEL'),'name':value('Button'),'vecChildren':[
            attribute('id','DotaStudioCandyShop'), attribute('onactivate',shop), panel]}
    panel['vecChildren'].append(attribute('style','DS_CARD_' + str(index) + '_' + ' '*210))
    page['vecChildren'].append(panel)
dest = Path(__file__).resolve().parents[1] / 'designer/assets'
def save(file):
    (dest/file).write_bytes(replace_laco(files[home],writekv(tree,template)))
save('layout.bin')
movie = {'eType':value('PANEL'),'name':value('Movie'),'vecChildren':[attribute(k,v) for k,v in {
    'src':'{resources}/videos/dota_studio/lobby.webm','repeat':'true','autoplay':'onload','controls':'none','hittest':'false','disableactivatepause':'true','style':'DS_LOBBY_MOVIE_'.ljust(120)}.items()]}
attrs(movie)['src']['eType']=value('REFERENCE_PASSTHROUGH')
first = next(i for i,n in enumerate(page['vecChildren']) if n['eType']==value('PANEL'))
page['vecChildren'].insert(first,movie)
save('layout-film.bin')
# Optional clock uses Panorama's homepage lifecycle and the player's local time.
import struct
script_source='panorama/scripts/dota_studio_clock.vjs'
donor='panorama/scripts/leaf_pages/dashboard_page_ui_candyworks.vjs_c'
binary=items(args.vpk,lambda k:k==donor)[donor]
chunks=list(blocks(binary))
data=bytearray(binary[:16+12*len(chunks)])
for i,(tag,payload) in enumerate(chunks):
    if tag==b'DATA':
        payload=Path(__file__).with_name('clock.js').read_text(encoding='utf-8-sig').encode('utf-8').replace(b'/*CONFIG_SLOT*/null',b'/*CONFIG_SLOT*/null'+b' '*8192)
    start=16+12*i
    struct.pack_into('<4sII',data,start,tag,len(data)-start-4,len(payload))
    data.extend(payload)
struct.pack_into('<I',data,0,len(data))
(dest.parent/'modules/dota_studio_clock.vjs_c').write_bytes(data)
root=tree['m_AST']['m_pRoot']
root['vecChildren'].insert(next(i for i,n in enumerate(root['vecChildren']) if n is page),{
    'eType':value('SCRIPTS'),'vecChildren':[{'eType':value('INCLUDE'),'child':{'eType':value('REFERENCE_COMPILED'),'name':value(script_source)}}]})
# Add independent panels as direct children of the native home page. Only the
# two navigation buttons accept clicks, leaving the rest of the dashboard live.
patch_path = 'panorama/layout/banners/front_page_742.vxml_c'
patch = background_tree(dict(blocks(items(args.vpk, lambda k:k == patch_path)[patch_path]))[b'LaCo'])
patch_action, = {name(attrs(n).get('onactivate',{})) for n in walk(patch['m_AST']['m_pRoot'])
                 if name(attrs(n).get('onactivate',{})).startswith('DOTAShowPatchVersion(')}
actions = {'patch':patch_action, 'shop':shop}
for key in ('clock','date','timer','signature','lastFive','lastRanked','week','candies','patch','shop','utcClock','todayBalance','todayHero','resultStreak'):
    def slot(prefix, capacity):
        marker = 'DS_' + prefix + '_' + key + '_'
        return marker.ljust(capacity)
    label = {'eType':value('PANEL'),'name':value('Label'),'vecChildren':[
        attribute(k,v) for k,v in {
            'id':'StudioWidgetText_' + key,'hittest':'false','html':'false',
            'style':slot('TEXT',320)
        }.items()]}
    props = {'id':'StudioWidget_' + key,'hittest':'true' if key in actions else 'false',
             'hittestchildren':'false','style':slot('BOX',448)}
    if key in actions:props['onactivate'] = actions[key]
    children = [label]
    if key == 'lastRanked':
        for part in ['portrait', 'hero', 'result', 'score', 'mmr', *['item' + str(i) for i in range(1, 7)]]:
            children.append({'eType':value('PANEL'), 'name':value('Label'), 'vecChildren':[
                attribute(k, v) for k, v in {'id':'StudioMatchPart_' + part, 'hittest':'false',
                'html':'false', 'style':('DS_MATCH_' + part + '_').ljust(512)}.items()]})
    page['vecChildren'].append({'eType':value('PANEL'),'name':value('Button' if key in actions else 'Panel'),
        'vecChildren':[attribute(k,v) for k,v in props.items()] + children})
save('layout-film-clock.bin')
page['vecChildren'].remove(movie)
save('layout-clock.bin')


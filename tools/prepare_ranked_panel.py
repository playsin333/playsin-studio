"""Prepare ranked compact panel with the native ranked section and a local view switch."""
import sys
from pathlib import Path
from panorama import items, blocks, background_tree, readkv, writekv, replace_laco, value, walk, pid

modules=Path(__file__).resolve().parents[1]/'designer/modules'
key='panorama/layout/play.vxml_c'
stock=items(Path(sys.argv[1]),lambda path:path==key)[key]
for stem,source,motion in [('ranked-play',stock,False),('ranked-play-motion',(modules/'panel-play-motion.vxml_c').read_bytes(),True)]:
    chunk=dict(blocks(source))[b'LaCo']
    tree=readkv(chunk) if motion else background_tree(chunk)
    root=tree['m_AST']['m_pRoot']
    sections={pid(n):n for n in walk(root) if pid(n)}
    assert all(key in sections for key in ('RankedSection','RankDisplayContainer','PlaySlideOutContent','GameStyle_Ranked','PlayButton'))
    scripts=next((n for n in root['vecChildren'] if n['eType']==value('SCRIPTS')),None)
    if scripts is None:
        scripts={'eType':value('SCRIPTS'),'vecChildren':[]}
        root['vecChildren'].insert(next(i for i,n in enumerate(root['vecChildren']) if n['eType']==value('PANEL')),scripts)
    scripts['vecChildren'].append({'eType':value('INCLUDE'),'child':{'eType':value('REFERENCE_COMPILED'),'name':value('panorama/scripts/playsin_ranked_panel.vjs')}})
    result=replace_laco(source,writekv(tree,b'\x043VK'+chunk[4:20]))
    assert readkv(dict(blocks(result))[b'LaCo'])==tree
    (modules/(stem+'.vxml_c')).write_bytes(result)

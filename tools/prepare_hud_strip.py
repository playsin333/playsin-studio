"""Build full lower-HUD frames from the installed HUD. All added panels ignore hit-testing."""
import argparse,json,zlib
from copy import deepcopy
from pathlib import Path
from panorama import items,blocks,background_tree,replace_laco,writekv,readkv,attrs,pid,name,value,attribute,walk
from prepare_portrait import HUD,HUD_STYLE,append_styles,panel

OUTPUT=Path(__file__).resolve().parents[1]/'designer/modules'
ANCHORS={'map':'minimap_block','abilities':'AbilitiesAndStatBranch','items':'inventory','shop':'shop_launcher_block'}
# Reference rectangles in the authentic 1280x720 Invoker crop, whose top starts at screen Y=544.
RECTS={'map':[2,16,160,159],'portrait':[322,176-145*2/3,106,145*2/3],'abilities':[435,80,357,52],'items':[793,79,138,97],'shop':[1085,131,194,44]}

def decoration(theme):
    shapes=[]
    def add(ax,ay,x,y,w,h,color,angle=0):
        shapes.append(dict(ax=ax,ay=ay,x=x,y=y,w=w,h=h,color=color,angle=angle))
    for top in ('top','bottom'):
        if theme=='mono':
            add('left',top,0,0,'100%',2,'#303030')
            for side in ('left','right'):
                add(side,top,1,1,30,2,'#e5e5e5')
                add(side,top,1,2,2,18,'#989898')
        elif theme=='forge':
            add('left',top,0,0,'100%',3,'#6c4c31')
            for side in ('left','right'):
                add(side,top,0,0,34,3,'#e9bd7f')
                add(side,top,0,2,3,17,'#aa7c4a')
                add(side,top,4,4,11,3,'#7f5532')
                add(side,top,4,4,3,3,'#f0d09a')
        elif theme=='glacier':
            for side in ('left','right'):
                add(side,top,0,0,48,2,'#87eaf5')
                add(side,top,0,0,2,20,'#b1e9f9')
                add(side,top,4,4,17,2,'#577f9c')
                add(side,top,9,4,8,2,'#c4f0fb',-35 if side=='left' else 35)
            add('center',top,0,0,20,2,'#48aabc')
        elif theme=='jade':
            add('left',top,0,0,'100%',4,'#235448')
            add('left',top,0,0,'100%',1,'#a5aa78')
            for side in ('left','right'):
                add(side,top,1,1,15,4,'#c0a570')
                add(side,top,3,2,8,8,'#234d44',45)
                add(side,top,5,4,4,4,'#b5c9a0',45)
    return shapes

def make_panel(id):
    return {'eType':value('PANEL'),'name':value('Panel'),'vecChildren':[attribute('id',id),attribute('hittest','false'),attribute('hittestchildren','false')]}
def dim(n):return n if isinstance(n,str) else f'{n}px'
def build_scales(stock_vpk):
    path='panorama/styles/hudstyles.vcss_c'
    style=items(stock_vpk,lambda key:key==path)[path]
    manifest={}
    for percent in range(70,100,5):
        css=(f'#HUDElements #lower_hud,#HUDElements #minimap_container,#HUDElements #DotaStudioCustomStrip'
             f'{{transform-origin:50% 100%;pre-transform-scale2d:{percent/100:g};}}')
        result=append_styles(style,css.encode('ascii'))
        (OUTPUT/f'hud-scale-{percent}.vcss_c').write_bytes(result)
        manifest[percent]=zlib.crc32(result)
    (OUTPUT/'hud-scale-manifest.json').write_text(json.dumps(manifest,separators=(',',':'))+'\n',encoding='utf8')

def build(stock_vpk):
    build_scales(stock_vpk)
    files=items(stock_vpk,lambda n:n in (HUD,HUD_STYLE))
    resource=files[HUD];chunk=dict(blocks(resource))[b'LaCo'];original=background_tree(chunk)
    check=dict(blocks(files[HUD_STYLE]))[b'DATA'];assert b'#minimap_block{width: 244px;height: 244px;' in check
    manifest={};spec={}
    for theme in ('mono','forge','glacier','jade','custom'):
        tree=deepcopy(original);root=tree['m_AST']['m_pRoot'];rules=[]
        if theme=='custom':
            # Insert after lower_hud but before the unrelated HUD panels (scoreboard, notices).
            hud=panel(root,'HUDElements');idx=hud['vecChildren'].index(panel(hud,'lower_hud'))+1
            hud['vecChildren'].insert(idx,make_panel('DotaStudioCustomStrip'))
            rules.append('#DotaStudioCustomStrip{ignore-parent-flow:true;horizontal-align:center;vertical-align:bottom;width:100%;height:24.444444%;background-image:url("s2r://panorama/images/dota_studio/hud_strip_png.vtex");background-size:100% 100%;background-repeat:no-repeat;}')
        else:
            pieces=decoration(theme);spec[theme]=pieces
            for zone,anchor in ANCHORS.items():
                sid='DotaStudioHud_'+zone;parent=panel(root,anchor);container=make_panel(sid);parent['vecChildren'].append(container)
                rules.append(f'#{sid}{{ignore-parent-flow:true;width:100%;height:100%;overflow:clip;horizontal-align:center;vertical-align:center;}}')
                for i,s in enumerate(pieces):
                    id=sid+str(i);container['vecChildren'].append(make_panel(id))
                    ax,ay=s['ax'],s['ay'];mx='left' if ax in ('left','center') else 'right'
                    body=f"horizontal-align:{ax};vertical-align:{ay};width:{dim(s['w'])};height:{dim(s['h'])};margin-{mx}:{s['x']}px;margin-{ay}:{s['y']}px;background-color:{s['color']};"
                    if s['angle']:body+=f"transform:rotateZ({s['angle']}deg);"
                    rules.append('#'+id+'{'+body+'}')
        xml=replace_laco(resource,writekv(tree,b'\x043VK'+chunk[4:20]))
        checked=readkv(dict(blocks(xml))[b'LaCo'])
        for n in walk(checked['m_AST']['m_pRoot']):
            if pid(n).startswith('DotaStudio'):
                assert all(name(attrs(n)[k])=='false' for k in ('hittest','hittestchildren'))
        if theme=='custom':panel(checked['m_AST']['m_pRoot'],'HUDElements')['vecChildren'].pop(idx)
        else:
            for a in ANCHORS.values():panel(checked['m_AST']['m_pRoot'],a)['vecChildren'].pop()
        assert checked==original
        css=append_styles(files[HUD_STYLE],''.join(rules).encode('ascii'))
        for ext,data in [('vxml_c',xml),('vcss_c',css)]: (OUTPUT/f'hud-full-{theme}.{ext}').write_bytes(data)
        manifest[theme]=[zlib.crc32(xml),zlib.crc32(css)]
    (OUTPUT/'hud-full-manifest.json').write_text(json.dumps(manifest,separators=(',',':'))+'\n',encoding='utf-8')
    (OUTPUT/'hud-strip-shapes.json').write_text(json.dumps({'rects':RECTS,'themes':spec},separators=(',',':'))+'\n',encoding='utf-8')
if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('vpk',type=Path);build(parser.parse_args().vpk)

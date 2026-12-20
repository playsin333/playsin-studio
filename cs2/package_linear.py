"""Bundle the Workshop-built environment with the animated materials in a private template."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
from panorama import items,package

staging,addon,engine=map(Path,sys.argv[1:4])
for source,name in (('clean','clean'),('hd','agent')):
    normal=items(engine/'templates'/(name+'.vpk'))
    data=items(staging/(source+'.vpk'))
    assert any('post_vanity_3101.vmdl_c' in key for key in data)
    assert (staging/(source+'.txt')).read_text(encoding='utf-8-sig').count('classname = "post_processing_volume"')==1
    assert (staging/(source+'.txt')).read_text(encoding='utf-8-sig').count('classname = "csgo_player_previewmodel"')==7
    # The scene geometry points to the exact same four material file names.
    for key,value in normal.items():
        if key.endswith('.vtex_c'):
            data[key]=value
        if key.endswith('.vmat_c'):
            material=(addon/key).read_bytes()
            assert any(key[:-2].encode() in b for k,b in data.items() if k.endswith('.vmdl_c'))
            assert any(k[:-2].encode() in material for k in normal if k.endswith('.vtex_c'))
            data[key]=material
    post='postprocess/studio_linear.vpost_c'
    assert any(post[:-2].encode() in b for b in data.values())
    data[post]=(addon/post).read_bytes()
    target=engine/'templates'/('linear-'+name+'.vpk')
    target.write_bytes(package(data))
    assert items(target)==data
    print(name,len(data),'resources',target.stat().st_size)

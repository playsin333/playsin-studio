"""Prepare an optional map master for a comparison in the lobby.

Only a private copy of the user's already built scene and the local Workshop
postprocessing template are used. The existing map and packaged UI stay intact.
"""
from pathlib import Path
import re,sys,uuid

source=Path(sys.argv[1])
output=Path(sys.argv[2])
template=Path(sys.argv[3])
output.mkdir(parents=True,exist_ok=True)
post=template.read_text(encoding='utf-8-sig')
for field, value in {
    'm_flBloomStrength':'0.0','m_flScreenBloomStrength':'0.0','m_flBlurBloomStrength':'0.0',
    'm_flSkyboxBloomStrength':'0.0','m_flExposureBias':'0.0','m_flWhitePoint':'1.0',
    'm_bUseLocalTonemapOperator':'false'
}.items():
    post, count=re.subn(r'(\b'+field+r'\s*=\s*)[^\s]+',lambda m:m.group(1)+value,post)
    assert count==1,(field,count)
(output/'studio_linear.vpost').write_text(post,encoding='utf8')
vm=(source/'mapbuild/template.txt').read_text(encoding='utf-8-sig')
pos=vm.index('"classname" "string" "post_processing_volume"')
at=vm.rindex('\t\t\t"CMapEntity"',0,pos)
volume=vm[at:vm.index('\n\t\t\t},',pos)+5]
assert volume.count('"CMapMesh"')==1
volume=volume.replace('"master" "string" "0"','"master" "string" "1"')
volume=volume.replace('"targetname" "string" ""','"targetname" "string" "post_vanity"')
volume=volume.replace('"fadetime" "string" "1.0"','"fadetime" "string" "0.0"')
volume=volume.replace('lighting/postprocessing/editor/toolsscene_default.vpost','postprocess/studio_linear.vpost')
volume=volume.replace('"materials/dev/reflectivity_30.vmat"','"materials/tools_postprocess_volume.vmat"')
volume=volume.replace('"32 80 64"','"-1049.8173 660.072 86.99863"')
volume=re.sub(r'"elementid" "[\w-]+"',lambda m:'"elementid" "'+str(uuid.uuid4())+'"',volume)
n=iter([3101,3102])
volume=re.sub(r'"nodeID" "int" "\d+"',lambda m:'"nodeID" "int" "'+str(next(n))+'"',volume)
n=iter([3101,3102])
volume=re.sub(r'"referenceID" "uint64" "\w+"',lambda m:'"referenceID" "uint64" "0x%x"'%next(n),volume)
for name in ['clean','hd']:
    s=(source/name/'de_ancient_vanity.vmap').read_text(encoding='utf-8-sig')
    s=s.replace('lighting/postprocessing/editor/toolsscene_default.vpost','postprocess/studio_linear.vpost')
    begin=s.index('\t\t\t"CMapEntity"',s.index('"world" "CMapWorld"'))
    s=s[:begin]+volume+',\n'+s[begin:]
    assert s.count('"classname" "string" "post_processing_volume"')==1
    assert s.count('"classname" "string" "csgo_player_previewmodel"')==7
    assert s.count('"CMapMesh"')==5
    (output/(name+'.vmap')).write_text(s,encoding='utf-8')
    print(name,len(s),s.count('"dof_enabled" "string" "0"'))

from pathlib import Path
import sys, re, json, subprocess as sp
engine,audit,game=map(Path,sys.argv[1:4])
sys.path.insert(0,str(engine))
import scene
ri=game/'bin/win64/resourceinfo.exe'
report=[]
for path in list((engine/'ready').glob('*.vpk'))+list((audit/'profile/scenes').glob('*.vpk')):
    info=json.loads(path.with_suffix('.json').read_text('utf8'))
    files=scene.items(path)
    ok,errors=0,[]
    for key in files:
        proc=sp.run([str(ri),'-game',str(game/'csgo'),'-i',str(path)+'/'+key,'-b','DATA'],stdout=sp.PIPE,stderr=sp.STDOUT,timeout=25)
        raw=proc.stdout.decode('utf-8','replace')
        if proc.returncode!=0 or 'Resource Name:' not in raw:
            errors.append([key,proc.returncode,raw[-150:]])
        else:ok+=1
        if key.endswith('.vents_c'):
            points=re.findall(r'classname = "csgo_player_previewmodel"[\s\S]{1,140}?origin = \[ ([-.0-9]+), ([-.0-9]+),',raw)
            assert len(points)==7 and raw.count('dof_enabled = false')>=90
            assert ('postprocess/studio_linear.vpost' in raw)==info.get('linear',False)
            assert all((float(y)>0)==info['agent'] for x,y in points)
            (audit/('entities-'+path.stem[:8]+'.txt')).write_text(raw,encoding='utf-8')
        if key.endswith('studio_linear.vpost_c'):
            assert 'm_flWhitePoint = 1.0' in raw and 'm_flBloomStrength = 0.0' in raw
    report.append(dict(label=path.stem[:8],total=len(files),ok=ok,failures=errors))
    print(path.stem[:8],ok,len(files),str(errors[:1])[:220],flush=True)
(audit/'resourceinfo.json').write_text(json.dumps(report,indent=2),encoding='utf8')
assert all(not x['failures'] for x in report)

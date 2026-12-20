"""Read back VPK/BC7 pixels and compare all frame positions numerically; never writes media."""
import sys, json, struct, time, tempfile
from pathlib import Path
from statistics import median
import numpy as np
from PIL import Image
root=Path(sys.argv[1])
sys.path.insert(0,str(root))
import scene
import lz4.block as lz
work=Path(sys.argv[2])
N=8192

def extract(path):
    files=scene.items(path)
    planes=[None]*4
    for name,value in files.items():
        if not name.endswith('.vtex_c'):continue
        pos=struct.unpack_from('<I',value)[0]
        quadrant=int(name.split('panel')[-1][0])
        assert pos+struct.unpack_from('<I',value,pos-40)[0]==len(value)
        data=lz.decompress(value[pos:],uncompressed_size=N*N)
        planes[quadrant]=np.frombuffer(data,dtype='uint8').reshape((2048,2048,16))
    assert all(v is not None for v in planes)
    return planes

def block(plane,num):
    x=round(num%10*N/10)+3
    y=round((num//10)*N/20)+3
    a=x//4;b=(x+813+3)//4;c=y//4;d=(y+404+3)//4
    raw=plane[c:d,a:b].tobytes()
    decoded=Image.frombytes('RGBA', ((b-a)*4,(d-c)*4),raw,'bcn',7)
    return np.asarray(decoded)[y%4:y%4+404,x%4:x%4+813,:3]

def evaluate(path):
    artifact=json.loads(path.with_suffix('.json').read_text(encoding='utf8'))
    assert scene.sha(path)==artifact['sha']
    settings=scene.options(artifact)
    src,still=scene.source_for(work/'profile/media',artifact['source'])
    planes=extract(path)
    working=tempfile.TemporaryDirectory()
    cmd=[str(root/'ffmpeg.exe'),'-nostdin','-v','error','-i',str(src),'-vf',scene.filter_chain(settings,Path(working.name)),'-frames:v','1' if still else '200','-pix_fmt','rgba','-f','rawvideo','-']
    stats=[]
    with working,scene.sp.Popen(cmd,stdout=scene.sp.PIPE,cwd=working.name) as p:
        for i in range(200):
            if not still or i==0:
                target=np.frombuffer(p.stdout.read(808*1626*4),np.uint8).reshape((808,1626,4))[:,:,:3]
            frame=np.empty((808,1626,3),np.uint8)
            for quadrant,plane in enumerate(planes):
                x=(quadrant%2)*813;y=(quadrant//2)*404
                frame[y:y+404,x:x+813]=block(plane,i)
            error=np.subtract(frame,target,dtype=np.float32)
            mae=np.abs(error).mean()
            seam=max(np.abs(error[402:406,:,:]).mean(),np.abs(error[:,811:815,:]).mean())
            psnr=10*np.log10(255**2/max(.000001,(error*error).mean()))
            stats.append([i,round(float(mae),3),round(float(seam),3),round(float(psnr),2)])
        assert p.wait(30)==0
    assert len(stats)==scene.FRAME_COUNT
    result=dict(name=src.name,variant=('linear' if artifact.get('linear') else 'standard'),agent=artifact['agent'],
                frames=len(stats),mae_max=max(v[1] for v in stats),seam_max=max(v[2] for v in stats),psnr_min=min(v[3] for v in stats),
                psnr_median=median(v[3] for v in stats))
    print(result,flush=True)
    (work/('quality-'+path.stem[:9]+'.json')).write_text(json.dumps(dict(**result,values=stats),indent=2),encoding='utf8')
    assert result['mae_max']<6 and result['seam_max']<10 and result['psnr_min']>26
    return result

if __name__=='__main__':
    files=list((root/'ready').glob('*.vpk'))+list((work/'profile/scenes').glob('*.vpk'))
    for path in files:
        evaluate(path)

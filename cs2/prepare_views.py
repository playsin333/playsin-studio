"""Read the installed client's own crosshair plates and radar layers into a private preview folder."""
from pathlib import Path
import sys, struct, subprocess

here = Path(__file__).resolve().parent
engine, cs = [Path(s).resolve() for s in sys.argv[1:]]
sys.path[:0] = [str(engine / 'deps'), str(here.parent / 'tools')]
from panorama import items, blocks
import lz4.block

dest = engine / 'visual'
dest.mkdir(exist_ok=True, parents=True)
wanted = {}
for key in 'mirage ancient dust2 inferno nuke anubis cache'.split():
    wanted['panorama/images/crosshair/xhair_'+key+'_png.vtex_c'] = 'map-'+key
    wanted['panorama/images/overheadmaps/de_'+key+'_radar_psd.vtex_c'] = 'radar-'+key
sources = items(cs / 'pak01_dir.vpk', wanted.__contains__)
assert sources.keys() == wanted.keys()
for name, data in sources.items():
    header = dict(blocks(data))[b'DATA']
    w,h,depth,fmt,mips = struct.unpack_from('<HHHBB',header,20)
    payload = data[struct.unpack_from('<I',data)[0]:]
    target = dest / (wanted[name]+'.png')
    if fmt == 18:
        assert payload.startswith(b'\x89PNG\r\n\x1a\n') and (w,h) == (2560,1440)
        target.write_bytes(payload)
    else:
        assert fmt == 28 and (w,h,depth,mips) == (1024,1024,1,1)
        raw = lz4.block.decompress(payload,uncompressed_size=w*h*4)
        assert len(raw) == w*h*4
        subprocess.run([str(engine/'ffmpeg.exe'),'-y','-loglevel','error','-f','rawvideo','-pix_fmt','bgra','-s','1024x1024',
                        '-i','pipe:0','-frames:v','1',str(target)],input=raw,check=True)
    print(target.name, target.stat().st_size)
# The two HUD weapon canvases are shipped separately as anonymous PNG files.

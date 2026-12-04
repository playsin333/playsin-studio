"""Copy only the compiled PCM descriptor; verify the standard announcer event names."""
import json
import struct
import sys
from pathlib import Path
from panorama import blocks, items, unpack_lz4

designer=Path(__file__).resolve().parents[1]/'designer'
source='sounds/ui/buttonclick.vsnd_c'
events='soundevents/voscripts/game_sounds_vo_announcer_killing_spree.vsndevts_c'
folder='sounds/vo/announcer_killing_spree/'
catalog=json.loads((designer/'assets/sound-events.json').read_text('utf8'))
keys={k for k in catalog if not k.startswith("ui/")}
ui_paths={"sounds/"+k+".vsnd_c" for k in catalog if k.startswith("ui/")}
resources=items(Path(sys.argv[1]), lambda p:p in ui_paths or p in (source,events) or p in {folder+k+'.vsnd_c' for k in keys})
assert ui_paths.issubset(resources)
data=dict(blocks(resources[events]))[b'DATA']
strings=unpack_lz4(data[120:120+struct.unpack_from('<I',data,76)[0]])[:struct.unpack_from('<I',data,28)[0]].split(b'\0')
for key in keys:
    assert folder+key+'.vsnd_c' in resources
    assert ('announcer_killing_spree_'+key).encode() in strings and (folder+key+'.vsnd').encode() in strings
pcm=resources[source]
size=struct.unpack_from('<I',pcm)[0]
header=bytearray(pcm[:size])
data=dict(blocks(header))[b'DATA']
assert len(data)==40 and header.endswith(data) and struct.unpack_from('<III',data)==(0x2b111941,0xffffffff,(len(pcm)-size)//4)
for offset in (8,12,28):
    struct.pack_into('<I',header,size-40+offset,0)
(designer/'modules/announcer-pcm.header').write_bytes(header)

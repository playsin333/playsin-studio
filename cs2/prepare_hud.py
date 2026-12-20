"""Read the installed HUD's pictograms and anonymous stock avatars for a private Studio preview."""
import re
import struct
import subprocess
import sys
import tempfile
from pathlib import Path
from xml.etree import ElementTree

engine, client = (Path(arg).resolve() for arg in sys.argv[1:])
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from panorama import blocks, items

dest = engine / "visual"
dest.mkdir(parents=True, exist_ok=True)
icons = {
    "ak47": "icons/equipment/ak47",
    "glock": "icons/equipment/glock",
    "knife": "icons/equipment/knife_t",
    "smoke": "icons/equipment/smokegrenade",
    "flash": "icons/equipment/flashbang",
    "bomb": "icons/equipment/c4",
    "vest": "hud/teamcounter/armor_helmet",
    "clip": "hud/ammo_reserve_banana_mag",
    "ct": "icons/ui/ct_logo_1c",
    "t": "icons/ui/t_logo_1c",
}
wanted = {"panorama/images/" + src + ".vsvg_c": "hud-" + key + ".svg" for key, src in icons.items()}
for i in range(1, 11):
    wanted[f"panorama/images/avatars/avatar_sub_{i:02d}_psd.vtex_c"] = f"avatar-{i}.png"
files = items(client / "pak01_dir.vpk", wanted.__contains__)
if files.keys() != wanted.keys():
    raise ValueError(f"Missing HUD resources: {wanted.keys() - files.keys()}")
for src, name in wanted.items():
    buf = files[src]
    data = dict(blocks(buf))[b"DATA"]
    path = dest / name
    if name.endswith(".svg"):
        raw = data[6:].strip()
        if (len(raw) > 65536 or not raw.endswith(b"</svg>") or
                re.search(rb"<!ENTITY|<script\b|<foreignObject|\bon\w+\s*=|\bhref\s*=|url\(\s*[^#]", raw, re.I)):
            raise ValueError("Unexpected SVG content: " + name)
        if ElementTree.fromstring(raw).tag.split("}")[-1] != "svg":
            raise ValueError("Not an SVG: " + name)
        path.write_bytes(raw)
    else:
        # The installed client stores these as one DXT5 mip. Supply a DDS header to
        # the decoder to get the original 184 x 184 avatar at its native dimensions.
        w, h, depth, fmt, levels = struct.unpack_from("<HHHBB", data, 20)
        payload = buf[struct.unpack_from("<I", buf)[0]:]
        if (w, h, depth, fmt, levels) != (184, 184, 1, 2, 1) or len(payload) != w*h:
            raise ValueError("Unexpected avatar encoding: " + name)
        header = struct.pack("<4s7I44x2I4s20xI16x", b"DDS ", 124, 0x81007, h, w, len(payload), 0, 1, 32, 4, b"DXT5", 4096)
        if b'YCoCg' not in buf[:struct.unpack_from("<I", buf)[0]]:
            raise ValueError("Unexpected color space: " + name)
        # These DXT5 blocks store Y in alpha and Co/Cg in R/G, not RGBA.
        scale = "(b(X,Y)/8+1)"
        co, cg, y = f"((r(X,Y)-128)/{scale})", f"((g(X,Y)-128)/{scale})", "alpha(X,Y)"
        rgb = f"format=gbrap,geq=r='clip({y}+{co}-{cg},0,255)':g='clip({y}+{cg},0,255)':b='clip({y}-{co}-{cg},0,255)':a=255,format=rgb24"
        with tempfile.TemporaryDirectory() as work:
            source = Path(work)/"avatar.dds"
            source.write_bytes(header+payload)
            subprocess.run([str(engine/"ffmpeg.exe"), "-loglevel", "error", "-i", str(source),
                            "-vf", rgb, "-frames:v", "1", "-y", str(path)], check=True)
print("Local HUD resources:", len(files))

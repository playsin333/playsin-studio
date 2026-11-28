"""Generate hero-aware portrait templates from the installed Dota base VPK, read-only.

The base layout has two DOTAPortrait instances. Only portraitHUD runs the selector.
Stock skywrath_vengeful_arcana sets a Movie with SetMovie(file://{resources}/...).
A separate native Movie leaves all stock buttons, fallback media and frames in place.
"""
import json
import struct
import sys
import zlib
from pathlib import Path
from panorama import attribute, background_tree, blocks, items, name, pid, readkv, replace_laco, value, writekv
from prepare_portrait import LAYOUT, STYLE, append_styles, build, panels
from prepare_hud import insert_frame, shapes, styles

OUT = Path(__file__).resolve().parents[1] / "designer/modules"
DONOR = "panorama/scripts/leaf_pages/dashboard_page_ui_candyworks.vjs_c"
SCRIPT = "panorama/scripts/dota_studio_hero_portrait.vjs"
RULE = (b"#DotaStudioHeroMovie{visibility:collapse;width:159px;height:145px;horizontal-align:left;"
        b"vertical-align:top;x:16px;y:16px;}#portraitHUD #DotaStudioHeroMovie.DotaStudioAssigned{visibility:visible;}")


def write(vpk):
    stock = items(vpk, lambda p: p in (LAYOUT, STYLE, DONOR))
    legacy = list(build(vpk).values())
    manifest = {}
    for common in (False, True):
        base, css = legacy if common else (stock[LAYOUT], stock[STYLE])
        laco = dict(blocks(base))[b"LaCo"]
        tree = background_tree(laco) if laco.startswith(b"\x053VK") else readkv(laco)
        root = tree["m_AST"]["m_pRoot"]
        portrait, = panels(root)
        children = panels(portrait)
        lower = next(child for child in children if name(child.get("child", {}).get("child", {})) == "LowerOverlay")
        movie = {"eType": value("PANEL"), "name": value("Movie"), "vecChildren": [
            attribute(k,v) for k,v in dict(id="DotaStudioHeroMovie", repeat="true", autoplay="onload", controls="none",
                                         disableactivatepause="true", hittest="false", hittestchildren="false").items()]}
        portrait["vecChildren"].insert(portrait["vecChildren"].index(lower), movie)
        root["vecChildren"].insert(root["vecChildren"].index(portrait), {"eType": value("SCRIPTS"), "vecChildren": [
            {"eType": value("INCLUDE"), "child": {"eType": value("REFERENCE_COMPILED"), "name": value(SCRIPT)}}]})
        assert [pid(c) for c in panels(portrait) if pid(c) in ("InspectButton","ReportUserButton")] == ["InspectButton","ReportUserButton"]
        xml = replace_laco(base, writekv(tree, b"\x043VK" + laco[4:20]))
        for theme, pieces in {"stock": [], **shapes()}.items():
            key = theme + ("-common" if common else "")
            layout = insert_frame(xml,len(pieces)) if pieces else xml
            style = append_styles(css,RULE + (styles(pieces) if pieces else b""))
            for ext, raw in (("vxml_c",layout),("vcss_c",style)):
                (OUT / ("hero-portrait-" + key + "." + ext)).write_bytes(raw)
            manifest[key]=[zlib.crc32(layout),zlib.crc32(style)]
    js=Path(__file__).with_name("hero_portrait.js").read_text(encoding="utf-8-sig").encode("utf8")
    js=js.replace(b"/*DS_HERO_KEYS*/[]",b"/*DS_HERO_KEYS*/"+b"[]".ljust(4096))
    donor=stock[DONOR];chunks=list(blocks(donor));result=bytearray(donor[:16+12*len(chunks)])
    for i,(tag,data) in enumerate(chunks):
        offset=16+12*i
        payload=js if tag==b"DATA" else data
        struct.pack_into("<4sII",result,offset,tag,len(result)-offset-4,len(payload))
        result+=payload
    struct.pack_into("<I",result,0,len(result))
    (OUT / "hero-portrait.vjs_c").write_bytes(result)
    (OUT / "hero-portrait-manifest.json").write_text(json.dumps(manifest,separators=(",",":"))+"\n",encoding="utf8")


if __name__=="__main__":
    write(Path(sys.argv[1]))

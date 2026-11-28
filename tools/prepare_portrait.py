"""Generate Dota Studio's optional HUD portrait overlay using local Valve resources.

Usage: python tools/prepare_portrait.py <game/dota/pak01_dir.vpk>
Writes only the two packaged templates under designer/modules. The actual movie
is generated separately from the user's media as a silent WebM with a 159:145
aspect ratio. No game files or player settings are modified.

Valve sources: panorama/layout/hud/{hud_reborn,dota_hud_portrait}.vxml_c and
panorama/styles/hud/{hud_reborn,dota_hud_portrait}.vcss_c. Only the latter
portrait-specific layout and stylesheet are shipped. hud_reborn is read to
verify the coordinate frame, the native click targets, and panel placement.
"""

import argparse
from copy import deepcopy
from pathlib import Path
import struct

from panorama import attribute, attrs, background_tree, blocks, items, name
from panorama import pid, readkv, replace_laco, value, walk, writekv


LAYOUT = "panorama/layout/hud/dota_hud_portrait.vxml_c"
STYLE = "panorama/styles/hud/dota_hud_portrait.vcss_c"
HUD = "panorama/layout/hud/hud_reborn.vxml_c"
HUD_STYLE = "panorama/styles/hud/hud_reborn.vcss_c"
MOVIE_SRC = "{resources}/videos/dota_studio/portrait.webm"
PANEL_ID = "DotaStudioPortraitMovie"

# The native PortraitLocation aligns to the bottom. Its 175x175 image is
# translated (-16,+14) in a 159x145 clip, so the visible top left is (16,16)
# in portraitHUD's local coordinates: 175 - 145 - 14 = 16.
RULES = (
    "#" + PANEL_ID + "{visibility:collapse;width:159px;height:145px;"
    "horizontal-align:left;vertical-align:top;x:16px;y:16px;}"
    "#portraitHUD.IsHero #" + PANEL_ID + ","
    ".IsHero #portraitHUD #" + PANEL_ID + "{visibility:visible;}"
).encode("ascii")


def panel(root, panel_id):
    result, = (n for n in walk(root) if pid(n) == panel_id)
    return result


def panels(node):
    return [n for n in node.get("vecChildren", []) if n["eType"] == value("PANEL")]


def append_styles(resource, rules):
    chunks = list(blocks(resource))
    result = bytearray(resource[:16 + 12 * len(chunks)])
    for i, (tag, data) in enumerate(chunks):
        result.extend(bytes(-len(result) % 16))
        pos = 16 + 12 * i
        payload = data + rules if tag == b"DATA" else data
        struct.pack_into("<4sII", result, pos, tag, len(result) - pos - 4, len(payload))
        result.extend(payload)
    struct.pack_into("<I", result, 0, len(result))
    return bytes(result)


def build(vpk):
    stock = items(vpk, lambda path: path in (LAYOUT, STYLE, HUD, HUD_STYLE))
    hud = background_tree(dict(blocks(stock[HUD]))[b"LaCo"])["m_AST"]["m_pRoot"]
    group = panel(hud, "PortraitGroup")
    container = panel(group, "PortraitContainer")
    primary = panel(container, "portraitHUD")
    overlay = panel(container, "portraitHUDOverlay")
    assert name(primary) == name(overlay) == "DOTAPortrait"
    assert name(attrs(primary)["onmouseover"]) == "DOTAHUDShowVisionRange();"
    assert name(attrs(primary)["onmouseout"]) == "DOTAHUDHideVisionRange();"
    assert name(attrs(primary)["class"]) == "PortraitLocation"
    hud_css = dict(blocks(stock[HUD_STYLE]))[b"DATA"]
    for rule in (b"#PortraitGroup{width: 159px;height: 145px;",
                 b"#PortraitContainer{width: 100%;height: 100%;overflow: clip;",
                 b".PortraitLocation{vertical-align: bottom;}",
                 b"#portraitHUD{width: 175px;height: 175px;transform: translateY( 14px ) translateX( -16px );"):
        assert rule in hud_css, "Stock portrait geometry changed; revisit framing."

    template = dict(blocks(stock[LAYOUT]))[b"LaCo"]
    original = background_tree(template)
    tree = deepcopy(original)
    portrait, = panels(tree["m_AST"]["m_pRoot"])
    assert name(portrait) == "DOTAPortrait"
    children = panels(portrait)
    assert name(children[0]["child"]["child"]) == "LowerOverlay"
    assert [pid(child) for child in children[1:]] == ["InspectButton", "ReportUserButton"]
    assert name(attrs(children[1])["onactivate"]) == "DOTAHUDInspect();"
    assert name(attrs(children[2])["onactivate"]) == "DOTAHUDShowReportUserPopup();"
    movie = {"eType": value("PANEL"), "name": value("Movie"), "vecChildren": [
        attribute(k, v) for k, v in {
            "id": PANEL_ID, "src": MOVIE_SRC, "repeat": "true",
            "autoplay": "onload", "controls": "none", "disableactivatepause": "true",
            "hittest": "false", "hittestchildren": "false",
        }.items()
    ]}
    attrs(movie)["src"]["eType"] = value("REFERENCE_PASSTHROUGH")
    portrait["vecChildren"].insert(portrait["vecChildren"].index(children[0]), movie)
    patched = replace_laco(stock[LAYOUT], writekv(tree, b"\x043VK" + template[4:20]))
    decoded = readkv(dict(blocks(patched))[b"LaCo"])
    assert decoded == tree
    portrait, = panels(decoded["m_AST"]["m_pRoot"])
    portrait["vecChildren"].remove(movie)
    assert decoded == original, "A stock node changed"
    css = dict(blocks(stock[STYLE]))[b"DATA"]
    assert b".IsHero #InspectButton{" in css and css.endswith(b"}")
    styled = append_styles(stock[STYLE], RULES)
    for tag, payload in blocks(styled):
        expected = dict(blocks(stock[STYLE]))[tag]
        assert payload == (expected + RULES if tag == b"DATA" else expected)
    return {Path(LAYOUT).name: patched, Path(STYLE).name: styled}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("vpk", type=Path)
    args = parser.parse_args()
    output = Path(__file__).resolve().parents[1] / "designer/modules"
    for filename, payload in build(args.vpk).items():
        (output / filename).write_bytes(payload)
        print(f"{filename}: {len(payload)} bytes")


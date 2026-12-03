"""Build Dota Studio's original portrait frames from native Panorama primitives.

Run with the installed game/dota/pak01_dir.vpk. The generator reads Valve's
dota_hud_portrait layout/stylesheet and verifies hud_reborn geometry using
prepare_portrait. Only project modules are written. No images, references to
economy items or code inside the game are needed.
"""
import argparse
from copy import deepcopy
import json
from pathlib import Path
import zlib

from panorama import attribute, attrs, blocks, items, name, pid, readkv, replace_laco, value, writekv
from prepare_portrait import LAYOUT, STYLE, RULES, append_styles, build as build_portrait, panels

W, H = 159, 145
FRAME = "DotaStudioFrame"
OUTPUT = Path(__file__).resolve().parents[1] / "designer/modules"


def shapes():
    themes = {}
    pieces = []

    def rect(x, y, w, h, color, rotation=0, rounded=0):
        pieces.append(dict(x=x, y=y, w=w, h=h, color=color, angle=rotation, radius=rounded))

    def rim(thickness, color):
        rect(0, 0, W, thickness, color)
        rect(0, H-thickness, W, thickness, color)
        rect(0, thickness, thickness, H-2*thickness, color)
        rect(W-thickness, thickness, thickness, H-2*thickness, color)

    def corner(x, y, w, h, color):
        for right in (False, True):
            for bottom in (False, True):
                rect(W-x-w if right else x, H-y-h if bottom else y, w, h, color)

    rim(3, "#272727")
    corner(1, 1, 30, 2, "#e5e5e5")
    corner(1, 2, 2, 18, "#989898")
    themes["mono"], pieces = pieces, []

    # A machined brass frame: stepped corner plates, horizontal mill marks and rivets.
    rim(5, "#292019")
    rim(2, "#87643f")
    corner(2, 2, 35, 2, "#edc383")
    corner(2, 3, 2, 26, "#b88652")
    corner(4, 4, 17, 4, "#634629")
    corner(4, 7, 6, 7, "#785633")
    corner(7, 5, 7, 1, "#ecbc73")
    for x in (6, W-10):
        for y in (6, H-10):
            rect(x, y, 4, 4, "#261e18", rounded=2)
            rect(x+0.5, y+0.5, 2, 2, "#ffd597", rounded=1)
    for i in range(3):
        rect(W/2-10+i*7, 1, 4, 3, "#cf9c60")
        rect(W/2-10+i*7, H-4, 4, 3, "#cf9c60")
    themes["forge"], pieces = pieces, []

    # Broken pale rails and offset diagonal cuts leave all four sides open.
    rim(1, "#2a4b59")
    corner(0, 0, 36, 3, "#bcecf6")
    corner(0, 0, 3, 25, "#73adc4")
    corner(4, 4, 17, 1, "#55869b")
    for x, y, angle in ((4, 5, -45), (W-17, 5, 45), (4, H-8, 45), (W-17, H-8, -45)):
        rect(x, y, 13, 3, "#b0ecff", angle)
    for x in (0, W-3):
        rect(x, 48, 3, 49, "#253e51")
        rect(x, 61, 3, 23, "#7adef1")
    for off in (0, 6, 12):
        rect(W/2-8+off, 0, 2, 6, "#98d7e9", 27)
        rect(W/2-8+off, H-6, 2, 6, "#638f9e", 27)
    themes["glacier"], pieces = pieces, []

    # Green enamel top and bottom, a gold inset and broad diamond corner clasps.
    rim(3, "#142923")
    rect(0, 0, W, 5, "#2b5b50")
    rect(0, H-5, W, 5, "#234d44")
    rect(13, 3, W-26, 1, "#a5af81")
    rect(13, H-4, W-26, 1, "#8b9c70")
    for right in (False, True):
        for bottom in (False, True):
            cx, cy = (W-8 if right else 8), (H-8 if bottom else 8)
            rect(cx-6, cy-6, 12, 12, "#152b26", 45)
            rect(cx-4.5, cy-4.5, 9, 9, "#b3a269", 45)
            rect(cx-3, cy-3, 6, 6, "#508575", 45)
            rect(cx-1.5, cy-1.5, 3, 3, "#b8ddba", 45)
    for y in (2, H-6):
        rect(W/2-2, y, 4, 4, "#d0bd7b", 45)
    themes["jade"] = pieces
    return themes


def frame_node(count):
    def panel(panel_id):
        return {"eType": value("PANEL"), "name": value("Panel"), "vecChildren": [
            attribute("id", panel_id), attribute("hittest", "false"), attribute("hittestchildren", "false")]}
    root = panel(FRAME)
    root["vecChildren"].extend(panel(f"{FRAME}{i}") for i in range(count))
    return root


def insert_frame(original, count):
    chunks = dict(blocks(original))
    tree = readkv(chunks[b"LaCo"])
    patched = deepcopy(tree)
    portrait, = panels(patched["m_AST"]["m_pRoot"])
    lower, = (p for p in panels(portrait) if name(p.get("child", {}).get("child", {})) == "LowerOverlay")
    pos = portrait["vecChildren"].index(lower) + 1
    portrait["vecChildren"].insert(pos, frame_node(count))
    encoded = writekv(patched, b"\x043VK" + chunks[b"LaCo"][4:20])
    result = replace_laco(original, encoded)
    checked = readkv(dict(blocks(result))[b"LaCo"])
    p, = panels(checked["m_AST"]["m_pRoot"])
    new = p["vecChildren"].pop(pos)
    assert pid(new) == FRAME and len(panels(new)) == count
    assert all(name(attrs(n)["hittest"]) == name(attrs(n)["hittestchildren"]) == "false" for n in [new, *panels(new)])
    assert checked == tree, "A stock node or the existing portrait layer changed"
    return result


def styles(pieces):
    rules = [f"#{FRAME}{{visibility:collapse;width:{W}px;height:{H}px;horizontal-align:left;vertical-align:top;x:16px;y:16px;overflow:clip;}}",
             f"#portraitHUD.IsHero #{FRAME},.IsHero #portraitHUD #{FRAME}{{visibility:visible;}}"]
    for i, s in enumerate(pieces):
        rule = (f"#{FRAME}{i}{{horizontal-align:left;vertical-align:top;x:{s['x']}px;y:{s['y']}px;"
                f"width:{s['w']}px;height:{s['h']}px;background-color:{s['color']};")
        if s["angle"]:
            rule += f"transform:rotateZ({s['angle']}deg);"
        if s["radius"]:
            rule += f"border-radius:{s['radius']}px;"
        rules.append(rule + "}")
    return "".join(rules).encode("ascii")


def write(vpk):
    original = items(vpk, lambda p: p in (LAYOUT, STYLE))
    stock_layout = original[LAYOUT]
    # The modern KV3-v5 variant in Valve's stock file requires the local v5 reader.
    # Repack only LaCo in a form supported both by readkv and by the client.
    from panorama import background_tree
    laco = dict(blocks(stock_layout))[b"LaCo"]
    stock_layout = replace_laco(stock_layout, writekv(background_tree(laco), b"\x043VK" + laco[4:20]))
    portfolio = shapes()
    original_movie = build_portrait(vpk)
    manifest = {}
    for key, pieces in portfolio.items():
        manifest[key] = {}
        for has_movie in (False, True):
            prefix = f"hud-{key}" + ("-movie" if has_movie else "")
            base = original_movie[Path(LAYOUT).name] if has_movie else stock_layout
            xml = insert_frame(base, len(pieces))
            css_rules = (RULES if has_movie else b"") + styles(pieces)
            css = append_styles(original[STYLE], css_rules)
            assert dict(blocks(css))[b"DATA"] == dict(blocks(original[STYLE]))[b"DATA"] + css_rules
            for suffix, data in (("vxml_c", xml), ("vcss_c", css)):
                path = prefix + "." + suffix
                (OUTPUT / path).write_bytes(data)
            manifest[key]["movie" if has_movie else "frame"] = [zlib.crc32(xml), zlib.crc32(css)]
    for filename, content in (("hud-shapes.json", portfolio), ("hud-manifest.json", manifest)):
        (OUTPUT / filename).write_text(json.dumps(content, separators=(",", ":"))+"\n", encoding="utf-8")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("vpk", type=Path)
    write(p.parse_args().vpk)

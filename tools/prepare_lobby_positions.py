"""Prepare the optional stock dashboard stylesheet for repositioning the two home panels."""
import argparse
from pathlib import Path

from panorama import attrs, background_tree, blocks, items, name, pid, walk
from prepare_portrait import append_styles

STYLE = "panorama/styles/dashboard.vcss_c"
LAYOUT = "panorama/layout/dashboard.vxml_c"


def build(vpk):
    resources = items(vpk, lambda path: path in (STYLE, LAYOUT))
    root = background_tree(dict(blocks(resources[LAYOUT]))[b"LaCo"])["m_AST"]["m_pRoot"]
    panels = {pid(node): node for node in walk(root) if pid(node)}
    assert any(pid(n) == "FriendMenu" for n in panels["FriendMenuContainer"]["vecChildren"])
    assert any(pid(n) == "FriendlistBottom" for n in panels["SocialControls"]["vecChildren"])
    assert name(attrs(panels["SocialControls"])["hittest"]) == "false"
    rules = dict(blocks(resources[STYLE]))[b"DATA"]
    assert b".OnHomePage #FriendsButtonContainer{opacity: 0.0;}" in rules
    assert b"#FriendlistBottom{flow-children: right;height: 100%;width: 366px;" in rules
    assert b"height: 910px;margin-bottom: 90px;margin-left: 32px;" in rules
    assert b"margin-left: 32px;margin-bottom: 21px;height: 70px;" in rules
    slot = b"/*DS_HOME_PANEL_POSITIONS*/"
    assert slot not in rules
    return append_styles(resources[STYLE], slot.ljust(384, b" "))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("vpk", type=Path)
    source = cli.parse_args().vpk
    output = Path(__file__).resolve().parents[1] / "designer/modules/lobby-positions.vcss_c"
    output.write_bytes(build(source))

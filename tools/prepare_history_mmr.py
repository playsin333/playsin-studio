"""Build the ordinary profile history layout from the installed Valve resource."""
import sys
from pathlib import Path
from panorama import attribute, attrs, background_tree, blocks, items, name, replace_laco, value, writekv

def panel(kind, **properties):
    return {"eType": value("PANEL"), "name": value(kind),
            "vecChildren": [attribute(k, v) for k, v in properties.items()]}

def build(vpk):
    layout = "panorama/layout/dashboard_page_profile_hero_stats.vxml_c"
    stock = items(vpk, lambda path: path == layout)[layout]
    chunk = dict(blocks(stock))[b"LaCo"]
    tree = background_tree(chunk)
    root = tree["m_AST"]["m_pRoot"]["vecChildren"]
    scripts = next(n for n in root if n["eType"] == value("SCRIPTS"))
    scripts.setdefault("vecChildren", []).append({"eType": value("INCLUDE"), "child": {
        "eType": value("REFERENCE_COMPILED"), "name": value("panorama/scripts/playsin_history_mmr.vjs")}})
    snippets = next(n for n in root if n["eType"] == value("SNIPPETS"))
    row = next(n["child"] for n in snippets["vecChildren"] if name(n) == "RecentGame")
    children = row["vecChildren"]
    result = next(n for n in children if name(attrs(n).get("text", {})) == "{s:result}")
    slot = panel("Panel", style="width:250px; flow-children:right;", hittest="false")
    children[children.index(result)] = slot
    result["vecChildren"].append(attribute("style", "width:fit-children;"))
    slot["vecChildren"].extend([result, panel("Label", id="PlaysinMMR", **{"class":"SelfOnly"},
        hittest="false", style="vertical-align:center;color:#b4bec7;")])
    out = Path(__file__).resolve().parents[1]/"designer/modules/history-mmr.vxml_c"
    out.write_bytes(replace_laco(stock, writekv(tree, b"\x043VK"+chunk[4:20])))

if __name__ == "__main__":
    build(Path(sys.argv[1]))


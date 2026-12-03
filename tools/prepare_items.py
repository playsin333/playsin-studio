"""Rebuild the local catalogue and its stock previews from Dota's base pak01.

Usage: python tools/prepare_items.py <game/dota/pak01_dir.vpk> <Source2Viewer-CLI>
Requires Python 3, Pillow and ValveResourceFormat's Source2Viewer-CLI. The CLI
decodes each stock icon, including DXT5/YCoCg and display-rectangle metadata.
Sources: panorama/images/items/**/*.vtex_c, scripts/npc/items.txt, scripts/shops.txt,
scripts/npc/neutral_items.txt, and Russian/English ability localization. The compiled PNG container
form used for replacement is taken from the stock cog_mask Panorama icon.
"""

import argparse
import json
from pathlib import Path
import re
import struct
import subprocess
import tempfile

from PIL import Image
from panorama import blocks, items

ROOT = Path(__file__).resolve().parents[1] / "designer"
PREFIX = "panorama/images/items/"
TEMPLATE = PREFIX + "cog_mask_png.vtex_c"
DEFS = "scripts/npc/items.txt"
RU = "resource/localization/abilities_russian.txt"
EN = "resource/localization/abilities_english.txt"
SHOPS = "scripts/shops.txt"
NEUTRALS = "scripts/npc/neutral_items.txt"

# The regular shop's visible tabs in scripts/shops.txt. Other sections describe
# side shops, pregame shortcuts and separate or retired game modes.
SHOP_SECTIONS = ("consumables", "attributes", "weapons_armor", "misc", "basics", "support",
                 "magics", "defense", "weapons", "artifacts", "secretshop")


def valve_pairs(raw):
    """Parse the quoted KeyValues dialect of the two shop files, retaining repeated 'item' keys."""
    words = re.findall(r'//[^\n]*|"(?:\\.|[^"\\])*"|[{}]|[^\s"{}]+', raw.decode("utf-8-sig"))
    words = iter(x for x in words if not x.startswith("//"))

    def quoted(word):
        if len(word) < 2 or word[0] != '"' or word[-1] != '"':
            raise ValueError(f"Expected quoted KeyValues string, found {word!r}")
        return word[1:-1]

    def read_group():
        pairs = []
        for word in words:
            if word == "}":
                return pairs
            key, child = quoted(word), next(words)
            pairs.append((key, read_group() if child == "{" else quoted(child)))
        raise ValueError("Unclosed KeyValues group")

    key = quoted(next(words))
    assert next(words) == "{"
    result = read_group()
    assert next(words, None) is None
    return key, result


def current_pools(shops, neutrals):
    root, pairs = valve_pairs(shops)
    assert root == "dota_shops"
    sections = dict(pairs)
    shop = {}
    for group in SHOP_SECTIONS:
        for key, item in sections[group]:
            assert key == "item" and item.startswith("item_")
            shop.setdefault(item, group)

    # Valve lists only the base Dagon in the shop, but each upgrade has its own icon.
    if "item_dagon" in shop:
        for level in range(2, 6):
            shop.setdefault(f"item_dagon_{level}", shop["item_dagon"])

    root, pairs = valve_pairs(neutrals)
    assert root == "neutral_items"
    tiers = {}
    for label, entries in dict(pairs)["neutral_tiers"]:
        for _, pool in dict(entries)["item_pools"]:
            values = dict(pool)
            if int(values["options"]) == 0:
                continue
            for item, weight in values["items"]:
                assert item.startswith("item_")
                if int(weight) > 0:
                    assert item not in tiers or tiers[item] == int(label)
                    tiers[item] = int(label)
    assert shop and tiers and shop.keys().isdisjoint(tiers)
    return shop, tiers


def game_definitions(raw):
    # Top-level definitions in Valve's KV1 file use one tab, scalar properties two.
    text = raw.decode("utf-8-sig")
    records = re.findall(r'(?ms)^\t"(item_[^"]+)"\s*\{(.*?)^\t\}', text)
    names = re.findall(r'(?m)^\t"(item_[^"]+)"\s*$', text)
    assert len(records) == len(names) == len(set(names)), "Unexpected item definition structure"
    return {name: dict(re.findall(r'(?m)^\t\t"(\w+)"[ \t]+"([^"\n]*)"', body))
            for name, body in records}


def tokens(raw):
    return {k.lower(): v.replace(r"\n", " ") for k, v in re.findall(
        r'(?m)^\s*"(DOTA_(?:Tooltip|SearchAlias)_Ability_item_[^"]+)"\s+"([^"\n]*)"',
        raw.decode("utf-8-sig"), re.I)}


def localized_title(table, key):
    # Valve commonly stores the neutral/default grammatical form with ':n'.
    return table.get(key) or table.get(key + ":n") or ""


def record(path, size, definitions, russian, english, recipes, shop, tiers):
    name = path.removeprefix(PREFIX).removesuffix(".vtex_c")
    base, ext = name.rsplit("_", 1)
    assert ext in ("png", "psd") and re.fullmatch(r"[a-z0-9_./-]+", base) and ".." not in base
    key = base.replace("/", "__").replace(".", "__")
    item = "item_" + base
    definition = definitions.get(item)
    uses = [item] if definition is not None else []
    titlekey = "dota_tooltip_ability_" + item
    english_title = localized_title(english, titlekey)
    title = english_title or base.rsplit("/", 1)[-1].replace("_", " ").title()
    aliases = [base, localized_title(russian, titlekey)]
    if re.fullmatch(r"dagon(?:_[2-5])?", key):
        level = key.split("_")[-1] if "_" in key else "1"
        title = f"Dagon {level}"
        aliases.extend([f"дагон {level}", f"догон {level}"])
    for table in (russian, english):
        aliases.extend(table.get("dota_searchalias_ability_" + item, "").split(";"))
    scope = ""
    if key in ("recipe_opacity_mask", "recipe_opacity_mask_nopurchase"):
        group = "Рецепты и интерфейс"
        uses = recipes
        scope = "Общая маска изображения рецепта. Затрагивает представления рецептов, которые используют этот слой. Список включает определения с флагом ItemRecipe."
    elif "/" in base or key in ("recipe", "recipe_scroll"):
        group = "Рецепты и интерфейс" if (base.startswith("topbar/") or "recipe" in base) else "Варианты"
        scope = "Отдельный игровой ресурс. Отображение зависит от режима, темы или состояния интерфейса."
    elif definition is None:
        group = "Варианты и прочие"
        scope = "Ресурс есть в клиенте. Прямое соответствие имени в основном реестре предметов отсутствует."
    elif definition.get("IsObsolete") == "1":
        group = "Архивные"
    elif definition.get("ItemIsNeutralActiveDrop") == "1" or definition.get("ItemIsNeutralPassiveDrop") == "1":
        group = "Нейтральные"
    elif definition.get("EventID"):
        group = "События"
    else:
        group = "Предметы"
    aliases = list(dict.fromkeys(a.strip() for a in aliases if a.strip() and a.strip().casefold() != title.casefold()))
    row = dict(key=key, title=title, path=path, icon=f"assets/items/{key}.webp", width=size[0],
               height=size[1], aliases=aliases, group=group, uses=uses, scope=scope, pool="legacy")
    if item in shop:
        assert definition and english_title and definition.get("IsObsolete") != "1" and definition.get("ItemPurchasable") != "0", item
        row.update(pool="shop", shopCategory=shop[item], cost=int(definition["ItemCost"]))
    elif item in tiers:
        assert definition and english_title, item
        row.update(pool="neutral", tier=tiers[item])
    return row


def prepare(vpk, viewer=None):
    files = items(vpk, lambda n: n in (DEFS, RU, EN, SHOPS, NEUTRALS) or n.startswith(PREFIX) and n.endswith(".vtex_c"))
    definitions = game_definitions(files.pop(DEFS))
    russian, english = tokens(files.pop(RU)), tokens(files.pop(EN))
    shop, tiers = current_pools(files.pop(SHOPS), files.pop(NEUTRALS))
    recipes = sorted(k for k, d in definitions.items() if d.get("ItemRecipe") == "1")
    template = files[TEMPLATE]
    header_size, = struct.unpack_from("<I", template)
    data = dict(blocks(template))[b"DATA"]
    assert (len(data), data[26], data[27], struct.unpack_from("<III", data, 40)) == (1076, 16, 1, (1, 8, 1024))
    assert template[header_size:header_size + 8] == b"\x89PNG\r\n\x1a\n"
    assert template[header_size - len(data):header_size] == data
    art = ROOT / "assets/items"
    art.mkdir(parents=True, exist_ok=True)
    catalogue = []
    for path, raw in sorted(files.items()):
        data = dict(blocks(raw))[b"DATA"]
        width, height = struct.unpack_from("<HH", data, 20)
        extra_offset, extra_count = struct.unpack_from("<II", data, 32)
        for index in range(extra_count):
            entry = 32 + extra_offset + 12 * index
            kind, offset, size = struct.unpack_from("<III", data, entry)
            if kind == 3:
                assert size >= 6
                dw, dh = struct.unpack_from("<HH", data, entry + 4 + offset + 2)
                if dw and dh:
                    assert dw <= width and dh <= height
                    width, height = dw, dh
        catalogue.append(record(path, (width, height), definitions, russian, english, recipes, shop, tiers))
    assert len(catalogue) == len({row["key"] for row in catalogue}) == len(files)
    assert {f'item_{r["key"]}' for r in catalogue if r["pool"] != "legacy"} == shop.keys() | tiers.keys()
    direct = {"item_" + row["key"] for row in catalogue}
    unmapped = sorted(set(definitions) - direct - set(recipes))
    catalogue.sort(key=lambda row: (row["key"] != "blink", row["title"].casefold(), row["key"]))
    if not viewer:
        for row in catalogue:
            with Image.open(ROOT / row["icon"]) as icon:
                assert icon.size == (row["width"], row["height"]), row["path"]
    (art / "catalog.json").write_text(json.dumps(catalogue, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Shop {len(shop)}, neutral {len(tiers)}, compatibility-only {len(catalogue) - len(shop) - len(tiers)}")
    if not viewer:
        return
    (ROOT / "modules/items-png.header").write_bytes(template[:header_size])
    with tempfile.TemporaryDirectory(prefix="dota-items-") as folder:
        source, decoded = Path(folder) / "input", Path(folder) / "output"
        source.mkdir()
        for path, resource in files.items():
            relative = Path(path.removeprefix(PREFIX))
            target = source / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(resource)
        subprocess.run([str(viewer), "-i", str(source), "--recursive", "-e", "vtex_c",
                        "-o", str(decoded), "--threads", "4", "-q"], check=True)
        for row in catalogue:
            png = decoded / Path(row["path"].removeprefix(PREFIX)).with_suffix(".png")
            with Image.open(png) as icon:
                assert icon.size == (row["width"], row["height"]), (row["path"], icon.size)
                icon.convert("RGBA").save(ROOT / row["icon"], lossless=True, method=4)
    print(f"{len(catalogue)} icons, {len(definitions)} registry entries, {len(recipes)} recipes")
    print(f"Registry entries without a same-name texture or recipe classification: {unmapped}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("vpk", type=Path)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("viewer", nargs="?", type=Path)
    mode.add_argument("--catalog-only", action="store_true", help="Keep and validate the existing stock WebP files")
    args = parser.parse_args()
    prepare(args.vpk, args.viewer.resolve() if args.viewer else None)

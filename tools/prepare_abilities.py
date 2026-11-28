"""Build hero and ability previews from Valve's base game pak01 (read only).

Usage: python tools/prepare_abilities.py <pak01_dir.vpk> <Source2Viewer-CLI.exe>
Uses the enabled hero definitions referenced by npc_heroes.txt, their top-level
AbilityN slots and explicit AbilityTextureName overrides. Only physical Panorama
textures are emitted. Generic UI placeholders, talents and unbound cosmetics
are excluded. ValveResourceFormat decodes stock pixels before WebP compression.
"""
import argparse
import json
import re
import subprocess
import tempfile
from pathlib import Path

from PIL import Image
from panorama import items

ASSETS = Path(__file__).resolve().parents[1] / "designer/assets/abilities"
HERO = "scripts/npc/heroes/npc_dota_hero_"
ART = "panorama/images/spellicons/"
PORTRAIT = "panorama/images/heroes/npc_dota_hero_"
MANIFEST = "scripts/npc/npc_heroes.txt"
LANG = "resource/localization/abilities_{}.txt"


def props(text, depth):
    return dict(re.findall(r'(?m)^' + '\t' * depth + r'"(\w+)"[ \t]+"([^"\n]*)"', text))


def lang(raw):
    return {k.lower(): re.sub(r"^#\|[^|]+\|#", "", v).replace(r"\n", " ").strip() for k, v in re.findall(
        r'(?im)^[ \t]*"(npc_dota_hero_[\w:]+|DOTA_Tooltip_Ability_[\w:]+)"[ \t]+"([^"\n]*)"',
        raw.decode("utf-8-sig"))}


def title(table, key):
    return table.get(key) or table.get(key + ":n") or ""


def save_json(name, contents):
    (ASSETS / name).write_text(json.dumps(contents, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def prepare(vpk, viewer):
    names = set()
    def definitions(name):
        names.add(name)
        return name in (MANIFEST, LANG.format("english"), LANG.format("russian")) or name.startswith(HERO) and name.endswith(".txt")
    source = items(vpk, definitions)
    languages = [lang(source[LANG.format(label)]) for label in ("english", "russian")]
    manifest = source[MANIFEST].decode("utf-8-sig")
    heroes, abilities, art, missing = [], {}, {}, []
    for key in re.findall(r'(?im)^\s*#base\s+"heroes/npc_dota_hero_(\w+)\.txt"', manifest):
        text = source[HERO + key + ".txt"].decode("utf-8-sig").replace("\r", "")
        record = props(text, 2)
        if record.get("Enabled") != "1":
            continue
        full_key = "npc_dota_hero_" + key
        hero_name = title(languages[0], full_key)
        assert hero_name and record["HeroID"].isdigit(), key
        portrait = PORTRAIT + key + "_png.vtex_c"
        assert portrait in names, portrait
        hero = dict(key=key, id=int(record["HeroID"]), title=hero_name, icon="assets/abilities/hero-" + key + ".webp",
                    aliases=[s for s in [title(languages[1], full_key), *record.get("NameAliases", "").split(";")] if s and s != hero_name],
                    abilities=[], hudSlots=[None] * 6, slots={})
        heroes.append(hero)
        art[portrait] = (hero, True)
        definitions_text = text.partition('"AbilityDefinitions"')[2]
        configs = {a: props(body, 4) for a, body in re.findall(r'(?ms)^\t\t\t"(\w+)"\s*\{(.*?)^\t\t\t\}', definitions_text)}
        slots = sorted((int(k[7:]), v) for k, v in record.items() if re.fullmatch(r"Ability\d+", k))
        for slot, ability in slots:
            if not ability or ability.startswith("special_bonus") or ability == "generic_hidden" or re.search(r"_empty\d*$", ability):
                continue
            config = configs.get(ability, {})
            texture = config.get("AbilityTextureName", ability)
            path = ART + texture + "_png.vtex_c"
            if path not in names:
                missing.append((key, ability, texture))
                continue
            assert re.fullmatch(r"[a-z0-9_]+", texture), texture
            label = title(languages[0], "dota_tooltip_ability_" + ability)
            if not label:
                # A few internal commands have no display token. Keep the proven
                # resource and distinguish it with its own suffix and linked spell.
                linked = configs.get(ability, {}).get("LinkedAbility", "")
                parent = title(languages[0], "dota_tooltip_ability_" + linked)
                suffix = ability.removeprefix(key + "_").replace("_", " ").title()
                label = f"{parent} · {suffix}" if parent else suffix
            ru = title(languages[1], "dota_tooltip_ability_" + ability)
            if texture not in abilities:
                row = dict(key=texture, title=label, heroKey=key, hero=hero_name, path=path,
                           icon="assets/abilities/" + texture + ".webp", aliases=[], uses=[])
                abilities[texture] = row
                art[path] = (row, False)
            row = abilities[texture]
            if ability not in row["uses"]:
                row["uses"].append(ability)
            for name in (label, ru, ability):
                if name and name not in (row["title"], row["key"]) and name not in row["aliases"]:
                    row["aliases"].append(name)
            hero["slots"].setdefault(texture, []).append(slot)
            behavior = config.get("AbilityBehavior", "")
            if slot <= 6 and behavior and "BEHAVIOR_HIDDEN" not in behavior and "INNATE_UI" not in behavior and not any(
                config.get(grant) == "1" for grant in ("IsGrantedByShard", "IsGrantedByScepter")):
                hero["hudSlots"][slot - 1] = texture
            if texture not in hero["abilities"]:
                hero["abilities"].append(texture)
        assert hero["abilities"], key
    assert len(heroes) == len({h["key"] for h in heroes}) and len(heroes) > 100
    assert "invoker_sun_strike" in next(h["abilities"] for h in heroes if h["key"] == "invoker")
    for empty in ("invoker_empty1", "invoker_empty2"):
        path = ART + empty + "_png.vtex_c"
        assert path in names and empty not in abilities
        art[path] = ({"icon": "assets/abilities/" + empty + ".webp"}, False)
    ASSETS.mkdir(parents=True, exist_ok=True)
    files = items(vpk, art.__contains__)
    with tempfile.TemporaryDirectory(prefix="dota-abilities-") as tmp:
        source_dir, decoded = Path(tmp) / "input", Path(tmp) / "decoded"
        source_dir.mkdir()
        for path, raw in files.items():
            (source_dir / Path(path).name).write_bytes(raw)
        subprocess.run([str(viewer), "-i", str(source_dir), "--recursive", "-e", "vtex_c", "-o",
                        str(decoded), "--threads", "4", "-q"], check=True, stdout=subprocess.DEVNULL)
        for path, (row, portrait) in art.items():
            with Image.open(decoded / Path(path).with_suffix(".png").name) as stock:
                if not portrait:
                    row["width"], row["height"] = stock.size
                img = stock.convert("RGBA")
                img.thumbnail((192, 108) if portrait else (96, 96), Image.Resampling.LANCZOS)
                img.save(ASSETS / Path(row["icon"]).name, "WEBP", quality=83, method=4)
    save_json("heroes.json", sorted(heroes, key=lambda h: h["title"].casefold()))
    save_json("catalog.json", list(abilities.values()))
    print(f"{len(heroes)} heroes, {len(abilities)} distinct base textures; {len(missing)} slots without individual named texture:")
    for entry in missing:
        print(*entry)


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("vpk", type=Path)
    args.add_argument("viewer", type=Path)
    options = args.parse_args()
    prepare(options.vpk, options.viewer)

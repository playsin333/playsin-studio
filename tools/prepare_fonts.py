"""Build Radiance regular-face ZIPs from the catalog's licensed TTF assets."""
import io
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

CATALOG = Path(__file__).resolve().parents[1] / "designer/fonts"
ALPHABET = set(map(ord, "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмнопрстуфхцчшщъыьэюя0123456789"))
GAME_FILE = "game/dota/panorama/fonts/radiance-regular.otf"


def build(folder):
    license_text = (folder / "LICENSE.txt").read_bytes()
    if b"OPEN FONT LICENSE" not in license_text.upper():
        raise ValueError(f"{folder.name}: missing OFL")
    font = TTFont(folder / "regular.ttf", recalcTimestamp=False)
    if ALPHABET.difference(font.getBestCmap()):
        raise ValueError(f"{folder.name}: incomplete Russian alphabet")
    if "fvar" in font:
        coords = {axis.axisTag: axis.defaultValue for axis in font["fvar"].axes}
        if "wght" in coords:
            coords["wght"] = 400
        font = instantiateVariableFont(font, coords)
    # Dota requests this internal family. Preserve the upstream attribution and license.
    names = {1: "Radiance", 2: "Regular", 3: "DotaStudio-" + folder.name,
             4: "Radiance Regular", 6: "Radiance-Regular", 16: "Radiance", 17: "Regular"}
    for record in font["name"].names:
        if record.nameID in names:
            record.string = names[record.nameID].encode(record.getEncoding())
    for key, value in names.items():
        font["name"].setName(value, key, 3, 1, 1033)
    font["OS/2"].usWeightClass = 400
    payload = io.BytesIO()
    font.recalcTimestamp = False
    font.save(payload)
    instructions = ("Закройте Dota 2. Скопируйте исходный " + GAME_FILE +
                    " из папки игры в отдельную папку, если файл существует. "
                    "Скопируйте файл шрифта из архива в такой же путь внутри dota 2 beta. "
                    "Для отката закройте игру и верните сохранённую копию. "
                    "Если файла изначально не было, удалите установленный шрифт.\n")
    with ZipFile(folder / "dota-font.zip", "w") as archive:
        for name, data in [(GAME_FILE, payload.getvalue()), ("LICENSE.txt", license_text),
                           ("Установка.txt", instructions.encode("utf-8-sig"))]:
            archive.writestr(ZipInfo(name), data, compress_type=ZIP_DEFLATED)


if __name__ == "__main__":
    for entry in sorted(CATALOG.iterdir()):
        if entry.is_dir():
            build(entry)

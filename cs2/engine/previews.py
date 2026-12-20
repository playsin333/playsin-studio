"""Verify & repair the editor's fixed previews. No steam client access, game paths, or user-supplied filenames."""
from pathlib import Path
import hashlib
import json
import os
import re
import sys
import uuid
import zipfile

from scene import check, sha, write_json

MAPS = 'mirage ancient dust2 inferno nuke anubis cache'.split()
NAMES = [prefix+'-'+key+'.png' for key in MAPS for prefix in ('map', 'radar')]
NAMES += ['ak.png', 'classic.png']
NAMES += ['lobby-'+part+'.png' for part in ('nav', 'cards', 'rail', 'settings', 'agent')]
NAMES += [f'avatar-{idx}.png' for idx in range(1,13)]
NAMES += ['hud-'+name+'.svg' for name in 'ak47 glock knife smoke flash bomb vest clip ct t'.split()]
STORE = 'previews.zip'
INDEX = 'previews.json'
LIMIT = 16 * 1024 * 1024


def regular(file, limit=LIMIT):
    return file.is_file() and not file.is_symlink() and not file.is_junction() and 0 < file.stat().st_size <= limit


def pack(root):
    """Build-time only. The GUI cannot rebuild its reference hashes."""
    folder = root / 'visual'
    out = root / STORE
    stage = out.with_suffix('.'+uuid.uuid4().hex+'.tmp')
    hashes = {}
    try:
        with zipfile.ZipFile(stage, 'x', compression=zipfile.ZIP_STORED) as archive:
            for name in NAMES:
                source = folder / name
                check(regular(source), 'Не найден файл '+name)
                raw = source.read_bytes()
                if name.endswith('.svg'):
                    check(len(raw) < 65537 and b'<svg' in raw and raw.rstrip().endswith(b'</svg>') and
                          not re.search(rb'<script\b|<foreignObject|<!ENTITY|\bhref\s*=|\bon\w+\s*=', raw, re.I),
                          'Повреждён значок '+name)
                else:
                    check(raw.startswith(b'\x89PNG\r\n\x1a\n') and raw[-12:-4] == b'\0\0\0\0IEND', 'Повреждён файл '+name)
                archive.writestr(zipfile.ZipInfo(name), raw)
                hashes[name] = hashlib.sha256(raw).hexdigest()
        os.replace(stage, out)
        write_json(root / INDEX, dict(files=hashes, archive=sha(out)))
    finally:
        stage.unlink(missing_ok=True)


def reference(root):
    index = root / INDEX
    if not regular(index, 8192):
        return None
    try:
        data = json.loads(index.read_text(encoding='utf8'))
        files = data['files']
        if not isinstance(files, dict) or set(files) != set(NAMES):
            return None
        if all(isinstance(v, str) and re.fullmatch('[a-f0-9]{64}', v) for v in [data['archive'], *files.values()]):
            return data
    except (ValueError, KeyError, TypeError, RecursionError):
        pass
    return None


def inspect(root):
    ref = reference(root)
    bundle = root / STORE
    folder = root / 'visual'
    ok = bool(ref and regular(bundle, LIMIT * len(NAMES)) and sha(bundle) == ref['archive'])
    failed = []
    for name in NAMES:
        file = folder / name
        if not ref or not regular(file) or sha(file) != ref['files'][name]:
            failed.append(name)
    return dict(files=len(NAMES)-len(failed), fileCount=len(NAMES), missing=failed, canRepair=ok)


def repair(root, data):
    before = inspect(root)
    check(before['canRepair'], 'Восстанови папку CS2 из исходной сборки Studio. Копия изображений недоступна.')
    folder = root / 'visual'
    check(not folder.is_symlink() and not folder.is_junction(), 'Папка изображений была заменена ссылкой.')
    folder.mkdir(exist_ok=True)
    ref = reference(root)
    backup = data / 'recovery' / ('images-'+uuid.uuid4().hex)
    with zipfile.ZipFile(root / STORE) as archive:
        check(sorted(archive.namelist()) == sorted(NAMES), 'Изменился состав копии.')
        for name in before['missing']:
            entry = archive.getinfo(name)
            check(entry.compress_type == zipfile.ZIP_STORED and 0 < entry.file_size <= LIMIT, 'Неверный размер копии.')
            raw = archive.read(entry)
            check(hashlib.sha256(raw).hexdigest() == ref['files'][name], 'Ошибка проверки копии.')
            target = folder / name
            check(not target.is_junction() and not target.is_symlink(), 'Ожидался файл изображения.')
            previous = None
            if target.exists():
                check(target.is_file() and target.stat().st_size <= LIMIT, 'Обнаружен неожиданный объект в папке изображений.')
                previous = target.read_bytes()
                backup.mkdir(parents=True, exist_ok=True)
                with (backup / name).open('xb') as f:
                    f.write(previous)
                check((backup / name).read_bytes() == previous, 'Не удалось сохранить старое изображение.')
            temp = target.with_suffix('.'+uuid.uuid4().hex+'.tmp')
            try:
                with temp.open('xb') as f:
                    f.write(raw)
                check(sha(temp) == ref['files'][name], 'Ошибка записи изображения.')
                if previous is None:
                    # On Windows rename fails if the destination appeared in the meantime.
                    os.rename(temp, target)
                else:
                    check(not target.is_symlink() and target.read_bytes() == previous, 'Изображение изменилось. Повтори проверку.')
                    os.replace(temp, target)
            finally:
                temp.unlink(missing_ok=True)
    check(not inspect(root)['missing'], 'После замены остались повреждённые изображения.')
    return dict(restored=len(before['missing']))


if __name__ == '__main__':
    pack(Path(__file__).resolve().parent)

"""Small JSON-lines bridge to the Windows editor. No free-form command execution."""
from pathlib import Path
import json, os, sys, subprocess as sp, shutil
sys.path.insert(0, str(Path(__file__).resolve().parent))
import scene
import session
import previews

HERE = scene.ROOT
FFMPEG = HERE / 'ffmpeg.exe'


def progress(n, message, frame):
    scene.emit(type='progress', percent=n, title=message, frame=frame)

def audit(menu):
    """Validate the actual files, including optional copies. No game files are written."""
    versions = []
    for name, expected in scene.TEMPLATES.items():
        try:
            versions.append(scene.sha(HERE / 'templates' / name) == expected)
        except OSError:
            versions.append(False)
    assets = previews.inspect(HERE)
    backup = 'missing'
    if menu.backup.exists():
        backup = 'ok' if scene.sha(menu.backup) == session.STOCK else 'bad'
    tools = [(HERE/name).is_file() for name in ('ffmpeg.exe','ffprobe.exe','py/python.exe')]
    return dict(scenes=sum(versions), total=len(versions), backup=backup,
                tools=all(tools), clean=all(versions) and not assets['missing'] and assets['canRepair'] and backup!='bad' and all(tools), **assets)


def inventory(media):
    # Seed only the two supplied backgrounds, keeping personal imports on disk.
    for entry in (HERE / 'samples').glob('*.json'):
        if not (media / entry.name).exists():
            clip = entry.with_suffix('.mp4')
            if clip.is_file():
                shutil.copy2(clip, media / clip.name)
                shutil.copy2(entry, media / entry.name)
    records = [scene.describe(media, 'paris')]
    for x in sorted(media.glob('*.json'), key=lambda p:p.stat().st_mtime, reverse=True):
        try:
            records.append(scene.describe(media, x.stem))
        except (ValueError, KeyError, TypeError, OSError):
            continue
    return records


def manage(data, command, request):
    data.mkdir(exist_ok=True, parents=True)
    media = data / 'media'
    media.mkdir(exist_ok=True)
    menu = session.Menu(data)
    if command == 'repairAssets':
        return previews.repair(HERE, data)
    if command == 'audit':
        return audit(menu)
    if command == 'chooseMedia':
        info = scene.inspect_source(Path(request['path']), FFMPEG)
        return dict(info, limitMs=scene.clip_limit(info))
    if command == 'previewMedia':
        return scene.preview_clip(Path(request['path']), request['startMs'], FFMPEG)
    if command == 'import':
        return scene.import_file(media, Path(request['path']), FFMPEG, request.get('startMs', 0))
    if command == 'stockPreview':
        name = request.get('map')
        scene.check(name in session.STOCK_MAPS, 'Неизвестная сцена.')
        archive = menu.cs/'pak01_dir.vpk'
        key = 'panorama/images/map_icons/screenshots/720p/' + name + '_png.vtex_c'
        picture = media/('stock-' + name + '.png')
        if not picture.is_file() or picture.stat().st_mtime < archive.stat().st_mtime:
            import struct, tempfile
            source = scene.items(archive, lambda x: x == key).get(key, b'')
            scene.check(len(source) > 24, 'Нет снимка этой карты.')
            png = source[struct.unpack_from('<I', source)[0]:]
            scene.check(png.startswith(b'\x89PNG\r\n\x1a\n') and len(png) < 8 * 1024**2, 'Формат снимка изменился.')
            with tempfile.TemporaryDirectory(dir=media) as tmp:
                temp = Path(tmp)/'stock.png'
                temp.write_bytes(png)
                os.replace(temp, picture)
        return dict(file=picture.name, revision=str(picture.stat().st_mtime_ns))
    if command == 'list':
        return dict(media=inventory(media))
    if command in ('status', 'stockScene'):
        folder = os.environ.get('PLAYSIN_CS2_PROFILE')
        cfg = Path(folder) / 'cs2_machine_convars.vcfg' if folder else None
        if command == 'stockScene':
            with session.lock():
                return session.scenery(menu, cfg, request)
        status = menu.snapshot()
        status['tools'] = session.has_tools(menu)
        try:
            status['scenery'] = session.scenery(menu, cfg)
        except OSError:
            status['scenery'] = dict(maps=[], selected='', token='')
        return status
    if command == 'restore':
        with session.lock():
            menu.restore()
            return manage(data, 'status', {})
    key = request.get('id', 'paris')
    opt = scene.options(request)
    tag = scene.scene_key(key, opt)
    if command == 'ready':
        existing = scene.prepared(HERE / 'ready', tag) or scene.prepared(data / 'scenes', tag)
        return dict(tag=tag, ready=bool(existing), size=existing.stat().st_size if existing else 0)
    if command == 'exportMovie':
        return scene.export_movie(media, key, opt, FFMPEG, Path(request['output']), request['height'])
    if command == 'workshop':
        with session.lock():
            session.workshop_ready(menu)
            dest = scene.build(data, key, opt, FFMPEG, progress)
            receipt = json.loads(dest.with_suffix('.json').read_text(encoding='utf8'))
            scene.check(receipt.get('tag') == tag, 'Сцена изменилась. Собери её заново.')
            progress(98, 'Подготовка аддона', scene.FRAME_COUNT)
            return session.workshop_scene(menu, dest, receipt.get('sha'))
    if command == 'install':
        raise ValueError('CS2 отклоняет замену Ancient. Используй штатную сцену игры.')
    raise ValueError('Неизвестная команда.')


def main():
    command = sys.argv[1]
    if command in ('prewarm','prewarm-linear'):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            settings = scene.DEFAULTS if command=='prewarm' else dict(scene.DEFAULTS,linear=True,strength=0)
            dest = scene.build(Path(tmp), scene.SOURCE, settings, FFMPEG, progress, prewarm=True)
            scene.emit(type='result', value=dict(size=dest.stat().st_size))
        return
    data = Path(sys.argv[2])
    request = json.loads(sys.stdin.buffer.read(16384).decode('utf-8-sig'))
    value = manage(data, command, request)
    scene.emit(type='result', value=value)


if __name__ == '__main__':
    try:
        main()
    except Exception as ex:
        if isinstance(ex, sp.TimeoutExpired):
            message = 'Время ожидания истекло. Попробуй более короткий ролик или обнови проверку.'
        elif isinstance(ex, FileNotFoundError):
            message = 'Не найден файл. Проверь папку CS2 рядом с приложением и выбранный фон.'
        else:
            message = str(ex) or 'Ошибка проверки данных.'
        scene.emit(type='error', message=message)
        sys.exit(1)

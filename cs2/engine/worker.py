"""Small JSON-lines bridge to the Windows editor. No free-form command execution."""
from pathlib import Path
import json, sys, subprocess as sp, shutil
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
    if command == 'import':
        return scene.import_file(media, Path(request['path']), FFMPEG)
    if command == 'list':
        return dict(media=inventory(media))
    if command == 'status':
        return menu.snapshot()
    if command == 'restore':
        with session.lock():
            menu.restore()
            return menu.snapshot()
    key = request.get('id', 'paris')
    opt = scene.options(request)
    tag = scene.scene_key(key, opt)
    if command == 'ready':
        existing = scene.prepared(HERE / 'ready', tag) or scene.prepared(data / 'scenes', tag)
        return dict(tag=tag, ready=bool(existing), size=existing.stat().st_size if existing else 0)
    if command in ('build', 'install'):
        if command == 'install':
            status = menu.snapshot()
            scene.check(not status['reason'], status['reason'])
        dest = scene.build(data, key, opt, FFMPEG, progress)
        if command == 'build':
            return dict(tag=tag, size=dest.stat().st_size, ready=True, sha=scene.sha(dest))
        receipt = json.loads(dest.with_suffix('.json').read_text(encoding='utf8'))
        scene.check(receipt.get('tag') == tag, 'Сцена изменилась. Собери её заново.')
        progress(99, 'Установка фона', scene.FRAME_COUNT)
        with session.lock():
            menu.install(dest, receipt['sha'], tag)
            return menu.snapshot()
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

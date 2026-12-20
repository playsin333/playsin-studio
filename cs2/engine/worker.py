"""Small JSON-lines bridge to the Windows editor. No free-form command execution."""
from pathlib import Path
import json, os, sys, subprocess as sp, time, uuid, shutil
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
        status = menu.snapshot()
        if menu.log.exists():
            status['result'] = json.loads(menu.log.read_text(encoding='utf8'))
        return status
    if command == 'restore':
        with session.lock():
            board = bool((menu.record() or {}).get('widgetOnly'))
            menu.restore()
            scene.write_json(menu.log, dict(flag='restored', date=time.time(), widgetOnly=board))
        return menu.snapshot()
    key = request.get('id', 'paris')
    opt = scene.options(request)
    tag = scene.scene_key(key, opt)
    board = command in ('launch', 'session') and request.get('widgetOnly') is True
    if board:
        scene.check(request.get('widgetMode') is True, 'Выбери виджет перед запуском.')
    existing = None if board else scene.prepared(HERE / 'ready', tag) or scene.prepared(data / 'scenes', tag)
    if command == 'ready':
        return dict(ready=bool(existing), size=existing.stat().st_size if existing else 0)
    if command == 'build':
        dest = scene.build(data, key, opt, FFMPEG, progress)
        return dict(size=dest.stat().st_size, ready=True, sha=scene.sha(dest))
    if command == 'launch':
        scene.check(board or existing, 'Сначала собери выбранную сцену.')
        status = menu.snapshot()
        scene.check(not status['reason'], status['reason'])
        nonce = uuid.uuid4().hex
        # The detached child receives no executable or custom game paths.
        widget = request.get('widgetMode') is True
        start = dict(id=key, nonce=nonce, widgetMode=widget, widgetOnly=board, **opt)
        with (menu.state / 'session.log').open('ab') as log:
            child = sp.Popen([sys.executable, '-I', '-B', str(Path(__file__).resolve()), 'session', str(data)],
                             stdin=sp.PIPE, stdout=log, stderr=log, creationflags=sp.CREATE_NO_WINDOW | sp.CREATE_NEW_PROCESS_GROUP)
            child.stdin.write(json.dumps(start).encode('ascii'))
            child.stdin.close()
        for i in range(90):
            if menu.log.exists():
                result = json.loads(menu.log.read_text(encoding='utf8'))
                if result.get('nonce') == nonce:
                    scene.check(result['flag'] != 'error', result.get('message', 'Ошибка сеанса.'))
                    if result['flag'] in ('started', 'waiting', 'restored'):
                        current = menu.snapshot()
                        if widget and current['widgets'] and result['flag']=='started':
                            current['widgetSession'] = nonce
                        return current
            if child.poll() is not None:
                break
            time.sleep(.2)
        raise ValueError('Не удалось подтвердить запуск. Проверь состояние сцены.')
    if command == 'session':
        def info(flag, message=''):
            scene.write_json(menu.log, dict(flag=flag, message=message, nonce=request['nonce'], date=time.time(), widgetOnly=board))
        with session.lock():
            try:
                if board:
                    menu.run(None, None, info=info, widgets=request['nonce'], widget_only=True)
                    return dict(ok=True)
                scene.check(existing, 'Файл сцены отсутствует или изменён.')
                receipt = json.loads(existing.with_suffix('.json').read_text(encoding='utf8'))
                menu.run(existing, receipt['sha'], info=info,
                         widgets=request['nonce'] if request.get('widgetMode') is True else None)
            except Exception as exc:
                info('error', str(exc))
                raise
        return dict(ok=True)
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

"""Stock scenery, a local Workshop Tools project and recovery for legacy installations."""
from contextlib import contextmanager
import hashlib, re, csv, ctypes, os, shutil, subprocess as sp, time, uuid
from pathlib import Path
import json
from scene import NAME, sha, check, write_json

# The native bridge resolves Steam libraries. No user-supplied path is accepted from the UI.
GAME = Path(os.environ.get('PLAYSIN_CS2_GAME') or (Path(__file__).resolve().parent / '.unavailable'))
STOCK = '2137f31a9683fbfbe6134c015478607517861f13fc66ddd010d160fb1fb6a700'
CONFIG = 'bf30cd2cbf630764e65fabc2183742b7629128c39302842e03453cf9c8b0fb29'
VERSION = '1.42.0.2'
BUILD = '2000955'


def processes():
    tasklist = Path(os.environ['SystemRoot']) / 'System32/tasklist.exe'
    output = sp.check_output([str(tasklist), '/FO', 'CSV', '/NH'], timeout=12, encoding='oem', errors='replace')
    names = {row[0].lower() for row in csv.reader(output.splitlines()) if row and row[0].lower().endswith('.exe')}
    check(names, 'Windows не ответила на запрос о запущенных программах. Попробуй ещё раз.')
    return names


@contextmanager
def lock():
    api = ctypes.WinDLL('kernel32', use_last_error=True)
    api.CreateMutexW.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_wchar_p]
    api.CreateMutexW.restype = ctypes.c_void_p
    api.CloseHandle.argtypes = [ctypes.c_void_p]
    handle = api.CreateMutexW(None, False, r'Local\PlaysinStudio.CS2.AncientDay')
    code = ctypes.get_last_error()
    check(handle, 'Не удалось проверить доступ к фону.')
    try:
        check(code != 183, 'Фон занят другой версией Studio. Дождись завершения её работы.')
        yield
    finally:
        api.CloseHandle(handle)


LEGACY_CFG = 'gamestate_integration_playsin_studio_preview.cfg'


def digest(value):
    return isinstance(value, str) and len(value) == 64 and all(c in '0123456789abcdef' for c in value)


STOCK_MAPS = ('de_ancient', 'de_ancient_night', 'de_mirage', 'de_dust2', 'de_inferno',
              'de_nuke', 'de_anubis', 'de_overpass', 'de_vertigo', 'de_train', 'de_cache',
              'cs_italy', 'cs_office', 'ar_baggage')
SCENE_ROW = re.compile(rb'(?m)^[ \t]*"ui_mainmenu_bkgnd_movie(?:_[0-9A-Fa-f]+)?(?:\$\d+)?"[ \t]+"([a-z0-9_]+)"[ \t]*\r?$')


def scenery(menu, cfg, request=None):
    """Update only the existing background field of a single, identified local profile."""
    available = [k for k in STOCK_MAPS if (menu.cs/'maps'/(k+'_vanity.vpk')).is_file()]
    if not cfg or not cfg.is_file() or cfg.is_symlink() or cfg.stat().st_size > 4000000:
        if request is not None:
            raise ValueError('Открой CS2 и выбери сцену в меню игры.')
        return dict(maps=available, selected='', token='')
    raw = cfg.read_bytes()
    matches = list(SCENE_ROW.finditer(raw))
    current = matches[0][1].decode('ascii') if len(matches) == 1 else ''
    token = hashlib.sha256(os.fsencode(cfg) + b'\0' + raw).hexdigest() if current else ''
    if request is None:
        return dict(maps=available, selected=current, token=token)
    name = request.get('map')
    check(name in available, 'Сцена недоступна на этом компьютере.')
    check(token and request.get('token') == token, 'Настройки изменились. Обнови данные из CS2.')
    status = menu.snapshot()
    check(status['original'] and status['compatible'] and not status['legacy'] and not status['running'],
          status['reason'] or 'Сначала восстанови оригинальный Ancient.')
    if name != current:
        start, end = matches[0].span(1)
        updated = raw[:start] + name.encode('ascii') + raw[end:]
        backup = menu.state / ('scene-' + hashlib.sha256(os.fsencode(cfg)).hexdigest()[:16] + '.json')
        write_json(backup, dict(before=current, after=name, token=token))
        temp = cfg.with_name('playsin-' + uuid.uuid4().hex + '.tmp')
        try:
            with temp.open('xb') as f:
                f.write(updated)
                f.flush()
                os.fsync(f.fileno())
            check('cs2.exe' not in menu.listing(), 'Закрой CS2 перед сменой сцены.')
            check(not cfg.is_symlink() and cfg.read_bytes() == raw and temp.read_bytes() == updated,
                  'Файл настроек изменился. Обнови данные из CS2.')
            os.replace(temp, cfg)
            check(cfg.read_bytes() == updated, 'CS2 обновила параметры. Проверь сцену в игре.')
        finally:
            temp.unlink(missing_ok=True)
    return scenery(menu, cfg)


def scene_log(path, marker):
    """Report only Ancient-specific failures in the latest run. Never return log text."""
    result = dict(state='missing', signatures=0, world=0)
    try:
        with path.open('rb') as f:
            size = os.fstat(f.fileno()).st_size
            f.seek(max(0, size - 4 * 1024**2))
            raw = f.read(4 * 1024**2).lower().replace(b'\\', b'/')
        start = raw.rfind(b'[commandline]')
        if start >= 0:
            raw = raw[start:]
        stale = marker.is_file() and path.stat().st_mtime < marker.stat().st_mtime
    except FileNotFoundError:
        return result
    except OSError:
        return dict(result, state='unavailable')
    for line in raw.splitlines():
        if b'getavailableaddonmaps' in line or b'trying fallback maps:' in line:
            continue
        if b'[filesystem]' in line and b'signature failed' in line and b'maps/de_ancient_vanity.vpk' in line:
            result['signatures'] += 1
        if b'[resourcesystem]' in line and b'maps/de_ancient_vanity/world.vrman_c' in line and b'error_fileopen' in line:
            result['world'] += 1
    result['state'] = ('stale' if stale else 'signature' if result['signatures'] else
                       'world' if result['world'] else 'partial' if size > len(raw) and start < 0 else 'clear')
    return result


# Local Workshop project. The ordinary Steam client never mounts this by default.
ADDON = 'playsin_studio_lobby'
ADDON_INFO = b'"AddonInfo" { "maps" "de_ancient_vanity" }\r\n'


def has_tools(menu):
    tools = menu.binary.parent / 'tools'
    return all((tools / file).is_file() for file in ('hammer.dll', 'cs2_workshop_manager.dll'))


def workshop_ready(menu):
    status = menu.snapshot()
    check(status['original'] and status['compatible'] and not status['legacy'] and not status['running'],
          status['reason'] or 'Сначала восстанови оригинальный Ancient в лобби.')
    check(has_tools(menu), 'Установи Counter-Strike 2 Workshop Tools в Steam через свойства CS2 → Доп. контент.')
    check('steam.exe' in menu.listing(), 'Открой Steam и повтори запуск.')


def workshop_scene(menu, source, expected):
    """Update only a Studio-owned add-on. Engine caches and original maps are left alone."""
    workshop_ready(menu)
    check(digest(expected) and sha(source) == expected, 'Сцена изменилась. Собери её заново.')
    root = menu.game / 'csgo_addons'
    content = menu.game.parent / 'content' / 'csgo_addons'
    addon, project = root / ADDON, content / ADDON
    maps = addon / 'maps'
    target, info, marker = maps / NAME, addon / 'addoninfo.txt', addon / '.playsin-lobby.json'
    conflict = 'Папка playsin_studio_lobby изменена или занята другим проектом. Studio сохранила его без изменений.'

    def verify_paths():
        for path in (root, content.parent, content, addon, project, maps, target, info, marker):
            check(not path.is_symlink() and not path.is_junction(), conflict)

    verify_paths()
    check(root.is_dir() and content.is_dir(), 'Нет папок Workshop Tools. Проверь установку инструментов в Steam.')
    if not addon.exists():
        check(not project.exists(), conflict)
        addon.mkdir()
        info.write_bytes(ADDON_INFO)
        write_json(marker, dict(owner=ADDON, current=''))
    check(info.is_file() and info.stat().st_size == len(ADDON_INFO) and info.read_bytes() == ADDON_INFO
          and marker.is_file() and marker.stat().st_size < 1024, conflict)
    try:
        record = json.loads(marker.read_text(encoding='utf8'))
    except ValueError as exc:
        raise ValueError(conflict) from exc
    check(isinstance(record, dict) and record.get('owner') == ADDON, conflict)
    project.mkdir(exist_ok=True)
    maps.mkdir(exist_ok=True)
    before = sha(target) if target.is_file() else ''
    check(before in (record.get('current'), record.get('pending')), conflict)
    if before != expected:
        temp = maps / ('playsin-' + uuid.uuid4().hex + '.tmp')
        try:
            shutil.copyfile(source, temp)
            check(sha(temp) == expected, 'Не удалось проверить копию сцены.')
            workshop_ready(menu)
            verify_paths()
            check((sha(target) if target.is_file() else '') == before, conflict)
            write_json(marker, dict(owner=ADDON, current=before, pending=expected))
            os.replace(temp, target)
            check(sha(target) == expected, 'Файл сцены изменился после записи.')
        finally:
            temp.unlink(missing_ok=True)
    write_json(marker, dict(owner=ADDON, current=expected))
    return dict(addon=ADDON, ready=True)


class Menu:
    def __init__(self, data, game=GAME, listing=processes):
        self.game = game
        self.state = data / 'recovery'
        self.state.mkdir(parents=True, exist_ok=True)
        self.cs = game / 'csgo'
        self.target = self.cs / 'maps' / NAME
        self.backup = self.state / 'Ancient.original.vpk'
        self.marker = self.state / 'session.json'
        self.binary = game / 'bin/win64/cs2.exe'
        self.listing = listing

    def record(self):
        if not self.marker.exists():
            return {}
        error = 'Повреждена запись установки. Проверь файлы CS2 в Steam.'
        try:
            info = json.loads(self.marker.read_text(encoding='utf8'))
        except (ValueError, UnicodeError) as exc:
            raise ValueError(error) from exc
        check(isinstance(info, dict) and info.get('original') == STOCK and
              digest(info.get('custom')) and info['custom'] != STOCK and
              all(digest(info[k]) for k in ('previous', 'tag', 'previousTag', 'widgetDigest') if k in info),
              error)
        return info

    def version(self):
        if not (self.binary.is_file() and (self.cs/'gameinfo.gi').is_file() and (self.cs/'steam.inf').is_file()):
            return '', False
        info = dict(line.split('=', 1) for line in (self.cs/'steam.inf').read_text(encoding='utf-8-sig').splitlines() if '=' in line)
        version = info.get('PatchVersion', '')
        return version, version == VERSION and info.get('ClientVersion') == BUILD and sha(self.cs/'gameinfo.gi') == CONFIG

    def snapshot(self):
        running = 'cs2.exe' in self.listing()
        version, compatible = self.version()
        current = sha(self.target) if self.target.is_file() else ''
        info = self.record()
        original = current == STOCK
        ours = bool(current and not original and not info.get('widgetOnly') and current in (info.get('custom'), info.get('previous')))
        tag = info.get('tag' if current == info.get('custom') else 'previousTag', '') if ours else ''
        legacy = bool(info.get('widgetDigest') or info.get('widgetOnly'))
        valid_copy = self.backup.is_file() and not self.backup.is_symlink() and sha(self.backup) == STOCK
        reason = ''
        if running:
            reason = 'Закрой CS2, чтобы изменить фон.'
        elif legacy:
            reason = 'Заверши старую примерку кнопкой «Восстановить» в настройках.'
        elif not current or not self.binary.is_file():
            reason = 'Не удалось найти CS2 или файл дневного Ancient в библиотеке Steam.'
        elif not original and not ours:
            reason = 'Файл Ancient изменён вне Studio. Проверь целостность файлов в Steam.'
        elif not compatible:
            reason = 'Эта версия CS2 пока не поддерживается. Проверь обновления Studio.'
        elif ours and not valid_copy:
            reason = 'Оригинал не прошёл проверку. Восстанови файлы CS2 через Steam.'
        label = ('Фон установлен' if ours else 'Оригинал на месте' if original else
                 'Файл изменился' if current else 'Игра не найдена')
        return dict(version=version, compatible=compatible, original=original, ours=ours,
                    restore=bool((ours and valid_copy) or legacy), legacy=legacy, running=running,
                    reason=reason, label=label, tag=tag, current=current, backup=valid_copy,
                    diagnostics=scene_log(self.cs / 'console.log', self.marker))

    def verify_path(self):
        check(self.target.is_file() and not self.target.is_symlink() and not self.target.is_junction()
              and not self.target.parent.is_symlink() and not self.target.parent.is_junction(),
              'Путь к файлу Ancient изменился. Замена остановлена.')

    def replace(self, source, before, after):
        # Stage on the destination volume. Never edit a VPK in place, even if it is hard-linked.
        self.verify_path()
        check(sha(source) == after, 'Проверка копии не прошла.')
        temp = self.target.with_name('playsin-' + uuid.uuid4().hex + '.tmp')
        try:
            shutil.copy2(source, temp)
            check(sha(temp) == after, 'Файл изменился во время копирования.')
            check('cs2.exe' not in self.listing(), 'Закрой CS2, чтобы изменить фон.')
            if after != STOCK:
                check(self.version()[1], 'Игра обновилась во время проверки.')
                check(self.backup.is_file() and sha(self.backup) == STOCK, 'Копия оригинала изменилась.')
            self.verify_path()
            check(sha(self.target) == before, 'Файл Ancient изменился во время проверки.')
            os.replace(temp, self.target)
            check(sha(self.target) == after, 'Не удалось подтвердить замену на диске.')
        finally:
            temp.unlink(missing_ok=True)

    def save_original(self):
        if self.backup.is_file() and not self.backup.is_symlink() and sha(self.backup) == STOCK:
            return
        check(not self.backup.is_symlink(), 'Неверный путь к резервной копии.')
        temp = self.backup.with_suffix('.' + uuid.uuid4().hex + '.tmp')
        try:
            shutil.copy2(self.target, temp)
            check(sha(temp) == STOCK, 'Проверка резервной копии не прошла.')
            os.replace(temp, self.backup)
        finally:
            temp.unlink(missing_ok=True)

    def install(self, scene, expected, tag):
        status = self.snapshot()
        check(not status['reason'], status['reason'])
        check(digest(tag) and sha(scene) == expected and expected != STOCK, 'Собранная сцена изменилась. Собери заново.')
        self.verify_path()
        before = status['current']
        if before == STOCK:
            self.save_original()
        check(self.backup.is_file() and sha(self.backup) == STOCK, 'Резервная копия отличается от оригинала.')
        final = dict(original=STOCK, custom=expected, tag=tag, created=time.time())
        if before != expected:
            # Until the atomic swap completes, a restart can find either scene on disk.
            pending = final.copy()
            if before != STOCK:
                pending['previous'] = before
                if status['tag']:
                    pending['previousTag'] = status['tag']
            write_json(self.marker, pending)
            self.replace(scene, before, expected)
        if before != STOCK:
            write_json(self.marker, final)

    def clear_legacy(self, info):
        # Only remove the exact, unchanged temporary file recorded by 2.1.0.
        if 'widgetDigest' in info:
            target = self.cs / 'cfg' / LEGACY_CFG
            if target.exists() or target.is_symlink():
                check(not target.parent.is_symlink() and not target.parent.is_junction() and
                      target.is_file() and not target.is_symlink() and target.stat().st_size < 4096 and
                      sha(target) == info['widgetDigest'], 'Временный CFG версии 2.1.0 изменён. Studio сохранила его на диске.')
                target.unlink()
            (self.state / 'presence.json').unlink(missing_ok=True)

    def restore(self):
        check('cs2.exe' not in self.listing(), 'Закрой CS2, чтобы убрать фон.')
        info = self.record()
        if info.get('widgetOnly') is not True:
            self.verify_path()
            current = sha(self.target)
            if current != STOCK:
                check(current in (info.get('custom'), info.get('previous')),
                      'Неизвестный файл Ancient. Проверь целостность файлов CS2 в Steam.')
                check(self.backup.is_file() and not self.backup.is_symlink() and sha(self.backup) == STOCK,
                      'Нет проверенной копии. В Steam запусти проверку целостности файлов CS2.')
                self.replace(self.backup, current, STOCK)
        self.clear_legacy(info)
        self.marker.unlink(missing_ok=True)

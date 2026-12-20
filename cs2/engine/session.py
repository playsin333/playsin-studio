"""Temporary menu-only session, guarded by exact copies and a persistent recovery record."""
from contextlib import contextmanager, nullcontext
import csv, ctypes, os, shutil, subprocess as sp, time, uuid
from pathlib import Path
import json
import presence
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
    check(handle, 'Не удалось проверить состояние сеанса.')
    try:
        check(code != 183, 'Локальный сеанс уже запущен. Дождись закрытия CS2.')
        yield
    finally:
        api.CloseHandle(handle)


class Menu:
    def __init__(self, data, game=GAME, listing=processes, wait=time.sleep):
        self.game = game
        self.state = data / 'recovery'
        self.state.mkdir(parents=True, exist_ok=True)
        self.cs = game / 'csgo'
        self.target = self.cs / 'maps' / NAME
        self.backup = self.state / 'Ancient.original.vpk'
        self.marker = self.state / 'session.json'
        self.log = self.state / 'result.json'
        self.binary = game / 'bin/win64/cs2.exe'
        self.listing = listing
        self.wait = wait

    def snapshot(self):
        names = self.listing()
        installed = self.target.is_file() and self.binary.is_file() and (self.cs/'gameinfo.gi').is_file() and (self.cs/'steam.inf').is_file()
        current = sha(self.target) if installed else None
        version, compatible = '', False
        if installed:
            info = dict(line.split('=',1) for line in (self.cs/'steam.inf').read_text(encoding='utf-8-sig').splitlines() if '=' in line)
            version = info.get('PatchVersion', '')
            compatible = version == VERSION and info.get('ClientVersion') == BUILD and sha(self.cs/'gameinfo.gi') == CONFIG
        marker = self.record()
        original = current == STOCK
        board = bool(marker and marker.get('widgetOnly') is True)
        ours = bool(marker and current == marker.get('custom') and current and marker.get('original') == STOCK)
        running = 'cs2.exe' in names
        client = any(x.startswith('faceit') for x in names)
        steam = 'steam.exe' in names
        blocked = ''
        if not installed:
            blocked = 'Не удалось найти CS2 в библиотеках Steam.'
        elif running:
            blocked = 'Сначала закрой CS2.'
        elif board:
            blocked = 'Заверши сеанс виджетов и убери временный CFG.'
        elif ours or marker:
            blocked = 'Заверши восстановление дневного Ancient.'
        elif not compatible or not original:
            blocked = 'Версия или файлы CS2 изменились. Проверь совместимость перед примеркой.'
        elif client:
            blocked = 'Для примерки закрой FACEIT и его античит, затем повтори запуск.'
        elif not steam:
            blocked = 'Для примерки открой Steam и повтори запуск.'
        if original:
            label = 'Оригинал на месте'
        elif ours:
            label = 'Временная сцена'
        elif not installed:
            label = 'Игра не найдена'
        else:
            label = 'Файл изменился'
        return dict(version=version, compatible=compatible, original=original, ours=ours,
                    widgets=bool(marker and marker.get('widgetDigest')), widgetOnly=board,
                    restore=bool(marker and (ours or original or board)), running=running, faceit=client,
                    steam=steam, reason=blocked, label=label, session=bool(marker))

    def record(self):
        if not self.marker.exists():
            return None
        info = json.loads(self.marker.read_text(encoding='utf8'))
        check(isinstance(info, dict) and info.get('original') == STOCK and
              len(info.get('custom', '')) == 64, 'Повреждена запись сеанса. Проверь файлы CS2 в Steam.')
        return info

    def replace(self, source, before, after):
        # Stage on the destination volume. Never edit a VPK in place, even if it is hard-linked.
        check(self.target.exists() and not self.target.is_symlink() and not self.target.is_junction(),
              'Путь к файлу Ancient изменился. Замена остановлена.')
        check(sha(source) == after, 'Проверка копии не прошла.')
        temp = self.target.with_name('playsin-' + uuid.uuid4().hex + '.tmp')
        try:
            shutil.copy2(source, temp)
            check(sha(temp) == after and sha(self.target) == before, 'Файл изменился во время копирования.')
            names = self.listing()
            check('cs2.exe' not in names, 'CS2 запущена. Закрой её перед восстановлением.')
            if before == STOCK:
                check(not any(n.startswith('faceit') for n in names) and 'steam.exe' in names,
                      'Состояние Steam или FACEIT изменилось. Запуск остановлен.')
                check(self.snapshot()['compatible'], 'Игра обновилась во время проверки.')
            check(sha(self.target) == before, 'Карта обновилась во время проверки.')
            os.replace(temp, self.target)
            check(sha(self.target) == after, 'Не удалось подтвердить замену на диске.')
        finally:
            temp.unlink(missing_ok=True)

    def install(self, scene, expected):
        status = self.snapshot()
        check(not status['reason'], status['reason'])
        check(sha(scene) == expected and expected != STOCK, 'Собранная сцена изменилась. Собери заново.')
        if not self.backup.exists():
            temp = self.backup.with_suffix('.tmp')
            try:
                shutil.copy2(self.target, temp)
                check(sha(temp) == STOCK, 'Проверка резервной копии не прошла.')
                os.replace(temp, self.backup)
            finally:
                temp.unlink(missing_ok=True)
        check(sha(self.backup) == STOCK, 'Резервная копия отличается от оригинала. Замена остановлена.')
        write_json(self.marker, dict(original=STOCK, custom=expected, created=time.time()))
        self.replace(scene, STOCK, expected)

    def restore(self):
        info = self.record()
        if info and info.get('widgetOnly') is True:
            check('cs2.exe' not in self.listing(), 'Закрой CS2 перед завершением сеанса виджетов.')
            presence.clear(self, info)
            self.marker.unlink()
            return
        if info and info.get('widgetDigest'):
            check('cs2.exe' not in self.listing(), 'Закрой CS2 перед восстановлением настроек виджетов.')
            # Always give the map a chance to recover, even if a separate CFG was edited.
            try:
                if self.target.is_file() and sha(self.target) == info['custom']:
                    check(self.backup.is_file() and sha(self.backup) == STOCK, 'Проверь целостность карты в Steam.')
                    self.replace(self.backup, info['custom'], STOCK)
            finally:
                presence.clear(self, info)
        check(self.target.is_file(), 'Не найден файл Ancient. Проверь целостность файлов в Steam.')
        current = sha(self.target)
        if current == STOCK:
            if info:
                self.marker.unlink()
            return
        check(info and current == info['custom'], 'Неизвестный файл Ancient. Проверь целостность файлов CS2 в Steam.')
        check(self.backup.exists() and sha(self.backup) == STOCK,
              'Нет проверенной копии. В Steam запусти проверку целостности файлов CS2.')
        self.replace(self.backup, current, STOCK)
        self.marker.unlink()

    def run(self, scene, expected, launch=sp.run, info=lambda t:None, widgets=None, widget_only=False):
        # This process is independent of the window. Closing Studio cannot cancel cleanup.
        check(not self.marker.exists(), 'Есть незавершённый сеанс. Открой раздел «Проверка».')
        try:
            if widget_only:
                check(widgets and scene is None and expected is None, 'Некорректный режим примерки виджетов.')
                status = self.snapshot()
                check(not status['reason'], status['reason'])
                # This lane must never install, copy, or restore a VPK, even after a power loss.
                write_json(self.marker, dict(original=STOCK, custom='0'*64, created=time.time(), widgetOnly=True))
            else:
                self.install(scene, expected)
            with (presence.MenuSignal(self, widgets) if widgets else nullcontext()):
                flags = ['-insecure', '-novid']
                if widgets:
                    flags += ['-windowed', '-noborder']
                names = self.listing()
                check('cs2.exe' not in names and 'steam.exe' in names and not any(p.startswith('faceit') for p in names),
                      'Состояние CS2, Steam или FACEIT изменилось. Примерка отменена.')
                info('started')
                code = launch([str(self.binary), *flags], cwd=self.game).returncode
            check(code == 0, 'CS2 завершилась с ошибкой. Проверь файлы в Steam, если это повторится.')
        finally:
            if self.marker.exists():
                # The log lives on the profile drive, while the game can be on another
                # volume. A failed status write must never prevent restoration.
                try:
                    info('waiting')
                except OSError:
                    pass
                # A Steam hand-off may outlive the initial child. Never replace a live file.
                quiet, errors = 0, 0
                while quiet < 4:
                    self.wait(1)
                    try:
                        quiet = 0 if 'cs2.exe' in self.listing() else quiet + 1
                        errors = 0
                    except (sp.SubprocessError, OSError, ValueError):
                        quiet = 0
                        errors += 1
                        check(errors < 30, 'Не удалось проверить CS2. После выхода открой раздел «Проверка».')
                for retry in range(60):
                    try:
                        self.restore()
                        break
                    except PermissionError:
                        self.wait(1)
                else:
                    raise ValueError('Файл занят. Закрой CS2 и открой раздел «Проверка».')
                try:
                    info('restored')
                except OSError:
                    pass

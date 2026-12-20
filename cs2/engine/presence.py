"""Opt-in local preview only. Retain a menu flag, never GSI payloads or player identifiers."""
import hashlib
import json
import re
import socket
import threading
import time
import uuid
from http.server import HTTPServer, BaseHTTPRequestHandler
from scene import write_json, check, sha

FILENAME = 'gamestate_integration_playsin_studio_preview.cfg'


def is_menu(message):
    provider = message.get('provider')
    player = message.get('player')
    return (isinstance(provider, dict) and provider.get('appid') in (730, '730')
            and isinstance(player, dict) and player.get('activity') == 'menu'
            and message.get('map') is None)


def clear(menu, record):
    if not record or 'widgetDigest' not in record:
        return
    target = menu.cs / 'cfg' / FILENAME
    if target.exists() or target.is_symlink():
        check(not target.parent.is_symlink() and not target.parent.is_junction() and
              target.is_file() and not target.is_symlink() and target.stat().st_size < 4096 and
              sha(target) == record['widgetDigest'], 'Временный файл виджетов изменён. Studio сохранила его на диске.')
        target.unlink()
    (menu.state / 'presence.json').unlink(missing_ok=True)


class Loopback(HTTPServer):
    allow_reuse_address = False
    def server_bind(self):
        if hasattr(socket, 'SO_EXCLUSIVEADDRUSE'):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        # Bind to loopback without doing a reverse DNS lookup.
        socket.socket.bind(self.socket, self.server_address)
        self.server_name, self.server_port = self.socket.getsockname()
    def get_request(self):
        client, addr = super().get_request()
        client.settimeout(1.0)
        return client, addr
    def handle_error(self, request, client_address):
        pass


class Signal(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        try:
            if self.path != '/menu' or self.client_address[0] != '127.0.0.1':
                return self.send_error(404)
            length = int(self.headers.get('Content-Length', 0))
            if length < 2 or length > 65536:
                return self.send_error(413)
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict) or data.get('auth') != {'token': self.server.key}:
                return self.send_error(403)
            now = time.time()
            active = is_menu(data)
            if active != self.server.last or now-self.server.sent >= .5:
                write_json(self.server.signal, dict(nonce=self.server.nonce, active=active, at=int(now*1000)))
                self.server.last, self.server.sent = active, now
            self.send_response(200)
            self.send_header('Content-Length', '0')
            self.end_headers()
        except (ValueError, TypeError, RecursionError, OSError):
            self.close_connection = True


class MenuSignal:
    def __init__(self, menu, nonce):
        check(isinstance(nonce, str) and re.fullmatch('[a-f0-9]{32}', nonce), 'Ошибка номера сеанса.')
        self.menu, self.nonce = menu, nonce

    def __enter__(self):
        folder = self.menu.cs / 'cfg'
        dest = folder / FILENAME
        check(folder.is_dir() and not folder.is_symlink() and not folder.is_junction() and
              not dest.exists() and not dest.is_symlink(), 'Папка cfg недоступна или файл виджетов уже существует.')
        server = self.server = Loopback(('127.0.0.1', 0), Signal)
        try:
            server.key, server.nonce = uuid.uuid4().hex, self.nonce
            server.last, server.sent = None, 0
            server.signal = self.menu.state / 'presence.json'
            content = (f'"Playsin Studio - local menu preview"\n{{\n'
                       f'    "uri" "http://127.0.0.1:{server.server_port}/menu"\n'
                       '    "timeout" "2.0"\n    "buffer" "0.1"\n    "throttle" "0.1"\n    "heartbeat" "1.0"\n'
                       f'    "auth" {{ "token" "{server.key}" }}\n'
                       '    "data" { "provider" "1"  "player_id" "1"  "map" "1" }\n}\n').encode('ascii')
            record = self.menu.record()
            check(record, 'Нет записи о временной примерке.')
            record['widgetDigest'] = hashlib.sha256(content).hexdigest()
            write_json(self.menu.marker,record)
            with dest.open('xb') as f:
                f.write(content)
            check(sha(dest) == record['widgetDigest'], 'Не удалось подготовить данные лобби.')
            self.listener = threading.Thread(target=server.serve_forever,args=(.15,),daemon=True)
            self.listener.start()
            return self
        except BaseException:
            server.server_close()
            raise

    def __exit__(self, *_):
        self.server.shutdown()
        self.server.server_close()
        self.listener.join(2)

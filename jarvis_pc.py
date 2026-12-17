"""Jarvis laptop helper (Windows). Double-click to start, close the window to stop.
Lets YOUR Jarvis page move the mouse and type on this laptop. Listens on 127.0.0.1 only,
accepts only your Jarvis site with the secret token. Push the mouse to the top-left
corner to block all control."""
import ctypes, hmac, json, os, secrets, sys, time, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

APP = 'https://sanju26012009-arch.github.io/jarvis/'
ORIGIN = 'https://sanju26012009-arch.github.io'
PORT = 8765
WORD, DWORD, LONG, PTR = ctypes.c_uint16, ctypes.c_uint32, ctypes.c_int32, ctypes.c_size_t


class KEYBDINPUT(ctypes.Structure):
    _fields_ = [('wVk', WORD), ('wScan', WORD), ('dwFlags', DWORD), ('time', DWORD), ('extra', PTR)]


class MOUSEINPUT(ctypes.Structure):
    _fields_ = [('dx', LONG), ('dy', LONG), ('data', DWORD), ('dwFlags', DWORD), ('time', DWORD), ('extra', PTR)]


class _U(ctypes.Union):
    _fields_ = [('ki', KEYBDINPUT), ('mi', MOUSEINPUT)]


class INPUT(ctypes.Structure):
    _fields_ = [('type', DWORD), ('u', _U)]


class POINT(ctypes.Structure):
    _fields_ = [('x', LONG), ('y', LONG)]


VK = {'ctrl': 0x11, 'control': 0x11, 'shift': 0x10, 'alt': 0x12, 'win': 0x5B, 'enter': 0x0D, 'return': 0x0D,
      'esc': 0x1B, 'escape': 0x1B, 'tab': 0x09, 'backspace': 0x08, 'delete': 0x2E, 'del': 0x2E, 'space': 0x20,
      'left': 0x25, 'up': 0x26, 'right': 0x27, 'down': 0x28, 'home': 0x24, 'end': 0x23, 'pageup': 0x21,
      'pagedown': 0x22, **{f'f{i}': 0x6F + i for i in range(1, 13)}}


def vk(name):
    n = str(name).lower().replace('arrow', '')
    if n in VK:
        return VK[n]
    if len(n) == 1 and n.isascii() and n.isalnum():
        return ord(n.upper())
    raise ValueError('unknown key ' + str(name))


class Control:
    def __init__(self, user32, pause=0.02):
        self.u, self.pause = user32, pause

    def _send(self, **kw):
        kind = 1 if 'ki' in kw else 0
        item = INPUT(kind, _U(**kw))
        self.u.SendInput(1, ctypes.byref(item), ctypes.sizeof(INPUT))
        time.sleep(self.pause)

    def key(self, code, up=False):
        ext = 1 if code in (0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2E, 0x5B) else 0
        self._send(ki=KEYBDINPUT(code, 0, ext | (2 if up else 0), 0, 0))

    def keys(self, names):
        codes = [vk(n) for n in names][:5]
        for c in codes:
            self.key(c)
        for c in reversed(codes):
            self.key(c, True)

    def type(self, text):
        for ch in str(text)[:2000].replace('\r\n', '\n'):
            if ch in '\r\n':
                self.keys(['enter'])
            elif ch == '\t':
                self.keys(['tab'])
            else:
                raw = ch.encode('utf-16-le')
                for i in range(0, len(raw), 2):
                    unit = int.from_bytes(raw[i:i + 2], 'little')
                    self._send(ki=KEYBDINPUT(0, unit, 4, 0, 0))
                    self._send(ki=KEYBDINPUT(0, unit, 6, 0, 0))

    def blocked(self):
        p = POINT()
        self.u.GetCursorPos(ctypes.byref(p))
        return p.x <= 4 and p.y <= 4

    def click(self, x, y, button='left', double=False):
        w, h = self.u.GetSystemMetrics(0), self.u.GetSystemMetrics(1)
        px = int(min(max(float(x), 0), 1000) / 1000 * (w - 1))
        py = int(min(max(float(y), 0), 1000) / 1000 * (h - 1))
        self.u.SetCursorPos(max(px, 6), max(py, 6))  # never park on the stop corner
        time.sleep(self.pause * 3)
        down, up = (8, 16) if button == 'right' else (2, 4)
        for _ in range(2 if double else 1):
            self._send(mi=MOUSEINPUT(0, 0, 0, down, 0, 0))
            self._send(mi=MOUSEINPUT(0, 0, 0, up, 0, 0))

    def scroll(self, notches):
        n = int(min(max(float(notches), -10), 10))
        self._send(mi=MOUSEINPUT(0, 0, (n * 120) & 0xFFFFFFFF, 0x800, 0, 0))

    def open(self, target):
        target = str(target).strip()
        if target.lower().startswith(('http://', 'https://')):
            webbrowser.open(target)
        else:  # app name: type it into Start search, never run it as a command
            self.keys(['win'])
            time.sleep(self.pause * 30)
            self.type(' '.join(target.split())[:60])
            time.sleep(self.pause * 40)
            self.keys(['enter'])

    def do(self, m):
        a = m.get('action')
        if a == 'ping':
            return
        if self.blocked():
            raise ValueError('stopped by user: mouse is in the top-left corner')
        if a == 'click':
            self.click(m['x'], m['y'], m.get('button', 'left'), m.get('double') is True)
        elif a == 'type':
            self.type(m['text'])
        elif a == 'keys':
            self.keys(m['keys'])
        elif a == 'scroll':
            self.scroll(m['notches'])
        elif a == 'open':
            self.open(m['target'])
        else:
            raise ValueError('unknown action')


def make_server(control, token, origin=ORIGIN, port=PORT):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def reply(self, code, body=None):
            data = json.dumps(body or {}).encode()
            self.send_response(code)
            if self.headers.get('Origin') == origin:
                self.send_header('Access-Control-Allow-Origin', origin)
                self.send_header('Access-Control-Allow-Headers', 'content-type, x-jarvis-token')
                self.send_header('Access-Control-Allow-Methods', 'POST, OPTIONS')
                self.send_header('Access-Control-Allow-Private-Network', 'true')
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_OPTIONS(self):
            self.reply(200 if self.headers.get('Origin') == origin else 403)

        def do_POST(self):
            sent = self.headers.get('X-Jarvis-Token', '')
            host_ok = self.headers.get('Host', '').split(':')[0] in ('127.0.0.1', 'localhost')
            if self.path != '/do' or not host_ok or self.headers.get('Origin') != origin \
                    or not hmac.compare_digest(sent.encode(), token.encode()):
                return self.reply(403, {'ok': False, 'error': 'not paired: close and reopen jarvis_pc.py'})
            try:
                size = int(self.headers.get('Content-Length', 0))
                if not 0 < size <= 20000:
                    raise ValueError('bad size')
                m = json.loads(self.rfile.read(size))
                control.do(m)
                if m.get('action') != 'ping':
                    print(time.strftime('%H:%M:%S'), m.get('action'))
                self.reply(200, {'ok': True})
            except Exception as e:
                self.reply(200, {'ok': False, 'error': str(e)})

    return ThreadingHTTPServer(('127.0.0.1', port), Handler)


def load_token():
    path = os.path.join(os.path.expanduser('~'), '.jarvis_token')
    try:
        with open(path) as f:
            t = f.read().strip()
        if len(t) >= 16:
            return t
    except OSError:
        pass
    t = secrets.token_urlsafe(24)
    with open(path, 'w') as f:
        f.write(t)
    return t


def main():
    if sys.platform != 'win32':
        print('This helper works on Windows only.')
        return
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)  # real pixels on scaled screens
    except Exception:
        ctypes.windll.user32.SetProcessDPIAware()
    token = load_token()
    try:
        server = make_server(Control(ctypes.windll.user32), token)
    except OSError:
        print('Jarvis helper is already running.')
        time.sleep(5)
        return
    print('JARVIS laptop helper is ON. Keep this window open. Close it to stop.')
    print('Emergency stop: push the mouse to the top-left corner.')
    webbrowser.open(APP + '#pc=' + token)
    server.serve_forever()


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        print('Error:', e)
        input('Press Enter to close')

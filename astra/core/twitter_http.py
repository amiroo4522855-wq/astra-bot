"""HTTP bridge for the public Twitter API (standard library only)."""
from __future__ import annotations

import json
import threading
from urllib.parse import parse_qs, unquote, urlsplit
from urllib.request import Request, urlopen

from .. import config
from ..services.twitter import TwitterAPI, TwitterStore

_API = None
_LOCK = threading.Lock()


def _telegram_notify(chat_id: str, kind: str) -> None:
    token = config.TELEGRAM_BOT_TOKEN or (config.BOT_TOKEN if ':' in config.BOT_TOKEN else '')
    if not token or not config.TWITTER_NOTIFY_TELEGRAM:
        return
    label = {'post': 'پست', 'comment': 'کامنت', 'profile': 'آیدی پروفایل'}.get(kind, 'محتوا')
    body = json.dumps({'chat_id': chat_id, 'text': f'ربات آسترا: {label} شما به‌دلیل فحش یا توهین حذف شد و منتشر نشد. لطفاً قوانین گفتگو را رعایت کنید.'}, ensure_ascii=False).encode('utf-8')

    def send():
        try:
            request = Request(f'https://api.telegram.org/bot{token}/sendMessage', data=body, headers={'Content-Type': 'application/json'}, method='POST')
            with urlopen(request, timeout=5) as response:
                response.read(1024)
        except Exception:
            pass  # The persistent in-app notification remains available if Telegram is offline.
    threading.Thread(target=send, daemon=True).start()


def get_twitter_api() -> TwitterAPI:
    global _API
    if _API is None:
        with _LOCK:
            if _API is None:
                _API = TwitterAPI(TwitterStore(notify=_telegram_notify))
    return _API


def _origin_allowed(handler, origin: str) -> bool:
    if not origin:
        return True
    origin = origin.rstrip('/')
    parsed = urlsplit(origin)
    if parsed.scheme not in ('http', 'https') or not parsed.netloc:
        return False
    host = (handler.headers.get('X-Forwarded-Host') or handler.headers.get('Host') or '').split(',')[0].strip()
    if parsed.netloc.lower() == host.lower():
        return True
    if origin in config.TWITTER_ALLOWED_ORIGINS:
        return True
    for allowed in config.TWITTER_ALLOWED_ORIGINS:
        if allowed.startswith('https://*.') and parsed.scheme == 'https' and parsed.hostname and parsed.hostname.endswith('.' + allowed[len('https://*.'):]):
            return True
    return False


def twitter_request(handler, api: TwitterAPI | None = None) -> bool:
    """Handle an API request if it belongs to Twitter; return False for other routes."""
    path = urlsplit(handler.path).path
    if not (path.startswith('/api/twitter/') or path == '/api/twitter'):
        return False
    origin = handler.headers.get('Origin', '')
    if not _origin_allowed(handler, origin):
        _reply(handler, 403, {'error': 'این مبدا برای API مجاز نیست.', 'code': 'origin'}, {})
        return True
    if handler.command == 'OPTIONS':
        _reply(handler, 204, b'', _cors(handler, origin))
        return True
    endpoint = unquote(path[len('/api/twitter'):].lstrip('/'))
    query = {key: values[-1] for key, values in parse_qs(urlsplit(handler.path).query, keep_blank_values=True).items()}
    raw = b''
    if handler.command in ('POST', 'PATCH', 'DELETE'):
        try:
            length = int(handler.headers.get('Content-Length') or 0)
        except ValueError:
            length = -1
        if length < 0 or length > 5_000_000:
            _reply(handler, 413, {'error': 'درخواست بیش از حد بزرگ است.', 'code': 'request_too_large'}, _cors(handler, origin))
            return True
        if length:
            raw = handler.rfile.read(length)
    data = {}
    if raw:
        try:
            data = json.loads(raw.decode('utf-8'))
            if not isinstance(data, dict):
                raise ValueError('object')
        except (UnicodeDecodeError, ValueError):
            _reply(handler, 400, {'error': 'درخواست نامعتبر است.', 'code': 'invalid_json'}, _cors(handler, origin))
            return True
    token = handler.headers.get('Authorization', '')
    if token.startswith('Bearer '):
        token = token[7:].strip()
    else:
        token = ''
    try:
        method = 'GET' if handler.command == 'HEAD' else handler.command
        status, payload, headers = (api or get_twitter_api()).dispatch(method, endpoint, data, token, query)
    except Exception:
        status, payload, headers = 500, {'error': 'خطای داخلی سرور؛ کمی بعد دوباره امتحان کن.', 'code': 'server_error'}, {}
    _reply(handler, status, payload, {**_cors(handler, origin), **headers})
    return True


def _cors(handler, origin: str) -> dict:
    if not origin or not _origin_allowed(handler, origin):
        return {}
    return {'Access-Control-Allow-Origin': origin, 'Vary': 'Origin', 'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '600'}


def _reply(handler, status: int, payload, headers: dict) -> None:
    if isinstance(payload, bytes):
        raw = payload
    else:
        raw = json.dumps(payload, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    handler.send_response(status)
    handler.send_header('Content-Type', headers.pop('Content-Type', 'application/json; charset=utf-8'))
    handler.send_header('Content-Length', str(len(raw)))
    handler.send_header('X-Content-Type-Options', headers.pop('X-Content-Type-Options', 'nosniff'))
    handler.send_header('Referrer-Policy', 'no-referrer')
    if 'Cache-Control' not in headers:
        handler.send_header('Cache-Control', 'no-store')
    for key, value in headers.items():
        handler.send_header(key, value)
    handler.end_headers()
    if handler.command != 'HEAD' and raw:
        try:
            handler.wfile.write(raw)
        except (BrokenPipeError, ConnectionResetError):
            pass

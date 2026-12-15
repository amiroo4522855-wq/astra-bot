"""Public Twitter-style feed for Astra. SQLite is the authority, not the browser."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import re
import secrets
import sqlite3
import threading
import time
import unicodedata
import uuid
from collections import defaultdict, deque
from pathlib import Path
from urllib.parse import parse_qsl

from .. import config

MAX_TEXT = 280
MAX_IMAGES = 4
MAX_IMAGE_BYTES = 850_000
MAX_AVATAR_BYTES = 220_000
SESSION_SECONDS = 90 * 24 * 60 * 60
RESERVED = {'admin', 'administrator', 'astra', 'astrabot', 'astrasupport', 'moderation', 'official', 'support', 'system', 'twitter', 'x'}

_SCHEMA = """
CREATE TABLE IF NOT EXISTS tw_accounts (
 id TEXT PRIMARY KEY, identity TEXT NOT NULL UNIQUE, handle TEXT NOT NULL COLLATE NOCASE UNIQUE,
 avatar TEXT, age INTEGER, setup INTEGER NOT NULL DEFAULT 0, official INTEGER NOT NULL DEFAULT 0,
 created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tw_sessions (
 token TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES tw_accounts(id) ON DELETE CASCADE,
 expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tw_media (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES tw_accounts(id) ON DELETE CASCADE,
 mime TEXT NOT NULL, data BLOB NOT NULL, created INTEGER NOT NULL, seed INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS tw_posts (
 id TEXT PRIMARY KEY, author TEXT NOT NULL REFERENCES tw_accounts(id) ON DELETE CASCADE,
 text TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, edited INTEGER,
 allow_comments INTEGER NOT NULL DEFAULT 1, allow_share INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS tw_post_media (
 post_id TEXT NOT NULL REFERENCES tw_posts(id) ON DELETE CASCADE,
 media_id TEXT NOT NULL REFERENCES tw_media(id), position INTEGER NOT NULL,
 PRIMARY KEY(post_id, media_id), UNIQUE(post_id, position)
);
CREATE TABLE IF NOT EXISTS tw_tags (
 post_id TEXT NOT NULL REFERENCES tw_posts(id) ON DELETE CASCADE, tag TEXT NOT NULL,
 PRIMARY KEY(post_id, tag)
);
CREATE TABLE IF NOT EXISTS tw_likes (
 post_id TEXT NOT NULL REFERENCES tw_posts(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES tw_accounts(id) ON DELETE CASCADE,
 PRIMARY KEY(post_id,user_id)
);
CREATE TABLE IF NOT EXISTS tw_reposts (
 post_id TEXT NOT NULL REFERENCES tw_posts(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES tw_accounts(id) ON DELETE CASCADE,
 PRIMARY KEY(post_id,user_id)
);
CREATE TABLE IF NOT EXISTS tw_bookmarks (
 post_id TEXT NOT NULL REFERENCES tw_posts(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES tw_accounts(id) ON DELETE CASCADE,
 PRIMARY KEY(post_id,user_id)
);
CREATE TABLE IF NOT EXISTS tw_comments (
 id TEXT PRIMARY KEY, post_id TEXT NOT NULL REFERENCES tw_posts(id) ON DELETE CASCADE,
 author TEXT NOT NULL REFERENCES tw_accounts(id) ON DELETE CASCADE,
 text TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tw_notices (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES tw_accounts(id) ON DELETE CASCADE,
 type TEXT NOT NULL, actor TEXT, post_id TEXT, created INTEGER NOT NULL, read INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS tw_posts_created ON tw_posts(created DESC);
CREATE INDEX IF NOT EXISTS tw_posts_author ON tw_posts(author,created DESC);
CREATE INDEX IF NOT EXISTS tw_tags_tag ON tw_tags(tag);
CREATE INDEX IF NOT EXISTS tw_comments_post ON tw_comments(post_id,created);
CREATE INDEX IF NOT EXISTS tw_notices_user ON tw_notices(user_id,created DESC);
CREATE INDEX IF NOT EXISTS tw_sessions_expiry ON tw_sessions(expires);
"""

_TAG = re.compile(r"(?<![\w\u200c])#([\w\u200c]+)", re.UNICODE)
_HANDLE = re.compile(r"^[a-z0-9_]{3,20}$", re.ASCII)
_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$", re.ASCII)
_DATA = re.compile(r"^data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$", re.ASCII)
_DIGITS = str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789')
_CHAR = str.maketrans({'ي': 'ی', 'ى': 'ی', 'ك': 'ک', 'ۀ': 'ه', 'ة': 'ه', 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ـ': '', '\u200c': '', '\u200d': '', '\ufeff': ''})
_LEET = str.maketrans({'@': 'a', '4': 'a', '0': 'o', '1': 'i', '!': 'i', '3': 'e', '5': 's', '$': 's', '7': 't', '8': 'b'})
_FA_BAD = [
    r'کص(?:ی|ه|کش|خل|لیس|ننت|ننه|ده|ا|ها|م|ت|ش|شعر|افت|ننتی|خلها)?',
    r'کس(?:ی(?:ش|ت|م|ن)|ه|کش|خل|لیس|ننت|ننه|ده|ا|ها|م|ت|ش|شعر|افت|ننتی|خلها)?',
    r'ک(?:و|و[و]+|ی|ی[ی]+)ن(?:ی|یی|ده|د[ه]?|ت|ش|م|گ|ها|یها)?',
    r'کیر(?:ی|م|ت|ش|ه|ها|خور|خوار|ده|تو|مال|سگ|ان)?',
    r'جند[هۀ](?:ای|ها|ام|ات|اش|گان|گی|ی|بچه|پول|ش)?',
    r'حروم(?:زاده|زادهها|زادهگی|زادهام)?', r'حرم(?:زاده|زادهها|زادهگی)?',
    r'مادر(?:جنده|قحبه|بهخطا|بهخطا|سگ)', r'خواهر(?:جنده|قحبه)', r'پدر(?:سگ|سوخته)',
    r'قحب[هۀ](?:ای|ها|ام|ات|اش|گی)?', r'بی(?:ناموس|شرف|ادب)', r'بی(?:ناموسی|شرفی)',
    r'گوه(?:خور|خوار|ی|م|ت|ش|ها)?', r'گا(?:یی|و|وه)(?:دم|د[ه]?|ی|م|ت|ش|ها)?',
    r'عنتر(?:ی|ها)?', r'خای[هۀ](?:مال|مالی|ها|م|ت|ش)?', r'ساک(?:زن|زدن|بزن)?',
    r'شاش(?:ول|و|ی|م|ت|ش)?', r'توله(?:سگ|ی)?', r'لاشی(?:ی|ها)?', r'سگ(?:تو|پدر|مادر|بچه)',
    r'کوص(?:خل|لیس|ی|ه|کش)?', r'مادرتوبه', r'ننه(?:جنده|قحبه)',
]
# Explicit Persian terms have boundaries so e.g. «کسی» or «کسری» are not banned.
_FA_PATTERNS = [re.compile(r'(?<![\w])' + p + r'(?![\w])', re.UNICODE) for p in _FA_BAD]
_EN_PATTERNS = [re.compile(r'(?<![a-z])' + p + r'(?![a-z])', re.I) for p in (
    r'f[\W_]*(?:u|\*)[\W_]*(?:c|\*)[\W_]*k(?:[\W_]*(?:ing|er|ers|ed|s|you|off))?',
    r'mother[\W_]*f[\W_]*(?:u|\*)[\W_]*(?:c|\*)[\W_]*k(?:er|ers|ing)?', r's[\W_]*h[\W_]*(?:i|\*)[\W_]*t(?:ty|head|s)?',
    r'b[\W_]*i[\W_]*t[\W_]*c[\W_]*h(?:es|y)?', r'ass[\W_]*hole(?:s)?', r'cunt(?:s)?',
    r'dick(?:head|s)?', r'bastard(?:s)?', r'nigg(?:er|a)(?:s)?', r'faggot(?:s)?', r'whore(?:s)?',
    r'cock(?:sucker|head)?', r'puta', r'idiot(?:s)?', r'ass(?:es)?',
    r'k[\W_]*o[\W_]*s(?:kesh|sher|e|i|de|nanat)?', r'k[\W_]*i[\W_]*r(?:i|m|t|sh)?',
    r'k[\W_]*[ou][\W_]*n[\W_]*i', r'jende(?:h)?', r'haromzade(?:h)?', r'madarjende(?:h)?',
    r'ghahbe(?:h)?', r'goh(?:khor|i)?',
)]


class APIError(Exception):
    def __init__(self, status: int, message: str, code: str = 'error') -> None:
        super().__init__(message)
        self.status, self.message, self.code = status, message, code


def now() -> int:
    return int(time.time() * 1000)


def clean_text(value, maximum: int = MAX_TEXT) -> str:
    if value is None:
        return ''
    if not isinstance(value, str):
        raise APIError(400, 'متن نامعتبر است.', 'invalid_text')
    value = value.strip()
    if len(value) > maximum:
        raise APIError(400, f'متن باید حداکثر {maximum} نویسه باشد.', 'too_long')
    if any(ord(c) < 32 and c not in '\n\t\r' for c in value):
        raise APIError(400, 'متن شامل نویسهٔ نامعتبر است.', 'invalid_text')
    return value


def normalize_text(value: str) -> str:
    value = unicodedata.normalize('NFKC', value or '').casefold().translate(_DIGITS).translate(_CHAR)
    value = re.sub(r'[\u064b-\u065f\u0670\u06d6-\u06ed]', '', value)
    return value


def profanity(value: str) -> bool:
    value = normalize_text(value)
    compact = re.sub(r'(?<=[\u0600-\u06ff])[ ._\-\u200c]+(?=[\u0600-\u06ff])', '', value)
    if any(p.search(value) or p.search(compact) for p in _FA_PATTERNS):
        return True
    english = value.translate(_LEET)
    return any(p.search(english) for p in _EN_PATTERNS)


def normalize_tag(value: str) -> str:
    return unicodedata.normalize('NFKC', value or '').casefold().translate(_DIGITS).replace('ي', 'ی').replace('ك', 'ک').replace('\u200c', '').replace('\u200d', '').strip('_')[:50]


def hashtags(text: str) -> list[str]:
    found = []
    for match in _TAG.finditer(text):
        tag = normalize_tag(match.group(1))
        if tag and tag not in found:
            found.append(tag)
    return found[:15]


def verify_telegram(raw: str, token: str) -> dict:
    if not token:
        raise APIError(503, 'تأیید حساب تلگرام روی سرور تنظیم نشده است.', 'telegram_unavailable')
    try:
        fields = dict(parse_qsl(raw, keep_blank_values=True, strict_parsing=True))
        signature = fields.pop('hash', '')
        if not signature or not re.fullmatch(r'[0-9a-fA-F]{64}', signature):
            raise ValueError('hash')
        data = '\n'.join(f'{key}={value}' for key, value in sorted(fields.items()))
        secret = hmac.new(b'WebAppData', token.encode(), hashlib.sha256).digest()
        expected = hmac.new(secret, data.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, signature):
            raise ValueError('signature')
        auth = int(fields.get('auth_date', '0'))
        if not auth or abs(time.time() - auth) > 86400:
            raise ValueError('expired')
        user = json.loads(fields.get('user', '{}'))
        if not isinstance(user, dict) or not str(user.get('id', '')).isdigit() or int(user['id']) <= 0:
            raise ValueError('user')
        return user
    except (ValueError, TypeError, json.JSONDecodeError):
        raise APIError(401, 'اطلاعات تلگرام معتبر نیست یا منقضی شده است.', 'invalid_telegram') from None


def _id() -> str:
    return uuid.uuid4().hex[:24]


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _safe_id(value) -> str:
    value = str(value or '')
    if not _ID.fullmatch(value):
        raise APIError(404, 'مورد درخواستی پیدا نشد.', 'not_found')
    return value


def _image(value, avatar: bool = False) -> tuple[str, bytes]:
    if not isinstance(value, str):
        raise APIError(400, 'تصویر نامعتبر است.', 'invalid_image')
    match = _DATA.fullmatch(value)
    if not match:
        raise APIError(400, 'فقط تصویر JPEG، PNG یا WebP پذیرفته می‌شود.', 'invalid_image')
    if len(match.group(2)) > ((MAX_AVATAR_BYTES if avatar else MAX_IMAGE_BYTES) * 4 // 3 + 8):
        raise APIError(413, 'حجم تصویر بیشتر از حد مجاز است.', 'image_too_large')
    try:
        data = base64.b64decode(match.group(2), validate=True)
    except (ValueError, base64.binascii.Error):
        raise APIError(400, 'تصویر نامعتبر است.', 'invalid_image') from None
    mime = 'image/' + match.group(1)
    if len(data) > (MAX_AVATAR_BYTES if avatar else MAX_IMAGE_BYTES):
        raise APIError(413, 'حجم تصویر بیشتر از حد مجاز است.', 'image_too_large')
    valid = ((mime == 'image/jpeg' and data.startswith(b'\xff\xd8\xff')) or
             (mime == 'image/png' and data.startswith(b'\x89PNG\r\n\x1a\n')) or
             (mime == 'image/webp' and len(data) >= 12 and data[:4] == b'RIFF' and data[8:12] == b'WEBP'))
    if not valid:
        raise APIError(400, 'فایل انتخاب‌شده تصویر معتبر نیست.', 'invalid_image')
    return mime, data


def _handle(value) -> str:
    value = str(value or '').strip().lstrip('@').lower()
    if not _HANDLE.fullmatch(value) or not re.search('[a-z0-9]', value):
        raise APIError(400, 'آیدی باید ۳ تا ۲۰ حرف انگلیسی، عدد یا زیرخط باشد.', 'invalid_handle')
    if value in RESERVED:
        raise APIError(409, 'این آیدی رزرو شده است؛ آیدی دیگری انتخاب کن.', 'reserved_handle')
    if profanity(value):
        raise APIError(422, 'این آیدی شامل عبارت توهین‌آمیز است.', 'moderation')
    return value


class TwitterStore:
    def __init__(self, path: str | Path | None = None, *, seed: bool = True, telegram_token: str | None = None,
                 notify=None, seed_image: Path | None = None) -> None:
        self.path = str(path or config.TWITTER_DB_PATH)
        if self.path != ':memory:':
            Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(self.path, check_same_thread=False, timeout=20)
        self.db.row_factory = sqlite3.Row
        self.db.execute('PRAGMA foreign_keys=ON')
        self.db.execute('PRAGMA journal_mode=WAL')
        self.db.execute('PRAGMA synchronous=NORMAL')
        self.db.executescript(_SCHEMA)
        self.lock = threading.RLock()
        self.limits = defaultdict(deque)
        self.telegram_token = telegram_token if telegram_token is not None else (config.TELEGRAM_BOT_TOKEN or (config.BOT_TOKEN if ':' in config.BOT_TOKEN else ''))
        self.notify = notify
        if seed:
            self._seed(seed_image or config.BASE_DIR / 'docs' / 'assets' / 'twitter-welcome.png')

    def close(self) -> None:
        self.db.close()

    def _seed(self, image: Path) -> None:
        with self.lock, self.db:
            if self.db.execute("SELECT 1 FROM tw_accounts WHERE identity='official:astra'").fetchone():
                if image.exists():
                    self.db.execute("UPDATE tw_media SET data=? WHERE id='astra-welcome-art' AND seed=1", (image.read_bytes(),))
                return
            ts = now()
            self.db.execute("INSERT INTO tw_accounts(id,identity,handle,setup,official,created) VALUES('astra','official:astra','astra',1,1,?)", (ts,))
            if image.exists():
                self.db.execute('INSERT OR IGNORE INTO tw_media(id,owner,mime,data,created,seed) VALUES(?,?,?,?,?,1)', ('astra-welcome-art', 'astra', 'image/png', image.read_bytes(), ts))
            posts = [
                ('astra-welcome', 'توییتر آسترا باز شد!\nاینجا می‌تونی نظر، ایده و لحظه‌هات رو با همه به اشتراک بذاری. همهٔ پست‌ها عمومی‌اند؛ با احترام، آزادانه حرف بزن.\n\n#آسترا #توییتر', ts, True),
                ('astra-rules', 'این‌جا برای گفت‌وگوی خوبه. فحش و توهین به‌صورت خودکار شناسایی و حذف می‌شن و به نویسنده اطلاع داده می‌شه.\n\n#آسترا #گفتگو', ts - 1000, False),
                ('astra-features', 'متن یا عکس؟ هر دو! با #طراحی و #ایده‌های خودت توییت بذار؛ می‌تونی کامنت و اشتراک‌گذاری هر پست رو خودت باز یا بسته کنی.', ts - 2000, False),
            ]
            for post_id, text, created, art in posts:
                self.db.execute('INSERT INTO tw_posts(id,author,text,created) VALUES(?,?,?,?)', (post_id, 'astra', text, created))
                self._tags(post_id, text)
                if art and image.exists():
                    self.db.execute('INSERT INTO tw_post_media(post_id,media_id,position) VALUES(?,?,0)', (post_id, 'astra-welcome-art'))

    def _account(self, account_id: str, private: bool = False) -> dict | None:
        row = self.db.execute('SELECT * FROM tw_accounts WHERE id=?', (account_id,)).fetchone()
        if not row:
            return None
        out = {'id': row['id'], 'handle': row['handle'], 'avatar': row['avatar'], 'official': bool(row['official'])}
        if private:
            out.update(age=row['age'], setup=bool(row['setup']), unread=self.db.execute('SELECT COUNT(*) FROM tw_notices WHERE user_id=? AND read=0', (account_id,)).fetchone()[0])
        return out

    def _session(self, token: str | None) -> str | None:
        if not token or len(token) > 150:
            return None
        row = self.db.execute('SELECT account FROM tw_sessions WHERE token=? AND expires>?', (_hash(token), now())).fetchone()
        return row['account'] if row else None

    def _require(self, token: str | None) -> str:
        user = self._session(token)
        if not user:
            raise APIError(401, 'برای ادامه وارد حساب توییتر شو.', 'authentication')
        return user

    def _limit(self, account: str, action: str, maximum: int, seconds: int = 60) -> None:
        key = (account, action)
        queue = self.limits[key]
        stamp = time.monotonic()
        while queue and queue[0] < stamp - seconds:
            queue.popleft()
        if len(queue) >= maximum:
            raise APIError(429, 'کمی صبر کن و دوباره امتحان کن.', 'rate_limit')
        queue.append(stamp)
        if len(self.limits) > 5000:
            for old in list(self.limits):
                if not self.limits[old] or self.limits[old][-1] < stamp - 300:
                    self.limits.pop(old, None)

    def session(self, token: str | None = None, init_data: str = '') -> dict:
        with self.lock, self.db:
            current = self._session(token)
            identity = None
            if init_data:
                verified = verify_telegram(init_data, self.telegram_token)
                identity = 'tg:' + str(verified['id'])
            if identity:
                row = self.db.execute('SELECT id FROM tw_accounts WHERE identity=?', (identity,)).fetchone()
                if row:
                    account = row['id']
                elif current and self.db.execute('SELECT identity FROM tw_accounts WHERE id=?', (current,)).fetchone()['identity'].startswith('guest:'):
                    account = current
                    self.db.execute('UPDATE tw_accounts SET identity=? WHERE id=?', (identity, account))
                else:
                    account = None
            else:
                account = current
            if not account:
                account = _id()
                identity = identity or 'guest:' + _id()
                while True:
                    handle = 'user_' + secrets.token_hex(4)
                    if not self.db.execute('SELECT 1 FROM tw_accounts WHERE handle=? COLLATE NOCASE', (handle,)).fetchone():
                        break
                self.db.execute('INSERT INTO tw_accounts(id,identity,handle,created) VALUES(?,?,?,?)', (account, identity, handle, now()))
            if current == account and token:
                self.db.execute('UPDATE tw_sessions SET expires=? WHERE token=?', (now() + SESSION_SECONDS * 1000, _hash(token)))
                return {'token': token, 'account': self._account(account, True)}
            token = secrets.token_urlsafe(32)
            self.db.execute('DELETE FROM tw_sessions WHERE expires<?', (now(),))
            self.db.execute('INSERT INTO tw_sessions(token,account,expires) VALUES(?,?,?)', (_hash(token), account, now() + SESSION_SECONDS * 1000))
            return {'token': token, 'account': self._account(account, True)}

    def logout(self, token: str | None) -> dict:
        with self.lock, self.db:
            if token:
                self.db.execute('DELETE FROM tw_sessions WHERE token=?', (_hash(token),))
        return {'ok': True}

    def profile(self, handle: str, token: str | None = None) -> dict:
        with self.lock:
            handle = str(handle or '').strip().lstrip('@').lower()
            row = self.db.execute('SELECT id FROM tw_accounts WHERE handle=? COLLATE NOCASE', (handle,)).fetchone()
            if not row:
                raise APIError(404, 'این حساب پیدا نشد.', 'not_found')
            account = row['id']
            data = self._account(account, private=self._session(token) == account)
            data['posts'] = self.db.execute('SELECT COUNT(*) FROM tw_posts WHERE author=?', (account,)).fetchone()[0]
            return data

    def update_profile(self, token: str | None, data: dict) -> dict:
        with self.lock, self.db:
            account = self._require(token)
            row = self.db.execute('SELECT * FROM tw_accounts WHERE id=?', (account,)).fetchone()
            fields = {}
            if 'handle' in data:
                try:
                    handle = _handle(data['handle'])
                except APIError as exc:
                    if exc.code == 'moderation':
                        self._moderation(account, 'profile', None)
                        self.db.commit()
                    raise
                existing = self.db.execute('SELECT id FROM tw_accounts WHERE handle=? COLLATE NOCASE AND id<>?', (handle, account)).fetchone()
                if existing:
                    raise APIError(409, 'این آیدی قبلاً گرفته شده؛ آیدی دیگری انتخاب کن.', 'handle_taken')
                fields['handle'] = handle
                fields['setup'] = 1
            if 'age' in data:
                age = data['age']
                if age in (None, ''):
                    fields['age'] = None
                else:
                    if isinstance(age, bool) or not str(age).translate(_DIGITS).isdigit():
                        raise APIError(400, 'سن باید عددی بین ۱۳ تا ۱۲۰ باشد.', 'invalid_age')
                    age = int(str(age).translate(_DIGITS))
                    if age < 13 or age > 120:
                        raise APIError(400, 'سن مجاز از ۱۳ تا ۱۲۰ سال است.', 'invalid_age')
                    fields['age'] = age
            if 'avatar' in data:
                avatar = data['avatar']
                if avatar is None or avatar == '':
                    fields['avatar'] = None
                elif isinstance(avatar, str) and avatar == row['avatar']:
                    pass
                else:
                    mime, raw = _image(avatar, avatar=True)
                    fields['avatar'] = self._media(account, mime, raw)
            if fields:
                self.db.execute('UPDATE tw_accounts SET ' + ','.join(key + '=?' for key in fields) + ' WHERE id=?', (*fields.values(), account))
            self._cleanup()
            return self._account(account, True)

    def _media(self, account: str, mime: str, raw: bytes) -> str:
        media = _id()
        self.db.execute('INSERT INTO tw_media(id,owner,mime,data,created) VALUES(?,?,?,?,?)', (media, account, mime, raw, now()))
        return media

    def media(self, media_id: str) -> tuple[str, bytes]:
        with self.lock:
            row = self.db.execute('SELECT mime,data FROM tw_media WHERE id=?', (_safe_id(media_id),)).fetchone()
            if not row:
                raise APIError(404, 'تصویر پیدا نشد.', 'not_found')
            return row['mime'], row['data']

    def _cleanup(self) -> None:
        self.db.execute('DELETE FROM tw_media WHERE seed=0 AND id NOT IN (SELECT media_id FROM tw_post_media) AND id NOT IN (SELECT avatar FROM tw_accounts WHERE avatar IS NOT NULL)')

    def _tags(self, post: str, text: str) -> None:
        self.db.execute('DELETE FROM tw_tags WHERE post_id=?', (post,))
        self.db.executemany('INSERT INTO tw_tags(post_id,tag) VALUES(?,?)', [(post, tag) for tag in hashtags(text)])

    def _images(self, post: str, account: str, images, previous: bool = False) -> None:
        if not isinstance(images, list) or len(images) > MAX_IMAGES:
            raise APIError(400, f'حداکثر {MAX_IMAGES} عکس می‌توانی بگذاری.', 'invalid_image')
        ids = []
        for item in images:
            if isinstance(item, str) and item.startswith('data:'):
                mime, raw = _image(item)
                ids.append(self._media(account, mime, raw))
            elif previous and isinstance(item, str) and _ID.fullmatch(item):
                row = self.db.execute('SELECT 1 FROM tw_post_media pm JOIN tw_media m ON m.id=pm.media_id WHERE pm.post_id=? AND pm.media_id=? AND m.owner=?', (post, item, account)).fetchone()
                if not row:
                    raise APIError(400, 'تصویر قبلی معتبر نیست.', 'invalid_image')
                ids.append(item)
            else:
                raise APIError(400, 'تصویر نامعتبر است.', 'invalid_image')
        if len(set(ids)) != len(ids):
            raise APIError(400, 'یک عکس را چند بار انتخاب نکن.', 'invalid_image')
        self.db.execute('DELETE FROM tw_post_media WHERE post_id=?', (post,))
        self.db.executemany('INSERT INTO tw_post_media(post_id,media_id,position) VALUES(?,?,?)', [(post, item, i) for i, item in enumerate(ids)])

    def _post(self, post_id: str, viewer: str | None = None) -> dict | None:
        row = self.db.execute('''SELECT p.*, a.handle, a.avatar, a.official,
          (SELECT COUNT(*) FROM tw_likes x WHERE x.post_id=p.id) likes,
          (SELECT COUNT(*) FROM tw_reposts x WHERE x.post_id=p.id) reposts,
          (SELECT COUNT(*) FROM tw_comments x WHERE x.post_id=p.id) comments,
          EXISTS(SELECT 1 FROM tw_likes x WHERE x.post_id=p.id AND x.user_id=?) liked,
          EXISTS(SELECT 1 FROM tw_reposts x WHERE x.post_id=p.id AND x.user_id=?) reposted,
          EXISTS(SELECT 1 FROM tw_bookmarks x WHERE x.post_id=p.id AND x.user_id=?) bookmarked
          FROM tw_posts p JOIN tw_accounts a ON a.id=p.author WHERE p.id=?''', (viewer, viewer, viewer, post_id)).fetchone()
        if not row:
            return None
        data = dict(row)
        data['author'] = {'id': row['author'], 'handle': row['handle'], 'avatar': row['avatar'], 'official': bool(row['official'])}
        for key in ('handle', 'avatar', 'official'):
            data.pop(key)
        for key in ('liked', 'reposted', 'bookmarked', 'allow_comments', 'allow_share'):
            data[key] = bool(data[key])
        data['images'] = [r['media_id'] for r in self.db.execute('SELECT media_id FROM tw_post_media WHERE post_id=? ORDER BY position', (post_id,))]
        data['visibility'] = 'public'
        return data

    def post(self, post_id: str, token: str | None = None) -> dict:
        with self.lock:
            post = self._post(_safe_id(post_id), self._session(token))
            if not post:
                raise APIError(404, 'این پست پیدا نشد یا حذف شده است.', 'not_found')
            return post

    def feed(self, token: str | None = None, *, mode='for_you', q='', tag='', author='', offset=0, limit=15) -> dict:
        with self.lock:
            viewer = self._session(token)
            if mode not in ('for_you', 'latest', 'media', 'bookmarks'):
                mode = 'for_you'
            if mode == 'bookmarks' and not viewer:
                raise APIError(401, 'برای دیدن نشان‌شده‌ها وارد حساب توییتر شو.', 'authentication')
            where, params = [], []
            if mode == 'media':
                where.append('EXISTS(SELECT 1 FROM tw_post_media m WHERE m.post_id=p.id)')
            if mode == 'bookmarks':
                where.append('EXISTS(SELECT 1 FROM tw_bookmarks b WHERE b.post_id=p.id AND b.user_id=?)')
                params.append(viewer)
            if tag:
                tag = normalize_tag(str(tag).lstrip('#').strip())
                where.append('EXISTS(SELECT 1 FROM tw_tags t WHERE t.post_id=p.id AND t.tag=?)')
                params.append(tag)
            if author:
                where.append('a.handle=? COLLATE NOCASE')
                params.append(str(author).lstrip('@').strip()[:20])
            if q:
                q = str(q).strip()[:80]
                if q.startswith('#'):
                    where.append('EXISTS(SELECT 1 FROM tw_tags t WHERE t.post_id=p.id AND t.tag LIKE ? ESCAPE "\\")')
                    params.append('%' + self._like(normalize_tag(q[1:])) + '%')
                elif q.startswith('@'):
                    where.append('a.handle LIKE ? ESCAPE "\\"')
                    params.append('%' + self._like(q[1:]) + '%')
                else:
                    where.append('(p.text LIKE ? ESCAPE "\\" OR a.handle LIKE ? ESCAPE "\\")')
                    params.extend(['%' + self._like(q) + '%'] * 2)
            sql = 'SELECT p.id FROM tw_posts p JOIN tw_accounts a ON a.id=p.author'
            if where:
                sql += ' WHERE ' + ' AND '.join(where)
            if mode == 'for_you':
                sql += ' ORDER BY ((SELECT COUNT(*) FROM tw_likes x WHERE x.post_id=p.id)*3+(SELECT COUNT(*) FROM tw_reposts x WHERE x.post_id=p.id)*3+(SELECT COUNT(*) FROM tw_comments x WHERE x.post_id=p.id)*2) DESC, p.created DESC, p.id DESC'
            else:
                sql += ' ORDER BY p.created DESC,p.id DESC'
            try:
                offset, limit = max(0, int(offset)), min(30, max(1, int(limit)))
            except (ValueError, TypeError):
                raise APIError(400, 'صفحهٔ نامعتبر است.', 'invalid_page') from None
            rows = self.db.execute(sql + ' LIMIT ? OFFSET ?', (*params, limit + 1, offset)).fetchall()
            return {'posts': [self._post(r['id'], viewer) for r in rows[:limit]], 'more': len(rows) > limit, 'next': offset + limit if len(rows) > limit else None}

    @staticmethod
    def _like(value: str) -> str:
        return value.replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_')

    def trending(self) -> list[dict]:
        with self.lock:
            rows = self.db.execute('''SELECT t.tag,COUNT(*) n FROM tw_tags t JOIN tw_posts p ON p.id=t.post_id
              GROUP BY t.tag ORDER BY n DESC,MAX(p.created) DESC,t.tag LIMIT 6''').fetchall()
            return [{'tag': row['tag'], 'count': row['n']} for row in rows]

    @staticmethod
    def _bool(data, key, default):
        value = data.get(key, default)
        if not isinstance(value, bool):
            raise APIError(400, 'تنظیم نامعتبر است.', 'invalid_setting')
        return value

    def create_post(self, token: str | None, data: dict) -> dict:
        with self.lock, self.db:
            account = self._require(token)
            self._limit(account, 'publish', 18)
            text = clean_text(data.get('text', ''))
            if profanity(text):
                self._moderation(account, 'post', None)
                self.db.commit()
                raise APIError(422, 'پست شما به‌دلیل فحش یا توهین حذف شد و منتشر نشد. به شما اطلاع داده شد.', 'moderation')
            images = data.get('images', [])
            if not text and not images:
                raise APIError(400, 'متن بنویس یا یک عکس انتخاب کن.', 'empty_post')
            post = _id()
            self.db.execute('INSERT INTO tw_posts(id,author,text,created,allow_comments,allow_share) VALUES(?,?,?,?,?,?)', (post, account, text, now(), int(self._bool(data, 'allow_comments', True)), int(self._bool(data, 'allow_share', True))))
            self._images(post, account, images)
            self._tags(post, text)
            return self._post(post, account)

    def edit_post(self, token: str | None, post: str, data: dict) -> dict:
        post = _safe_id(post)
        with self.lock, self.db:
            account = self._require(token)
            row = self.db.execute('SELECT * FROM tw_posts WHERE id=?', (post,)).fetchone()
            if not row:
                raise APIError(404, 'این پست پیدا نشد یا حذف شده است.', 'not_found')
            if row['author'] != account:
                raise APIError(403, 'فقط نویسنده می‌تواند این پست را ویرایش کند.', 'forbidden')
            text = clean_text(data.get('text', row['text']))
            if profanity(text):
                self._delete(post)
                self._moderation(account, 'post', post)
                self.db.commit()
                raise APIError(422, 'پست شما به‌دلیل فحش یا توهین حذف شد. به شما اطلاع داده شد.', 'moderation')
            if 'images' in data:
                self._images(post, account, data['images'], previous=True)
            if not text and not self.db.execute('SELECT 1 FROM tw_post_media WHERE post_id=?', (post,)).fetchone():
                raise APIError(400, 'پست باید متن یا عکس داشته باشد.', 'empty_post')
            self.db.execute('UPDATE tw_posts SET text=?,edited=?,allow_comments=?,allow_share=? WHERE id=?', (text, now(), int(self._bool(data, 'allow_comments', bool(row['allow_comments']))), int(self._bool(data, 'allow_share', bool(row['allow_share']))), post))
            self._tags(post, text)
            self._cleanup()
            return self._post(post, account)

    def _delete(self, post: str) -> None:
        self.db.execute('DELETE FROM tw_posts WHERE id=?', (post,))
        self.db.execute("DELETE FROM tw_notices WHERE post_id=? AND type<>'moderation'", (post,))
        self._cleanup()

    def delete_post(self, token: str | None, post: str) -> dict:
        post = _safe_id(post)
        with self.lock, self.db:
            account = self._require(token)
            row = self.db.execute('SELECT author FROM tw_posts WHERE id=?', (post,)).fetchone()
            if not row:
                raise APIError(404, 'این پست پیدا نشد یا حذف شده است.', 'not_found')
            if row['author'] != account:
                raise APIError(403, 'فقط نویسنده می‌تواند این پست را حذف کند.', 'forbidden')
            self._delete(post)
            return {'ok': True}

    def _notice(self, account: str, kind: str, actor: str | None = None, post: str | None = None) -> None:
        if actor == account:
            return
        if kind != 'moderation':
            if self.db.execute('SELECT 1 FROM tw_notices WHERE user_id=? AND type=? AND actor=? AND post_id=? AND created>?', (account, kind, actor, post, now() - 60000)).fetchone():
                return
        self.db.execute('INSERT INTO tw_notices(id,user_id,type,actor,post_id,created) VALUES(?,?,?,?,?,?)', (_id(), account, kind, actor, post, now()))

    def _moderation(self, account: str, kind: str, post: str | None) -> None:
        self._notice(account, 'moderation', 'astra', post)
        if self.notify:
            row = self.db.execute('SELECT identity FROM tw_accounts WHERE id=?', (account,)).fetchone()
            if row and row['identity'].startswith('tg:'):
                try:
                    self.notify(row['identity'][3:], kind)
                except Exception:
                    pass

    def reaction(self, token: str | None, post: str, action: str, data: dict) -> dict:
        post = _safe_id(post)
        tables = {'like': ('tw_likes', 'liked', 'like'), 'repost': ('tw_reposts', 'reposted', 'repost'), 'bookmark': ('tw_bookmarks', 'bookmarked', None)}
        if action not in tables:
            raise APIError(404, 'عملیات پیدا نشد.', 'not_found')
        with self.lock, self.db:
            account = self._require(token)
            row = self.db.execute('SELECT author,allow_share FROM tw_posts WHERE id=?', (post,)).fetchone()
            if not row:
                raise APIError(404, 'این پست پیدا نشد یا حذف شده است.', 'not_found')
            table, field, notice = tables[action]
            exists = self.db.execute(f'SELECT 1 FROM {table} WHERE post_id=? AND user_id=?', (post, account)).fetchone()
            active = self._bool(data, 'active', not bool(exists))
            if action == 'repost' and active and not row['allow_share'] and row['author'] != account:
                raise APIError(403, 'نویسنده اشتراک‌گذاری این پست را بسته است.', 'share_disabled')
            if action == 'repost' and active and not row['allow_share']:
                raise APIError(403, 'برای بازنشر ابتدا اشتراک‌گذاری را باز کن.', 'share_disabled')
            if active and not exists:
                self.db.execute(f'INSERT INTO {table}(post_id,user_id) VALUES(?,?)', (post, account))
                if notice:
                    self._notice(row['author'], notice, account, post)
            elif not active and exists:
                self.db.execute(f'DELETE FROM {table} WHERE post_id=? AND user_id=?', (post, account))
                if notice:
                    self.db.execute('DELETE FROM tw_notices WHERE user_id=? AND type=? AND actor=? AND post_id=?', (row['author'], notice, account, post))
            return self._post(post, account)

    def comments(self, post: str, token: str | None = None) -> list[dict]:
        post = _safe_id(post)
        with self.lock:
            if not self.db.execute('SELECT 1 FROM tw_posts WHERE id=?', (post,)).fetchone():
                raise APIError(404, 'این پست پیدا نشد یا حذف شده است.', 'not_found')
            rows = self.db.execute('SELECT c.*,a.handle,a.avatar,a.official FROM tw_comments c JOIN tw_accounts a ON a.id=c.author WHERE c.post_id=? ORDER BY c.created,c.id LIMIT 100', (post,)).fetchall()
            return [{'id': r['id'], 'post_id': r['post_id'], 'text': r['text'], 'created': r['created'], 'author': {'id': r['author'], 'handle': r['handle'], 'avatar': r['avatar'], 'official': bool(r['official'])}} for r in rows]

    def add_comment(self, token: str | None, post: str, data: dict) -> dict:
        post = _safe_id(post)
        with self.lock, self.db:
            account = self._require(token)
            self._limit(account, 'comment', 25)
            row = self.db.execute('SELECT author,allow_comments FROM tw_posts WHERE id=?', (post,)).fetchone()
            if not row:
                raise APIError(404, 'این پست پیدا نشد یا حذف شده است.', 'not_found')
            if not row['allow_comments']:
                raise APIError(403, 'نویسنده کامنت این پست را بسته است.', 'comments_disabled')
            text = clean_text(data.get('text', ''))
            if profanity(text):
                self._moderation(account, 'comment', post)
                self.db.commit()
                raise APIError(422, 'کامنت شما به‌دلیل فحش یا توهین حذف شد و منتشر نشد. به شما اطلاع داده شد.', 'moderation')
            if not text:
                raise APIError(400, 'متن کامنت را بنویس.', 'empty_comment')
            comment = _id()
            self.db.execute('INSERT INTO tw_comments(id,post_id,author,text,created) VALUES(?,?,?,?,?)', (comment, post, account, text, now()))
            self._notice(row['author'], 'comment', account, post)
            return {'comment': next(c for c in self.comments(post, token) if c['id'] == comment), 'post': self._post(post, account)}

    def delete_comment(self, token: str | None, post: str, comment: str) -> dict:
        post, comment = _safe_id(post), _safe_id(comment)
        with self.lock, self.db:
            account = self._require(token)
            row = self.db.execute('SELECT c.author,p.author AS owner FROM tw_comments c JOIN tw_posts p ON p.id=c.post_id WHERE c.id=? AND c.post_id=?', (comment, post)).fetchone()
            if not row:
                raise APIError(404, 'کامنت پیدا نشد.', 'not_found')
            if account not in (row['author'], row['owner']):
                raise APIError(403, 'فقط نویسندهٔ کامنت یا پست می‌تواند آن را حذف کند.', 'forbidden')
            self.db.execute('DELETE FROM tw_comments WHERE id=?', (comment,))
            self.db.execute("DELETE FROM tw_notices WHERE post_id=? AND actor=? AND type='comment'", (post, row['author']))
            return self._post(post, account)

    def notifications(self, token: str | None) -> list[dict]:
        with self.lock:
            account = self._require(token)
            rows = self.db.execute('SELECT * FROM tw_notices WHERE user_id=? ORDER BY created DESC LIMIT 75', (account,)).fetchall()
            return [{'id': r['id'], 'type': r['type'], 'actor': self._account(r['actor']) if r['actor'] else None, 'post_id': r['post_id'], 'created': r['created'], 'read': bool(r['read'])} for r in rows]

    def read_notifications(self, token: str | None) -> dict:
        with self.lock, self.db:
            account = self._require(token)
            self.db.execute('UPDATE tw_notices SET read=1 WHERE user_id=?', (account,))
            return {'ok': True}


class TwitterAPI:
    def __init__(self, store: TwitterStore) -> None:
        self.store = store

    def dispatch(self, method: str, path: str, data=None, token: str | None = None, query=None):
        data = data if isinstance(data, dict) else {}
        query = query or {}
        path = path.strip('/')
        parts = path.split('/') if path else []
        try:
            if method == 'GET' and path == 'health':
                return 200, {'ok': True, 'service': 'twitter'}, {}
            if method == 'POST' and path == 'session':
                return 200, self.store.session(token, str(data.get('init_data') or '')), {}
            if method == 'DELETE' and path == 'session':
                return 200, self.store.logout(token), {}
            if method == 'GET' and path == 'feed':
                return 200, self.store.feed(token, mode=query.get('mode', 'for_you'), q=query.get('q', ''), tag=query.get('tag', ''), author=query.get('author', ''), offset=query.get('offset', 0), limit=query.get('limit', 15)), {}
            if method == 'GET' and path == 'trending':
                return 200, {'tags': self.store.trending()}, {}
            if method == 'GET' and len(parts) == 2 and parts[0] == 'profile':
                return 200, self.store.profile(parts[1], token), {}
            if method == 'PATCH' and path == 'profile':
                return 200, self.store.update_profile(token, data), {}
            if method == 'GET' and len(parts) == 2 and parts[0] == 'media':
                mime, raw = self.store.media(parts[1])
                return 200, raw, {'Content-Type': mime, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff'}
            if method == 'POST' and path == 'posts':
                return 201, self.store.create_post(token, data), {}
            if len(parts) >= 2 and parts[0] == 'posts':
                post = parts[1]
                if len(parts) == 2:
                    if method == 'GET':
                        return 200, self.store.post(post, token), {}
                    if method == 'PATCH':
                        return 200, self.store.edit_post(token, post, data), {}
                    if method == 'DELETE':
                        return 200, self.store.delete_post(token, post), {}
                if len(parts) == 3 and parts[2] in ('like', 'repost', 'bookmark') and method == 'POST':
                    return 200, self.store.reaction(token, post, parts[2], data), {}
                if len(parts) == 3 and parts[2] == 'comments':
                    if method == 'GET':
                        return 200, {'comments': self.store.comments(post, token)}, {}
                    if method == 'POST':
                        return 201, self.store.add_comment(token, post, data), {}
                if len(parts) == 4 and parts[2] == 'comments' and method == 'DELETE':
                    return 200, self.store.delete_comment(token, post, parts[3]), {}
            if method == 'GET' and path == 'notifications':
                return 200, {'notifications': self.store.notifications(token)}, {}
            if method == 'POST' and path == 'notifications/read':
                return 200, self.store.read_notifications(token), {}
            raise APIError(404, 'مسیر پیدا نشد.', 'not_found')
        except APIError as exc:
            return exc.status, {'error': exc.message, 'code': exc.code}, {}

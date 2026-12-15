"""پیام‌رسانِ آسترا — پلِ ربات و مینی‌اپ.

پیام‌رسان داخلِ مینی‌اپ (Telegram Web App) اجرا می‌شود و پیام‌ها از
طریقِ یک رله‌ی عمومیِ آزاد (PubNub) رد و بدل می‌شوند؛ پس هیچ سرورِ
جداگانه‌ای لازم نیست. این ماژول کارش این است که:

    ۱. از منوی ربات، مینی‌اپ را با لینکِ دعوتِ درست باز کند
       (`?mx=<code>` تا گفتگو خودکار باز شود).
    ۲. یک «گفتگوی آزمایشی» بسازد و کدش را به کاربر بدهد.
    ۳. اگر خواست، لینکِ دعوت را در تلگرام به اشتراک بگذارد
       (`t.me/<bot>?startapp=mx_<code>`).
"""
from __future__ import annotations

import secrets

from .. import config
from ..core.context import Context
from ..core.keyboards import btn, kb
from ..core.router import command, route
from ..core.utils import SEPARATOR
from .common import guarded, header, tip

# حروفی که در کدِ گفتگو استفاده می‌شوند (بدونِ حرف‌های شبیه‌به‌هم)
_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"


def _new_code(length: int = 8) -> str:
    """ساختِ کدِ تصادفیِ امن برای گفتگو."""
    return "".join(secrets.choice(_ALPHABET) for _ in range(length))


def _app_url(code: str = "") -> str:
    """آدرسِ اپِ مستقلِ پیام‌رسان؛ با کد، گفتگو خودکار باز می‌شود."""
    base = config.CHAT_URL or ((config.APP_URL or "").rstrip("/") + "/chat.html")
    return f"{base}?mx={code}" if code else base


def _deep_link(ctx: Context, code: str) -> str:
    """لینکِ دعوتِ تلگرامی: با زدنِ آن، مینی‌اپ با کدِ گفتگو باز می‌شود."""
    username = ""
    try:
        username = (ctx.db.get_setting("bot_username", "") or "").lstrip("@")
    except Exception:
        username = ""
    username = username or (config.BOT_USERNAME or "").lstrip("@")
    if not username:
        return _app_url(code)
    return f"https://t.me/{username}?startapp=mx_{code}"


def _share_url(text: str, url: str) -> str:
    """لینکِ «اشتراک‌گذاری در تلگرام» (share sheet رسمیِ تلگرام)."""
    from urllib.parse import quote
    return f"https://t.me/share/url?url={quote(url, safe='')}&text={quote(text, safe='')}"


def _twitter_url() -> str:
    from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
    url = urlsplit(_app_url())
    query = dict(parse_qsl(url.query, keep_blank_values=True))
    query['view'] = 'twitter'
    return urlunsplit((url.scheme, url.netloc, url.path, urlencode(query), url.fragment))


# --------------------------------------------------------------------------- #
# باز کردنِ پیام‌رسان
# --------------------------------------------------------------------------- #
@route("chat:open")
@command("/messenger", "/پیام‌رسان", "/pm")
@guarded("chat.open")
def open_chat(ctx: Context) -> None:
    """نمایشِ دکمه‌ی بازکردنِ پیام‌رسان."""
    if not config.APP_URL:
        ctx.answer("پیام‌رسان هنوز تنظیم نشده است.")
        return

    if getattr(ctx.client, "platform", "rubika") != "telegram":
        ctx.answer(
            header("پیام‌رسانِ آسترا",
                   "این بخش مخصوصِ تلگرام است.\n"
                   f"{SEPARATOR}\n"
                   "آدرسِ مینی‌اپ روی وب:\n"
                   f"{config.APP_URL}"),
            kb().row(btn("منوی اصلی", "nav:home")).build(),
        )
        return

    ctx.answer(
        header("پیام‌رسانِ آسترا",
               "گفتگوی مستقیم و امن، همین‌جا داخلِ مینی‌اپ.\n"
               f"{SEPARATOR}\n"
               "▫️ بدونِ شماره و ثبت‌نام؛ فقط یک نام\n"
               "▫️ هر گفتگو یک کدِ اختصاصی دارد\n"
               "▫️ پیام‌ها لحظه‌ای رد و بدل می‌شوند\n"
               "▫️ لحظه‌ی ارسال و خوانده‌شدن را می‌بینی\n"
               "▫️ نشانگرِ «در حال نوشتن»\n"
               f"{SEPARATOR}\n"
               + tip("روی دکمه‌ی زیر بزن تا باز شود.")),
        kb().row({"id": "chat:launch", "type": "WebApp",
                  "button_text": "باز کردنِ پیام‌رسان", "url": _app_url()})
             .row(btn("ساختنِ گفتگوی تازه", "chat:new"),
                  btn("منوی اصلی", "nav:home")).build(),
    )


def messenger_only_guard(ctx: Context) -> bool:
    """در حالتِ «فقط پیام‌رسان» جلوی هر چیزِ دیگری را می‌گیرد.

    خروجی True یعنی این پیام رسیدگی شد و مسیریابیِ عادی نباید ادامه پیدا کند.
    """
    if not getattr(config, "MESSENGER_ONLY", False) or not ctx.is_private:
        return False
    update = ctx.update
    if update.web_app_data:
        return False                       # داده‌ی مینی‌اپ → مسیر خودش
    if update.kind == "callback":
        bid = (update.button_id or "")
        if bid.startswith(("chat:", "twitter:", "nav:", "app:")) or bid in ("start",):
            return False                   # دکمه‌های مجاز → مسیر خودشان
        open_chat(ctx)                     # بقیه‌ی دکمه‌ها → پیام‌رسان
        return True
    if update.kind == "system":
        return False
    if ctx.text.startswith("/"):
        name = ctx.text.split()[0].split("@")[0].lower()
        if name in ("/start", "/messenger", "/pm", "/پیام‌رسان", "/شروع", "/twitter", "/توییتر", "/تویتر"):
            return False
        open_chat(ctx)
        return True
    open_chat(ctx)                         # هر متنِ دیگری → پیام‌رسان
    return True


@route("twitter:open")
@command("/twitter", "/توییتر", "/تویتر")
@guarded("twitter.open")
def open_twitter(ctx: Context) -> None:
    """Open the public Twitter section inside the standalone messenger."""
    if not config.APP_URL:
        ctx.answer("توییتر هنوز تنظیم نشده است.")
        return
    url = _twitter_url()
    if getattr(ctx.client, "platform", "rubika") != "telegram":
        ctx.answer(header("توییتر آسترا", f"پست‌های عمومی، عکس، کامنت و لایک.\n{url}"),
                   kb().row(btn("منوی اصلی", "nav:home")).build())
        return
    ctx.answer(header("توییتر آسترا", "پست‌های عمومی، عکس، لایک، کامنت و اشتراک‌گذاری.\nحساب توییتر از پیام‌رسان جداست."),
               kb().row({"id": "twitter:open", "type": "WebApp", "button_text": "باز کردن توییتر", "url": url})
                  .row(btn("منوی اصلی", "nav:home")).build())


@route("chat:launch")
@guarded("chat.launch")
def launch_chat(ctx: Context) -> None:
    """(برای وقتی که WebApp به‌صورتِ دکمه‌ی معمولی باز شود.)"""
    open_chat(ctx)


@route("chat:new")
@guarded("chat.new")
def new_chat(ctx: Context) -> None:
    """ساختِ گفتگوی تازه + کد و لینکِ دعوت."""
    code = _new_code()
    if not config.APP_URL:
        ctx.answer("آدرسِ مینی‌اپ تنظیم نشده است.")
        return

    link = _deep_link(ctx, code)
    is_tg = getattr(ctx.client, "platform", "rubika") == "telegram"

    keyboard = kb()
    if is_tg:
        keyboard.row({"id": "chat:go", "type": "WebApp",
                      "button_text": "ورود به گفتگو", "url": _app_url(code)})
    keyboard.row({"id": "chat:share", "type": "Simple",
                  "button_text": "اشتراکِ لینکِ دعوت"})
    keyboard.row(btn("باز کردنِ پیام‌رسان", "chat:open"),
                 btn("منوی اصلی", "nav:home"))

    ctx.answer(
        header("گفتگوی تازه ساخته شد",
               "این کد، کلیدِ گفتگوست:\n"
               f"{SEPARATOR}\n"
               f"{code}\n"
               f"{SEPARATOR}\n"
               "لینکِ دعوت:\n"
               f"{link}\n"
               f"{SEPARATOR}\n"
               + tip("کد را فقط با کسانی به اشتراک بگذار که می‌خواهی عضو شوند.")),
        keyboard.build(),
    )
    try:
        ctx.db.set_setting(f"chat:last:{ctx.sender_id}", code)
        ctx.db.set_setting(f"chat:code:{code}", str(ctx.sender_id))
    except Exception:
        pass


@route("chat:share")
@guarded("chat.share")
def share_chat(ctx: Context) -> None:
    """لینکِ اشتراک‌گذاریِ گفتگوی آخر."""
    code = ""
    try:
        code = ctx.db.get_setting(f"chat:last:{ctx.sender_id}", "")
    except Exception:
        code = ""
    if not code:
        new_chat(ctx)
        return
    link = _deep_link(ctx, code)
    share = _share_url("بیا در پیام‌رسانِ آسترا گفتگو کنیم", link)
    ctx.answer(
        header("لینکِ دعوتِ گفتگو",
               f"کدِ گفتگو: {code}\n"
               f"{SEPARATOR}\n"
               f"{link}\n"
               f"{SEPARATOR}\n"
               + tip("با دکمه‌ی زیر می‌توانی لینک را برای دوستت بفرستی.")),
        kb().row({"id": "chat:sharelink", "type": "Link",
                  "button_text": "فرستادن با تلگرام", "link_url": share})
             .row(btn("ساختنِ گفتگوی تازه", "chat:new"),
                  btn("منوی اصلی", "nav:home")).build(),
    )


@route("chat:sharelink")
@guarded("chat.sharelink")
def share_link(ctx: Context) -> None:
    share_chat(ctx)

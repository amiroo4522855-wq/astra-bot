#!/usr/bin/env python3
"""سوئیچِ رباتِ فعال به یک توکنِ تازه — یک‌جا و بدون قطعی.

استفاده:
    python scripts/switch_bot.py 1234567890:AAH...        # فقط بررسی (dry-run)
    python scripts/switch_bot.py 1234567890:AAH... --go   # اجرای کامل

چه‌کار می‌کند (به همین ترتیب):
    ۱. توکن را اعتبارسنجی می‌کند (قالب + getMe واقعی).
    ۲. اجرای ۲۴ساعته‌ی قبلی را لغو می‌کند (تا poll قدیمی ول شود).
    ۳. secret `TELEGRAM_BOT_TOKEN` را در گیت‌هاب عوض می‌کند (رمزنگاری‌شده).
    ۴. دکمه‌ی منوی رباتِ تازه را روی اپِ پیام‌رسان می‌گذارد + دستورها را ثبت می‌کند.
    ۵. اجرای ۲۴ساعته را با توکنِ تازه روشن می‌کند.
    ۶. تأیید می‌کند که رباتِ تازه واقعاً در حال poll است.

توکن هیچ‌وقت در گیت نوشته یا چاپ نمی‌شود.
"""
from __future__ import annotations

import base64
import json
import os
import re
import subprocess
import sys
import time
import urllib.request

REPO = "amiroo4522855-wq/astra-bot"
WORKFLOW = "astra-24x7.yml"
APP_URL = "https://amiroo4522855-wq.github.io/astra-bot/chat.html"
MENU_TEXT = "پیام‌رسان"
COMMANDS = [
    ("start", "🏠 شروع و منوی اصلی"), ("app", "✨ باز کردن مینی‌اپ آسترا"),
    ("help", "ℹ️ راهنما و پشتیبانی"), ("chat", "💬 چت هوشمند"),
    ("messenger", "✉️ پیام‌رسان آسترا — گفتگوی لحظه‌ای"),
    ("food", "🍲 آشپزی ایرانی"), ("msg", "✍️ پیام‌ساز"),
    ("sticker", "🎨 استیکر‌ساز"), ("dooz", "❌⭕️ بازی دوز"),
    ("anon", "🕵️ چت ناشناس امن"), ("stop", "🚪 بستن چت ناشناس"),
    ("vip", "💎 عضویت ویژه"), ("me", "👤 حساب من"), ("panel", "👑 پنل مدیریت"),
]
TOKEN_RE = re.compile(r"^\d{6,12}:[A-Za-z0-9_-]{30,}$")


def tg(token: str, method: str, body: dict | None = None) -> dict:
    url = f"https://api.telegram.org/bot{token}/{method}"
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(
        url, data=data, headers={"Content-Type": "application/json"} if data else {})
    try:
        with urllib.request.urlopen(req, timeout=25) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:                # 409 و مانندِ آن
        return json.loads(e.read().decode())


def gh(path: str, method: str = "GET", body: dict | None = None, raw: bool = False):
    gh_token = (os.environ.get("GH_TOKEN") or "").strip()
    if not gh_token:
        raise SystemExit("GH_TOKEN لازم است (یک بار: export GH_TOKEN=ghp_…)")
    url = f"https://api.github.com{path}"
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={
        "Authorization": f"token {gh_token}",
        "Accept": "application/vnd.github+json",
        "Content-Type": "application/json",
    })
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            out = r.read().decode() or "{}"
            return out if raw else json.loads(out)
    except urllib.error.HTTPError as e:
        raise SystemExit(f"GitHub {e.code}: {e.read().decode()[:200]}")


def seal(public_key_b64: str, text: str) -> str:
    """رمزنگاریِ مقدارِ secret برای GitHub (libsodium sealed box)."""
    from nacl import encoding, public
    pub = public.PublicKey(public_key_b64.encode(), encoding.Base64Encoder())
    box = public.SealedBox(pub)
    return base64.b64encode(box.encrypt(text.encode())).decode()


def main() -> None:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    go = "--go" in sys.argv
    if not args:
        raise SystemExit("توکن را بده: python scripts/switch_bot.py <token> [--go]")
    token = args[0].strip()
    if not TOKEN_RE.match(token):
        raise SystemExit("قالبِ توکن درست نیست (باید شکلِ 1234567890:AAH… باشد).")
    if token.startswith("ghp_") or token.startswith("github_pat_"):
        raise SystemExit("این توکنِ گیت‌هاب است، نه توکنِ رباتِ تلگرام.")

    me = tg(token, "getMe")
    if not me.get("ok"):
        raise SystemExit(f"توکن معتبر نیست: {me.get('description')}")
    bot = me["result"]
    print(f"۱) ربات: {bot.get('first_name')} — @{bot.get('username')} ✅")

    if not go:
        print("   (حالتِ بررسی — برای اجرا --go را اضافه کن)")
        print("   مراحلِ اجرا: لغوِ اجرای قبلی → عوض‌کردنِ secret → "
              "دکمه‌ی منو → روشن‌کردنِ اجرای تازه → تأییدِ poll")
        return

    runs = gh(f"/repos/{REPO}/actions/workflows/{WORKFLOW}/runs?per_page=10")
    for r in runs.get("workflow_runs", []):
        if r["status"] in ("in_progress", "queued", "pending"):
            gh(f"/repos/{REPO}/actions/runs/{r['id']}/cancel", "POST",
               {}, raw=True)
            print(f"۲) اجرای قبلی لغو شد: {r['id']}")
            break
    time.sleep(3)

    pk = gh(f"/repos/{REPO}/actions/secrets/public-key")
    secret = seal(pk["key"], token)
    gh(f"/repos/{REPO}/actions/secrets/TELEGRAM_BOT_TOKEN", "PUT",
       {"encrypted_value": secret, "key_id": pk["key_id"]})
    print("۳) secret عوض شد ✅")

    menu = tg(token, "setChatMenuButton", {"menu_button": {
        "type": "web_app", "text": MENU_TEXT, "web_app": {"url": APP_URL}}})
    print("۴) دکمه‌ی منو:", "✅" if menu.get("ok") else menu.get("description"))
    cmds = tg(token, "setMyCommands", {"commands": [
        {"command": c, "description": d} for c, d in COMMANDS]})
    print("   دستورها:", "✅" if cmds.get("ok") else cmds.get("description"))
    tg(token, "deleteWebhook", {"drop_pending_updates": False})

    gh(f"/repos/{REPO}/actions/workflows/{WORKFLOW}/dispatches", "POST",
       {"ref": "main"}, raw=True)
    print("۵) اجرای تازه روشن شد ✅")

    for _ in range(12):
        time.sleep(10)
        probe = tg(token, "getUpdates", {"timeout": 2, "limit": 1})
        if probe.get("ok"):
            print("۶) هنوز poll نکرده؛ صبر…")
            continue
        if "409" in json.dumps(probe):
            print("۶) رباتِ تازه در حال poll است ✅ (اجرای ۲۴ساعته فعال)")
            return
        print("   پاسخِ نامنتظر:", probe.get("description"))
    print("۶) بعد از ۲ دقیقه هنوز poll را ندیدم — لاگِ اجرا را ببین.")
    print(f"   https://github.com/{REPO}/actions/workflows/{WORKFLOW}")


if __name__ == "__main__":
    main()

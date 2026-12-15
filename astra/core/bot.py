"""هسته‌ی اجرایی ربات: دریافت آپدیت‌ها و توزیع آن‌ها بین handlerها."""
from __future__ import annotations

import signal
import time
import traceback
from concurrent.futures import ThreadPoolExecutor
from typing import Any

from .. import config, handlers  # noqa: F401  (import برای ثبت مسیرها)
from .client import RubikaClient, RubikaError
from .factory import create_client, resolve_platform
from .context import Context, parse_update
from .db import DB, Database
from .router import handle


class AstraBot:
    """مدیر اصلی ربات: polling یا webhook، با پردازش موازی و امن."""

    def __init__(self, token: str | None = None, db: Database | None = None,
                 client: RubikaClient | None = None,
                 platform: str | None = None) -> None:
        self.db = db or DB
        self.platform = resolve_platform(platform, token) if client is None else \
            getattr(client, "platform", "rubika")
        self.client = client or create_client(self.platform, token)
        # آفست هر پلتفرم جداگانه ذخیره می‌شود (تلگرام عددی است، روبیکا رشته‌ای)
        self.offset_key = f"offset_id:{self.platform}"
        self.offset: str = self.db.get_setting(self.offset_key, "")
        self.running = True
        self.processed = 0
        self._pool = ThreadPoolExecutor(max_workers=config.WORKERS,
                                        thread_name_prefix="astra")

    # ------------------------------------------------------------------ #
    # پردازش
    # ------------------------------------------------------------------ #
    def process(self, raw: dict) -> None:
        """پردازش یک آپدیت خام (از polling یا webhook)."""
        try:
            update = parse_update(raw)
            if not update or not update.chat_id:
                return
            # در تلگرام باید به کلیک پاسخ داده شود تا حالتِ بارگذاری قطع شود
            if update.callback_query_id and hasattr(self.client, "answer_callback_query"):
                try:
                    self.client.answer_callback_query(update.callback_query_id)
                except Exception:
                    pass
            ctx = Context(self.client, self.db, update)
            preview = update.button_id or (update.text or "(رسانه)").replace("\n", " ")[:48]
            print(f"📩 {update.chat_type} | {str(update.sender_id)[:8]}… | {preview}",
                  flush=True)
            handle(ctx)
            self.processed += 1
        except Exception:                                   # هیچ آپدیتی نباید ربات را ببندد
            self.db.log("ERROR", "bot.process", traceback.format_exc()[-800:])

    def _safe_process(self, raw: dict) -> None:
        try:
            self._pool.submit(self.process, raw)
        except RuntimeError:                                # اگر pool بسته شده بود
            self.process(raw)

    # ------------------------------------------------------------------ #
    # Polling
    # ------------------------------------------------------------------ #
    def _next_offset(self, raw: dict) -> str:
        """استخراج شناسه‌ی بعدی برای ادامه‌ی دریافت آپدیت‌ها."""
        if self.platform == "telegram" and raw.get("update_id") is not None:
            return str(int(raw["update_id"]) + 1)      # آفست تلگرام = آخرین + ۱
        for key in ("update_id", "start_id", "offset_id", "id"):
            value = raw.get(key)
            if value:
                return str(value)
        update = (raw.get("update") or {}) if isinstance(raw, dict) else {}
        message = update.get("new_message") or {}
        return str(message.get("message_id") or update.get("message_id") or "")

    def poll_once(self) -> int:
        """یک دور دریافت و پردازش آپدیت‌ها."""
        try:
            updates = self.client.get_updates(offset_id=self.offset or None)
        except RubikaError as exc:
            self.db.log("ERROR", "getUpdates", str(exc))
            raise
        if not updates:
            return 0
        for raw in updates:
            self._safe_process(raw)
            next_offset = self._next_offset(raw)
            if next_offset:
                self.offset = next_offset
        self.db.set_setting(self.offset_key, str(self.offset))
        return len(updates)

    def _start_publisher(self) -> None:
        """هر چند دقیقه قیمت‌های کانال را برای مینی‌اپ منتشر می‌کند."""
        import threading, time as _time

        def worker() -> None:
            while True:
                _time.sleep(300)
                try:
                    from ..services import publisher
                    publisher.publish()
                except Exception:                       # هرگز نباید ربات را متوقف کند
                    pass

        threading.Thread(target=worker, daemon=True).start()

    def _send_pending_broadcast(self) -> None:
        """ارسالِ پیام همگانیِ در انتظار (فقط یک بار)."""
        try:
            from ..services import broadcast
            broadcast.run(self.db, self.client, log=print)
        except Exception as exc:                      # هرگز نباید ربات را متوقف کند
            self.db.log("ERROR", "broadcast", str(exc))

    def run(self) -> int:
        """حلقه‌ی اصلی (Long Polling)."""
        self._install_signals()
        if not self.bootstrap():
            self.shutdown()
            return 1
        self._start_publisher()          # انتشار دوره‌ای قیمت‌ها برای مینی‌اپ
        self._send_pending_broadcast()   # پیام همگانیِ یک‌باره (در صورت وجود)
        failures = 0
        result = 0
        while self.running:
            try:
                count = self.poll_once()
                failures = 0
                time.sleep(0.3 if count else config.POLL_INTERVAL)
            except KeyboardInterrupt:
                break
            except Exception as exc:                        # خطای غیرمنتظره در حلقه
                failures += 1
                self.db.log("ERROR", "bot.run", f"{type(exc).__name__}: {exc}")
                print(f"⚠️ دریافت پیام ناموفق بود: {exc}", flush=True)
                code = exc.payload.get('error_code') if isinstance(exc, RubikaError) and isinstance(exc.payload, dict) else None
                if (self.platform == 'telegram' and code in (401, 403, 409)) or failures >= 5:
                    result = 1
                    break
                time.sleep(min(30, config.POLL_INTERVAL * (2 ** min(failures - 1, 5))))
        self.shutdown()
        return result

    # ------------------------------------------------------------------ #
    # راه‌اندازی و پایان
    # ------------------------------------------------------------------ #
    def bootstrap(self) -> bool:
        """بررسی اتصال و ثبت دستورات (در صورت امکان)."""
        label = "تلگرام 🤖" if self.platform == "telegram" else "روبیکا ✨"
        if config.PLATFORM == "auto" and config.BOT_TOKEN and config.TELEGRAM_BOT_TOKEN:
            print("⚠️  هر دو توکن تنظیم شده‌اند؛ پیش‌فرض = روبیکا.\n"
                  "   برای تلگرام: python main.py --platform telegram")
        try:
            info = self.client.get_me()
            bot = info.get("bot") or info
            name = bot.get("name") or config.BOT_NAME
            username = bot.get("username") or config.BOT_USERNAME
            print(f"✨ {name} (@{username}) روی {label} آماده است — Ctrl+C برای توقف")
            if username:
                self.db.set_setting("bot_username", str(username))
        except RubikaError as exc:
            print(f"⚠️ خطا در اتصال به {label}: {exc}\n"
                  "   توکن را در تنظیمات امن محیط اجرا بررسی کن.")
            return False
        try:
            if getattr(config, "MESSENGER_ONLY", False):
                # حالتِ «فقط پیام‌رسان»: پیام‌رسان و ورود مستقیم به توییتر
                self.client.set_commands([
                    {"command": "start", "description": "پیام‌رسان آسترا"},
                    {"command": "twitter", "description": "توییتر آسترا"},
                ])
            else:
                self.client.set_commands([
                    {"command": "start", "description": "🏠 شروع و منوی اصلی"},
                    {"command": "app", "description": "✨ باز کردن مینی‌اپ آسترا"},
                    {"command": "help", "description": "ℹ️ راهنما و پشتیبانی"},
                    {"command": "chat", "description": "💬 چت هوشمند — هرچه می‌خواهی بپرس"},
                    {"command": "messenger", "description": "✉️ پیام‌رسان آسترا — گفتگوی لحظه‌ای"},
                    {"command": "twitter", "description": "توییتر آسترا — پست‌های عمومی"},
                    {"command": "food", "description": "🍲 آشپزی ایرانی — ۱۰۰ غذا"},
                    {"command": "msg", "description": "✍️ پیام‌ساز — تبریک، تسلیت، عاشقانه…"},
                    {"command": "sticker", "description": "🎨 استیکر‌ساز — متن یا عکس"},
                    {"command": "dooz", "description": "❌⭕️ بازی دوز با آسترا"},
                    {"command": "anon", "description": "🕵️ چت ناشناس امن"},
                    {"command": "stop", "description": "🚪 بستن چت ناشناس"},
                    {"command": "vip", "description": "💎 عضویت ویژه"},
                    {"command": "me", "description": "👤 حساب و امتیازهای من"},
                    {"command": "panel", "description": "👑 پنل مدیریت"},
                ])
        except RubikaError:
            pass
        if self.platform == "telegram" and config.APP_URL:
            try:
                self.client.set_menu_button(config.CHAT_URL, config.MINIAPP_TEXT)
                print("✨ دکمه‌ی مینی‌اپ به منوی تلگرام اضافه شد")
            except Exception as exc:                        # دکمه اختیاری است
                self.db.log("ERROR", "setChatMenuButton", str(exc))
        return True

    def set_webhook(self, url: str) -> str:
        """تنظیم آدرس دریافت آپدیت‌ها (Webhook)."""
        result = self.client.update_bot_endpoint(url)
        self.db.set_setting("webhook_url", url)
        return str(result)

    def _install_signals(self) -> None:
        def handler(signum, _frame):                        # توقفِ تمیز
            self.running = False
        for sig in (signal.SIGINT, signal.SIGTERM):
            try:
                signal.signal(sig, handler)
            except (ValueError, OSError):
                pass

    def shutdown(self) -> None:
        self.running = False
        self._pool.shutdown(wait=True)
        print("\n👋 آسترا خاموش شد.")

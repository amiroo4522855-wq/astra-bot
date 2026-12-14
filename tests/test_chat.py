"""تست‌های پیام‌رسانِ آسترا (سمتِ ربات).

این تست‌ها مطمئن می‌شوند که:
  • مسیرهای پیام‌رسان در ربات ثبت شده‌اند (بن‌بست ندارد)
  • کدِ گفتگو امن و کوتاه ساخته می‌شود
  • لینکِ دعوت درست ساخته می‌شود (‎startapp=mx_<code>‎)
  • مینی‌اپ پیام‌رسان را واقعاً در خود دارد و ترنسپورتش سالم است
"""
from __future__ import annotations

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HTML = (ROOT / "docs" / "index.html").read_text(encoding="utf-8")
SCRIPT = re.findall(r"<script>(.*?)</script>", HTML, re.S)[0]

from astra import config  # noqa: E402
from astra.core.router import CALLBACK_ROUTES  # noqa: E402
from astra.handlers import chat as chat_handler  # noqa: E402


class TestChatRoutes(unittest.TestCase):
    def test_routes_registered(self):
        for cb in ("chat:open", "chat:new", "chat:share",
                   "chat:launch", "chat:sharelink"):
            self.assertIn(cb, CALLBACK_ROUTES, f"مسیر {cb} ثبت نشده")

    def test_menu_has_messenger(self):
        from astra.core.keyboards import main_menu
        menu = main_menu()
        total = sum(len(r["buttons"]) for r in menu["rows"])
        self.assertEqual(total, 13)
        found = any(b["id"] == "chat:open"
                    for r in menu["rows"] for b in r["buttons"])
        self.assertTrue(found, "دکمه‌ی پیام‌رسان در منو نیست")


class TestChatCodes(unittest.TestCase):
    def test_code_shape(self):
        for _ in range(30):
            code = chat_handler._new_code()
            self.assertEqual(len(code), 8)
            self.assertTrue(code.isalnum())
            self.assertRegex(code, r"^[a-z2-9]+$")

    def test_codes_are_unique(self):
        codes = {chat_handler._new_code() for _ in range(200)}
        self.assertGreater(len(codes), 190)

    def test_app_url_with_code(self):
        url = chat_handler._app_url("abcd1234")
        self.assertTrue(url.startswith(config.APP_URL.rstrip("/")))
        self.assertIn("?mx=abcd1234", url)


class TestChatMiniApp(unittest.TestCase):
    """مینی‌اپ: پیام‌رسان وصل است و ترنسپورتش درست است."""

    def test_messenger_mounted(self):
        self.assertIn('id="mx"', HTML)
        self.assertIn('id="mxCard"', HTML)
        self.assertIn('id="mxMeBtn"', HTML)
        for fn in ("function mxOpen(", "function mxClose(", "function mxEnter(",
                   "function mxSendText(", "function mxOpenSheet(",
                   "function mxCreateGo(", "function mxHandle("):
            self.assertIn(fn, SCRIPT, f"{fn} یافت نشد")

    def test_messenger_in_tools_and_rail(self):
        self.assertIn("{k:'chat'", SCRIPT)
        self.assertIn("'chat'", SCRIPT)
        self.assertIn("['chat','پیام‌رسان'", SCRIPT)

    def test_transport_is_parsed_safely(self):
        """پاسخِ subscribe گاهی JSONP می‌شود؛ باید پاک‌سازی شود."""
        self.assertIn("ps.pndsn.com", SCRIPT)
        self.assertIn("txt.indexOf('(')+1", SCRIPT)
        self.assertIn("JSON.parse(txt)", SCRIPT)

    def test_timetoken_goes_in_query_not_path(self):
        """اگر timetoken در مسیر باشد PubNub پاسخ را JSONP می‌کند."""
        self.assertIn("'&timetoken='+tt", SCRIPT)

    def test_fallback_transport_exists(self):
        self.assertIn("ntfy.sh", SCRIPT)
        self.assertIn("function mxNetFail(", SCRIPT)
        self.assertIn("function mxPollChat(", SCRIPT)

    def test_no_innerhtml_with_raw_message(self):
        """متنِ پیامِ دیگران هرگز نباید خام در HTML تزریق شود."""
        self.assertIn("function mxEsc(", SCRIPT)
        # هر جا که پیام‌ها رندر می‌شوند باید از mxEsc عبور کنند
        render = SCRIPT[SCRIPT.index("function mxRenderMsgs("):]
        render = render[:render.index("function mxRenderMe(")]
        self.assertIn("mxEsc(m.t)", render)
        self.assertNotIn("'+m.t+'", render)

    def test_join_by_code_or_link_exists(self):
        """کاربر باید بتواند با کدِ خالی یا لینکِ دعوت وارد گفتگو شود."""
        self.assertIn("function mxCodeFrom(", SCRIPT)
        self.assertIn("function mxJoinGo(", SCRIPT)
        self.assertIn('id="mxJoinCode"', HTML)
        self.assertIn('id="mxJoinGo"', HTML)
        # پارسِ لینکِ دعوت (?mx= و startapp=mx_)
        self.assertIn("[?&]mx=([A-Za-z0-9]+)", SCRIPT)
        self.assertIn("mx_([A-Za-z0-9]+)", SCRIPT)

    def test_read_receipt_is_delayed_not_dropped(self):
        self.assertIn("MX.ackT=setTimeout", SCRIPT)
        self.assertIn("MX.ackTs", SCRIPT)


if __name__ == "__main__":
    unittest.main()

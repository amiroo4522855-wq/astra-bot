"""تست‌های پیام‌رسان آسترا.

دو بخش دارد:
  • سمتِ ربات (مسیرها، ساختِ کد، لینکِ دعوت، دکمه‌های منو)
  • اپِ مستقلِ پیام‌رسان (docs/chat.html) — کامل و بدونِ وابستگی به جعبه‌ابزار
"""
from __future__ import annotations

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CHAT_HTML = (ROOT / "docs" / "chat.html").read_text(encoding="utf-8")
CHAT_JS = re.findall(r"<script>(.*?)</script>", CHAT_HTML, re.S)[-1]
TOOLS_HTML = (ROOT / "docs" / "index.html").read_text(encoding="utf-8")

from astra import config  # noqa: E402
from astra.core.router import CALLBACK_ROUTES  # noqa: E402
from astra.handlers import chat as chat_handler  # noqa: E402


class TestChatRoutes(unittest.TestCase):
    def test_routes_registered(self):
        for cb in ("chat:open", "chat:new", "chat:share",
                   "chat:launch", "chat:sharelink"):
            self.assertIn(cb, CALLBACK_ROUTES, f"مسیر {cb} ثبت نشده")

    def test_menu_is_messenger_only(self):
        """در حالتِ «فقط پیام‌رسان» منو تنها یک دکمه دارد."""
        from astra import config
        from astra.core.keyboards import main_menu
        menu = main_menu()
        total = sum(len(r["buttons"]) for r in menu["rows"])
        found = any(b["id"] == "chat:open"
                    for r in menu["rows"] for b in r["buttons"])
        self.assertTrue(found, "دکمه‌ی پیام‌رسان در منو نیست")
        if getattr(config, "MESSENGER_ONLY", False):
            self.assertEqual(total, 1, "منوی حالتِ پیام‌رسان باید تک‌دکمه باشد")
        else:
            self.assertEqual(total, 13)


class TestChatCodes(unittest.TestCase):
    def test_code_shape(self):
        for _ in range(30):
            code = chat_handler._new_code()
            self.assertEqual(len(code), 8)
            self.assertRegex(code, r"^[a-z2-9]+$")

    def test_codes_are_unique(self):
        codes = {chat_handler._new_code() for _ in range(200)}
        self.assertGreater(len(codes), 190)

    def test_app_url_with_code(self):
        url = chat_handler._app_url("abcd1234")
        self.assertTrue(url.startswith(config.APP_URL.rstrip("/")))
        self.assertIn("?mx=abcd1234", url)


class TestChatIsStandalone(unittest.TestCase):
    """پیام‌رسان یک اپِ مستقل است، نه بخشی از جعبه‌ابزار."""

    def test_chat_page_exists(self):
        self.assertIn("<!DOCTYPE html>", CHAT_HTML)
        self.assertIn("پیام‌رسان آسترا", CHAT_HTML)
        self.assertIn("telegram-web-app.js", CHAT_HTML)

    def test_toolbox_no_longer_embeds_messenger(self):
        """نسخه‌ی تکراریِ داخلِ مینی‌اپِ ابزارها حذف شده است."""
        for leftover in ("id=\"mx\"", "mxSendText", "mxCard", "mxSheet"):
            self.assertNotIn(leftover, TOOLS_HTML,
                             f"بازمانده‌ی پیام‌رسان در index.html: {leftover}")

    def test_core_functions_exist(self):
        for fn in ("function openChat(", "function showList(", "function sendText(",
                   "async function pushMsg(", "function renderMsgs(",
                   "async function sendImage(", "function handle(",
                   "function setReply(", "function renderList("):
            self.assertIn(fn, CHAT_JS, f"{fn} یافت نشد")

    def test_app_url_points_to_chat_page(self):
        """ربات باید اپِ مستقل را باز کند، نه جعبه‌ابزار را."""
        self.assertTrue(chat_handler._app_url().endswith("/chat.html"),
                        chat_handler._app_url())


class TestChatTransport(unittest.TestCase):
    def test_relay_and_fallback(self):
        self.assertIn("ps.pndsn.com", CHAT_JS)
        self.assertIn("ntfy.sh", CHAT_JS)
        self.assertIn("function fail(", CHAT_JS)

    def test_jsonp_is_unwrapped(self):
        """پاسخِ subscribe گاهی JSONP می‌شود؛ باید پاک‌سازی شود."""
        self.assertIn("txt.indexOf('(')+1", CHAT_JS)
        self.assertIn("JSON.parse(txt)", CHAT_JS)

    def test_timetoken_in_query_not_path(self):
        self.assertIn("&timetoken=", CHAT_JS)


class TestChatSafety(unittest.TestCase):
    def test_messages_are_escaped(self):
        """متنِ پیام‌های دیگران هرگز خام در HTML تزریق نمی‌شود."""
        self.assertIn("const esc=s=>", CHAT_JS)
        body = CHAT_JS[CHAT_JS.index("function renderMsgs("):]
        body = body[:body.index("function scrollDown(")]
        self.assertIn("esc(m.t)", body)
        self.assertNotIn("${m.t}", body)

    def test_no_emoji_in_the_ui(self):
        PIC = re.compile("[\U0001F000-\U0001FAFF\u2600-\u26FF\u2700-\u27BF\u2B00-\u2BFF]")
        self.assertEqual([], PIC.findall(CHAT_HTML))

    def test_every_icon_has_a_symbol(self):
        used = set(re.findall(r'href="#(i-[a-z0-9-]+)"', CHAT_HTML))
        sym = set(re.findall(r'<symbol id="(i-[a-z0-9-]+)"', CHAT_HTML))
        self.assertEqual(sorted(used - sym), [], "آیکون بدون symbol")

    def test_referenced_ids_exist(self):
        defined = set(re.findall(r'id="([A-Za-z0-9_-]+)"', CHAT_HTML))
        used = set(re.findall(r"\$\('#([A-Za-z0-9_-]+)'\)", CHAT_JS))
        self.assertEqual(sorted(used - defined), [], "آیدی تعریف‌نشده")

    def test_read_receipt_is_delayed_not_dropped(self):
        self.assertIn("S.ackT=setTimeout", CHAT_JS)
        self.assertIn("S.ackTs", CHAT_JS)

    def test_image_is_shrunk_before_sending(self):
        self.assertIn("function shrink(", CHAT_JS)
        self.assertIn("46000", CHAT_JS)


class TestMobileMenuAndProfile(unittest.TestCase):
    """منوی موبایلی، پروفایل و صفحه‌های تازه."""

    def test_tabbar_has_five_tabs_in_order(self):
        tabs = re.findall(r'data-tab="([a-z]+)"', CHAT_HTML)
        self.assertEqual(tabs, ["msgs", "set", "me", "services", "x"])
        self.assertIn("const TABS=['msgs','set','me','services','x']", CHAT_JS)
        self.assertIn('aria-label="منوی اصلی"', CHAT_HTML)
        self.assertIn('aria-controls="vServices"', CHAT_HTML)
        self.assertIn("setAttribute('aria-current','page')", CHAT_JS)

    def test_services_is_an_accessible_six_tool_hub_with_ai_under_construction(self):
        for bit in ('id="vServices"', 'id="servicesBack" data-back="1"',
                    'id="servicesTitle"', 'id="servicesHome"', 'id="servicesTool"',
                    'id="i-services"', 'id="serviceCalculator" data-service="calculator"',
                    'id="serviceNotes" data-service="notes"', 'id="serviceUsername" data-service="username"',
                    'id="serviceDistance" data-service="distance"', 'id="servicePassword" data-service="password"',
                    'id="serviceAI" data-service="ai"', 'id="serviceMine" data-service="mine"', 'id="servicesConfirm"', 'id="i-eye-off"',
                    'خدمات هوش مصنوعی', 'رمز ساز حرفه‌ای', 'ماین سولز', 'aria-labelledby="servicesToolTitle"', 'aria-modal="true"'):
            self.assertIn(bit, CHAT_HTML)
        self.assertRegex(CHAT_HTML, r'class="services-status"[^>]*>.*?<span>۶ ابزارِ آماده</span>')
        self.assertRegex(CHAT_HTML, r'id="serviceAI" data-service="ai"[^>]*>.*?<em>در حال ساخت</em>')
        self.assertIn("services:'vServices'", CHAT_JS)
        self.assertIn("const directServices=viewParam==='services'", CHAT_JS)
        self.assertIn("setTab('services')", CHAT_JS)
        self.assertIn("serviceUI.open(tool)", CHAT_JS)
        self.assertIn("serviceUI.back()", CHAT_JS)
        self.assertIn("['vSupport','vShop','vGame','vSet','vMe','vServices','vX'", CHAT_JS)
        for asset in ('assets/services.css', 'assets/service-tools.js', 'assets/services.js',
                      'assets/mine-souls.js', 'assets/mine-souls-ui.js', 'assets/mine-souls.css'):
            self.assertIn(asset, CHAT_HTML)
            self.assertTrue((ROOT / 'docs' / asset).is_file())
        self.assertTrue((ROOT / 'docs/assets/mine-souls-coin.webp').is_file())
        self.assertIn('assets/mine-souls-coin.webp', (ROOT / 'docs/assets/mine-souls-ui.js').read_text(encoding='utf-8'))
        self.assertIn('data-place-base="./assets/iran-places/"', CHAT_HTML)
        for asset in ('assets/iran-places/index.json', 'assets/iran-places/search.json.gz'):
            self.assertTrue((ROOT / 'docs' / asset).is_file())
        self.assertLess(CHAT_HTML.index('assets/service-tools.js'), CHAT_HTML.index('assets/services.js'))
        self.assertLess(CHAT_HTML.index('assets/services.js'), CHAT_HTML.index('function buildServices()'))
        self.assertIn("['calculator','notes','username','distance','password','ai','mine'].includes(tool)", CHAT_JS)
        self.assertLess(CHAT_HTML.index('assets/mine-souls.js'), CHAT_HTML.index('assets/mine-souls-ui.js'))
        self.assertLess(CHAT_HTML.index('assets/mine-souls-ui.js'), CHAT_HTML.index('assets/services.js'))

    def test_floating_dock_and_motion_styles_are_loaded(self):
        self.assertIn('./assets/ios-ui.css', CHAT_HTML)
        css = (ROOT / 'docs/assets/ios-ui.css').read_text(encoding='utf-8')
        for bit in ('#tabbar{position:fixed', 'env(safe-area-inset-bottom)',
                    'prefers-reduced-motion:reduce', 'pointer-events:none',
                    'body.twitter-mode #tabbar', 'transition:transform'):
            self.assertIn(bit, css)
        self.assertIn('MutationObserver(syncTabbar)', CHAT_JS)

    def test_welcome_is_automatic_nonblocking_and_auto_dismisses(self):
        self.assertIn('id="welcomeIsland" hidden aria-hidden="true"', CHAT_HTML)
        self.assertIn('id="welcomeLive" role="status" aria-live="polite"', CHAT_HTML)
        self.assertIn('<b>خوش آمدید</b>', CHAT_HTML)
        self.assertIn('function showWelcome()', CHAT_JS)
        self.assertIn('setTimeout(showWelcome,140)', CHAT_JS)
        self.assertIn('requestAnimationFrame', CHAT_JS)
        self.assertIn("classList.add('is-open')", CHAT_JS)
        self.assertIn("classList.add('is-closing')", CHAT_JS)
        self.assertIn('island.hidden=true', CHAT_JS)
        self.assertIn('},2700)', CHAT_JS)
        self.assertIn('},440)', CHAT_JS)

    def test_account_controls_and_profile_picker_remain_editable(self):
        for bit in ('id="meName"', 'id="meSave"', 'id="meCopyId"', 'id="meEditAva"',
                    'id="meNotify"', 'id="meDisplayName"', 'id="meChatCount"',
                    'id="meUnreadCount"', 'aria-label="نام نمایشی"'):
            self.assertIn(bit, CHAT_JS)
        self.assertIn('function paintPick(host)', CHAT_JS)
        self.assertIn("b.setAttribute('aria-pressed',String(selected))", CHAT_JS)
        self.assertIn('function paintMeNotify()', CHAT_JS)
        self.assertIn('await toggleNotifications()', CHAT_JS)
        self.assertIn("e.target.value=''", CHAT_JS)
        self.assertIn("document.execCommand('copy')", CHAT_JS)

    def test_support_shop_and_game_are_pinned_with_artwork(self):
        """سه موردِ ثابتِ ابتدای لیست دارای تصویر اختصاصی‌اند."""
        self.assertIn("function pinHtml", CHAT_JS)
        self.assertIn("data-pin=", CHAT_JS)
        self.assertIn("pinHtml('support')+pinHtml('shop')+pinHtml('game')", CHAT_JS)
        self.assertIn("openSoon", CHAT_JS)
        for kind in ('support', 'shop', 'game'):
            path = f'assets/pv-{kind}.webp'
            self.assertIn(path, CHAT_JS)
            self.assertTrue((ROOT / 'docs' / path).is_file())
        self.assertIn('<img src="\'+art+\'"', CHAT_JS)

    def test_shop_is_under_construction_with_profile(self):
        self.assertIn("در حال ساخت", CHAT_JS)
        self.assertIn("function buildShop", CHAT_JS)
        self.assertIn("buildSoonPages", CHAT_JS)
        self.assertIn('id="shopProf"', CHAT_JS)

    def test_support_has_official_profile_and_blue_tick(self):
        self.assertIn("function buildSupport", CHAT_JS)
        self.assertIn("function openProfile", CHAT_JS)
        self.assertIn("i-verified", CHAT_HTML)
        self.assertIn("رسمی می‌باشد", CHAT_JS)

    def test_support_has_report_and_pv(self):
        self.assertIn('id="supTicket"', CHAT_JS)
        self.assertIn('id="supPv"', CHAT_JS)
        self.assertIn("function openSupForm", CHAT_JS)
        self.assertIn("در حال بررسی", CHAT_JS)
        self.assertIn("۲۴ ساعت", CHAT_JS)
        self.assertIn('id="supCode"', CHAT_HTML)

    def test_attachment_sheet_has_photo_poll_location(self):
        for bit in ('id="shAttach"', 'id="attPhoto"', 'id="attPoll"', 'id="attLoc"'):
            self.assertIn(bit, CHAT_HTML)
        self.assertIn("function sendPoll", CHAT_JS)
        self.assertIn("function sendLoc", CHAT_JS)
        self.assertIn("function votePoll", CHAT_JS)
        self.assertIn("function pollHtml", CHAT_JS)

    def test_twitter_is_unlocked(self):
        self.assertIn("i-xlogo", CHAT_HTML)
        self.assertIn('id="twitterRoot"', CHAT_HTML)
        self.assertIn("window.AstraTwitter.open()", CHAT_JS)
        self.assertNotIn("این بخش قفل است", CHAT_JS)
        self.assertTrue((ROOT / "docs" / "twitter.js").exists())
        self.assertTrue((ROOT / "docs" / "twitter.css").exists())

    def test_onboarding_asks_name_then_profile(self):
        self.assertIn('id="onbName"', CHAT_HTML)
        self.assertIn('id="onbStep1"', CHAT_HTML)
        self.assertIn('id="onbStep2"', CHAT_HTML)
        self.assertIn('id="onbPick"', CHAT_HTML)
        self.assertIn('id="onbDone"', CHAT_HTML)
        self.assertIn("function buildPick", CHAT_JS)

    def test_profile_is_editable_from_account(self):
        self.assertIn('id="meAva"', CHAT_JS)
        self.assertIn('id="mePick"', CHAT_JS)
        self.assertIn("function paintAva", CHAT_JS)
        self.assertIn("function shrinkAva", CHAT_JS)
        self.assertIn("ax_ava", CHAT_JS)

    def test_avatar_is_shared_in_chat(self):
        self.assertIn("k:'av'", CHAT_JS)
        self.assertIn("learnPeer", CHAT_JS)
        self.assertIn("m-a", CHAT_HTML)

    def test_icon_font_is_loaded(self):
        self.assertIn("Vazirmatn", CHAT_HTML)
        self.assertIn("cdn.jsdelivr.net", CHAT_HTML)

    def test_settings_has_theme_and_wipe(self):
        for bit in ('id="setTheme"', 'id="setNotif"', 'id="setWipe"', 'id="setMe"'):
            self.assertIn(bit, CHAT_JS)


if __name__ == "__main__":
    unittest.main()

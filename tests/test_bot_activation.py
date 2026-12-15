"""Activation and polling failures must not look like a successful bot run."""
from __future__ import annotations

import contextlib
import io
import unittest
from unittest.mock import Mock, patch

import main
from astra.core.bot import AstraBot
from astra.core.client import RubikaError
from astra.core.telegram import TelegramClient


class TestActivation(unittest.TestCase):
    def setUp(self):
        self.db = Mock()
        self.db.get_setting.return_value = ''
        self.client = Mock()
        self.client.platform = 'telegram'
        self.client.get_me.return_value = {'bot': {'name': 'Astra', 'username': 'astra'}}
        self.bot = AstraBot(db=self.db, client=self.client)
        self.addCleanup(self.bot._pool.shutdown, wait=True)

    def test_preflight_missing_token_does_not_contact_telegram(self):
        with patch('main.resolve_platform', return_value='telegram'), \
             patch('main.active_token', return_value=''), \
             patch('main.create_client') as create, contextlib.redirect_stdout(io.StringIO()) as output:
            self.assertEqual(main.check_token('telegram', polling=True), 1)
        self.assertIn('TELEGRAM_BOT_TOKEN', output.getvalue())
        create.assert_not_called()

    def test_preflight_deletes_webhook_only_when_requested(self):
        with patch('main.resolve_platform', return_value='telegram'), \
             patch('main.active_token', return_value='test-token'), \
             patch('main.create_client', return_value=self.client), contextlib.redirect_stdout(io.StringIO()):
            self.client.delete_webhook.return_value = True
            self.assertEqual(main.check_token('telegram'), 0)
            self.client.delete_webhook.assert_not_called()
            self.assertEqual(main.check_token('telegram', polling=True), 0)
            self.client.delete_webhook.assert_called_once_with()

    def test_preflight_reports_api_failure_and_redacts_token(self):
        with patch('main.resolve_platform', return_value='telegram'), \
             patch('main.active_token', return_value='private-test-token'), \
             patch('main.create_client', return_value=self.client), contextlib.redirect_stdout(io.StringIO()) as output:
            self.client.get_me.side_effect = RubikaError('URL private-test-token unavailable')
            self.assertEqual(main.check_token('telegram', polling=True), 1)
        self.assertNotIn('private-test-token', output.getvalue())
        self.assertIn('[redacted]', output.getvalue())

    def test_preflight_rejects_failed_webhook_removal(self):
        with patch('main.resolve_platform', return_value='telegram'), \
             patch('main.active_token', return_value='test-token'), \
             patch('main.create_client', return_value=self.client), contextlib.redirect_stdout(io.StringIO()):
            self.client.delete_webhook.return_value = False
            self.assertEqual(main.check_token('telegram', polling=True), 1)

    def test_bootstrap_failure_stops_run(self):
        self.client.get_me.side_effect = RubikaError('invalid token')
        with patch.object(self.bot, '_install_signals'), patch.object(self.bot, '_start_publisher') as publisher, \
             contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(self.bot.run(), 1)
        publisher.assert_not_called()
        self.assertFalse(self.bot.running)

    def test_polling_conflict_is_not_reported_as_success(self):
        self.client.get_updates.side_effect = RubikaError('Conflict', payload={'error_code': 409})
        with patch.object(self.bot, '_install_signals'), patch.object(self.bot, '_start_publisher'), \
             patch.object(self.bot, '_send_pending_broadcast'), contextlib.redirect_stdout(io.StringIO()) as output:
            self.assertEqual(self.bot.run(), 1)
        self.assertIn('Conflict', output.getvalue())
        self.client.get_updates.assert_called_once()

    def test_repeated_polling_failure_stops_after_retries(self):
        self.client.get_updates.side_effect = RubikaError('network unavailable')
        with patch.object(self.bot, '_install_signals'), patch.object(self.bot, '_start_publisher'), \
             patch.object(self.bot, '_send_pending_broadcast'), patch('astra.core.bot.time.sleep'), \
             contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(self.bot.run(), 1)
        self.assertEqual(self.client.get_updates.call_count, 5)

    def test_telegram_delete_webhook_preserves_updates(self):
        client = TelegramClient(token='test-token')
        with patch.object(client, 'call', return_value=True) as call:
            self.assertTrue(client.delete_webhook())
        call.assert_called_once_with('deleteWebhook', {'drop_pending_updates': False})


if __name__ == '__main__':
    unittest.main()

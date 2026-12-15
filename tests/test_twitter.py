"""Authoritative public Twitter feed, moderation and browser entry tests."""
from __future__ import annotations

import hashlib
import hmac
import json
import shutil
import subprocess
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from astra.core.twitter_http import twitter_request
from astra.services.twitter import APIError, TwitterAPI, TwitterStore, hashtags, profanity

ROOT = Path(__file__).resolve().parents[1]
PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l2QAAAAASUVORK5CYII='


class TwitterTests(unittest.TestCase):
    def setUp(self):
        self.store = TwitterStore(':memory:', seed=False)
        self.api = TwitterAPI(self.store)
        self.a = self.store.session()
        self.b = self.store.session()

    def tearDown(self):
        self.store.close()

    def test_accounts_are_separate_and_session_persists(self):
        self.assertNotEqual(self.a['account']['id'], self.b['account']['id'])
        self.assertNotEqual(self.a['account']['handle'], self.b['account']['handle'])
        again = self.store.session(self.a['token'])
        self.assertEqual(self.a['token'], again['token'])
        self.assertEqual(self.a['account']['id'], again['account']['id'])
        self.assertNotEqual(self.a['account']['id'], self.a['token'])

    def test_profile_public_fields_and_private_age(self):
        account = self.store.update_profile(self.a['token'], {'handle': 'sample_user', 'age': '۲۵', 'avatar': PNG})
        self.assertEqual(account['age'], 25)
        self.assertTrue(account['avatar'])
        public = self.store.profile('sample_user')
        self.assertNotIn('age', public)
        self.assertNotIn('identity', public)
        self.assertEqual(public['handle'], 'sample_user')
        own = self.store.profile('sample_user', self.a['token'])
        self.assertEqual(own['age'], 25)
        with self.assertRaises(APIError) as err:
            self.store.update_profile(self.b['token'], {'handle': 'SAMPLE_USER'})
        self.assertEqual(err.exception.code, 'handle_taken')
        with self.assertRaises(APIError) as err:
            self.store.update_profile(self.a['token'], {'age': 12})
        self.assertEqual(err.exception.code, 'invalid_age')

    def test_public_post_like_counts_are_real_and_idempotent(self):
        p = self.store.create_post(self.a['token'], {'text': 'سلام #آسترا'})
        self.assertEqual(p['visibility'], 'public')
        self.assertEqual(p['likes'], 0)
        public = self.store.feed()['posts']
        self.assertEqual(public[0]['id'], p['id'])
        self.assertFalse(public[0]['liked'])
        self.store.reaction(self.b['token'], p['id'], 'like', {'active': True})
        p2 = self.store.reaction(self.b['token'], p['id'], 'like', {'active': True})
        self.assertEqual(p2['likes'], 1)
        self.assertTrue(p2['liked'])
        p3 = self.store.reaction(self.b['token'], p['id'], 'like', {'active': False})
        self.assertEqual(p3['likes'], 0)
        self.assertFalse(p3['liked'])
        self.assertEqual(self.store.feed(tag='آسترا')['posts'][0]['id'], p['id'])
        self.assertEqual(self.store.trending()[0]['tag'], 'آسترا')

    def test_owner_only_edit_delete_and_flags(self):
        p = self.store.create_post(self.a['token'], {'text': 'اولین پست'})
        with self.assertRaises(APIError) as err:
            self.store.edit_post(self.b['token'], p['id'], {'text': 'تغییر'})
        self.assertEqual(err.exception.status, 403)
        with self.assertRaises(APIError) as err:
            self.store.delete_post(self.b['token'], p['id'])
        self.assertEqual(err.exception.status, 403)
        edited = self.store.edit_post(self.a['token'], p['id'], {'text': 'ویرایش شد', 'allow_comments': False, 'allow_share': False})
        self.assertTrue(edited['edited'])
        self.assertFalse(edited['allow_comments'])
        self.assertFalse(edited['allow_share'])
        with self.assertRaises(APIError) as err:
            self.store.add_comment(self.b['token'], p['id'], {'text': 'سلام'})
        self.assertEqual(err.exception.code, 'comments_disabled')
        with self.assertRaises(APIError) as err:
            self.store.reaction(self.b['token'], p['id'], 'repost', {'active': True})
        self.assertEqual(err.exception.code, 'share_disabled')
        self.store.delete_post(self.a['token'], p['id'])
        with self.assertRaises(APIError):
            self.store.post(p['id'])

    def test_comments_reposts_bookmarks(self):
        p = self.store.create_post(self.a['token'], {'text': 'گفتگو'})
        c = self.store.add_comment(self.b['token'], p['id'], {'text': 'سلام'})
        self.assertEqual(c['post']['comments'], 1)
        self.assertEqual(self.store.comments(p['id'])[0]['text'], 'سلام')
        self.store.reaction(self.b['token'], p['id'], 'repost', {'active': True})
        self.assertEqual(self.store.post(p['id'])['reposts'], 1)
        self.store.reaction(self.b['token'], p['id'], 'bookmark', {'active': True})
        self.assertEqual(self.store.feed(self.b['token'], mode='bookmarks')['posts'][0]['id'], p['id'])
        self.assertEqual(self.store.feed(self.a['token'], mode='bookmarks')['posts'], [])
        self.store.delete_comment(self.a['token'], p['id'], c['comment']['id'])
        self.assertEqual(self.store.post(p['id'])['comments'], 0)

    def test_moderation_rejects_and_notifies_persistently(self):
        with self.assertRaises(APIError) as err:
            self.store.create_post(self.a['token'], {'text': 'کــیــر'})
        self.assertEqual(err.exception.code, 'moderation')
        self.assertEqual(self.store.feed()['posts'], [])
        notices = self.store.notifications(self.a['token'])
        self.assertEqual(len(notices), 1)
        self.assertEqual(notices[0]['type'], 'moderation')
        self.assertFalse(notices[0]['read'])
        self.store.read_notifications(self.a['token'])
        self.assertTrue(self.store.notifications(self.a['token'])[0]['read'])
        self.assertEqual(self.store.notifications(self.b['token']), [])

    def test_moderation_on_edit_deletes_old_post_and_media(self):
        p = self.store.create_post(self.a['token'], {'text': 'پست خوب', 'images': [PNG]})
        media = p['images'][0]
        with self.assertRaises(APIError) as err:
            self.store.edit_post(self.a['token'], p['id'], {'text': 'f*ck'})
        self.assertEqual(err.exception.code, 'moderation')
        with self.assertRaises(APIError):
            self.store.post(p['id'])
        with self.assertRaises(APIError):
            self.store.media(media)
        self.assertEqual(self.store.notifications(self.a['token'])[0]['type'], 'moderation')

    def test_comment_moderation(self):
        p = self.store.create_post(self.a['token'], {'text': 'گفتگو'})
        with self.assertRaises(APIError) as err:
            self.store.add_comment(self.b['token'], p['id'], {'text': 'sh!t'})
        self.assertEqual(err.exception.code, 'moderation')
        self.assertEqual(self.store.comments(p['id']), [])
        self.assertEqual(self.store.notifications(self.b['token'])[0]['type'], 'moderation')

    def test_media_validation_and_cleanup(self):
        with self.assertRaises(APIError):
            self.store.create_post(self.a['token'], {'text': 'bad', 'images': ['data:image/svg+xml;base64,PHN2Zz4=']})
        p = self.store.create_post(self.a['token'], {'text': '', 'images': [PNG]})
        mime, raw = self.store.media(p['images'][0])
        self.assertEqual(mime, 'image/png')
        self.assertTrue(raw.startswith(b'\x89PNG'))
        self.store.delete_post(self.a['token'], p['id'])
        with self.assertRaises(APIError):
            self.store.media(p['images'][0])

    def test_api_returns_json_errors_and_public_feed(self):
        status, body, _ = self.api.dispatch('POST', 'posts', {'text': 'عمومی'}, self.a['token'])
        self.assertEqual(status, 201)
        status, body, _ = self.api.dispatch('GET', 'feed', {}, None)
        self.assertEqual(status, 200)
        self.assertEqual(body['posts'][0]['text'], 'عمومی')
        status, body, _ = self.api.dispatch('POST', 'posts', {'text': 'فحش'}, None)
        self.assertEqual(status, 401)
        self.assertEqual(body['code'], 'authentication')


class TwitterModerationTests(unittest.TestCase):
    def test_persian_english_and_obfuscation(self):
        for text in ('کیر', 'کــیــر', 'ک ی ر', 'کصکش', 'جنده', 'حرومزاده', 'fuck', 'f*ck', 'f**k', 'sh!t', 'bitch', 'koskesh', 'jende'):
            with self.subTest(text=text):
                self.assertTrue(profanity(text))

    def test_safe_text_is_not_banned(self):
        for text in ('سلام کسی هست؟', 'کسری', 'کسی', 'سگ من', 'مادرت چطوره؟', 'class', 'hello world', 'طراحی و ایده'):
            with self.subTest(text=text):
                self.assertFalse(profanity(text))

    def test_hashtags(self):
        self.assertEqual(hashtags('#آسترا #توییتر #آسترا #Design'), ['آسترا', 'توییتر', 'design'])


class TwitterTelegramTests(unittest.TestCase):
    def test_verified_telegram_identity_is_stable(self):
        token = '123:fake-test-token'
        store = TwitterStore(':memory:', seed=False, telegram_token=token)
        fields = {'auth_date': str(int(time.time())), 'query_id': 'test', 'user': json.dumps({'id': 12345, 'first_name': 'User'}, separators=(',', ':'))}
        data = '\n'.join(f'{k}={v}' for k, v in sorted(fields.items()))
        secret = hmac.new(b'WebAppData', token.encode(), hashlib.sha256).digest()
        fields['hash'] = hmac.new(secret, data.encode(), hashlib.sha256).hexdigest()
        raw = urlencode(fields)
        a = store.session(init_data=raw)
        b = store.session(init_data=raw)
        self.assertEqual(a['account']['id'], b['account']['id'])
        self.assertNotEqual(a['token'], b['token'])
        with self.assertRaises(APIError):
            store.session(init_data=raw + 'tampered')
        store.close()


class TwitterHTTPTests(unittest.TestCase):
    def test_http_api_and_cors(self):
        store = TwitterStore(':memory:', seed=False)
        api = TwitterAPI(store)
        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                twitter_request(self, api)
            def do_POST(self):
                twitter_request(self, api)
            def do_OPTIONS(self):
                twitter_request(self, api)
            def log_message(self, *_):
                pass
        server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        url = f'http://127.0.0.1:{server.server_port}/api/twitter/'
        try:
            with urlopen(Request(url + 'health', headers={'Origin': 'https://amiroo4522855-wq.github.io'})) as response:
                self.assertEqual(response.status, 200)
                self.assertEqual(response.headers['Access-Control-Allow-Origin'], 'https://amiroo4522855-wq.github.io')
                self.assertTrue(json.loads(response.read())['ok'])
            with urlopen(Request(url + 'session', data=b'{}', headers={'Content-Type': 'application/json'}, method='POST')) as response:
                self.assertTrue(json.loads(response.read())['token'])
            with self.assertRaises(HTTPError) as err:
                urlopen(Request(url + 'health', headers={'Origin': 'https://not-allowed.example'}))
            self.assertEqual(err.exception.code, 403)
        finally:
            server.shutdown(); server.server_close(); thread.join(); store.close()


class TwitterFrontendTests(unittest.TestCase):
    def test_javascript_syntax(self):
        if not shutil.which('node'):
            self.skipTest('node unavailable')
        proc = subprocess.run(['node', '--check', str(ROOT / 'docs' / 'twitter.js')], capture_output=True, text=True)
        self.assertEqual(proc.returncode, 0, proc.stderr)

    def test_entry_points_exist(self):
        self.assertTrue((ROOT / 'docs' / 'chat.html').exists())
        self.assertIn('view=twitter', (ROOT / 'docs' / 'twitter.html').read_text(encoding='utf-8'))
        self.assertIn('twitter.css', (ROOT / 'docs' / 'chat.html').read_text(encoding='utf-8'))


if __name__ == '__main__':
    unittest.main()

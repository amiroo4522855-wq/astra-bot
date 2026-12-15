#!/usr/bin/env python3
"""Serve Astra's static messenger and its real, public Twitter API together."""
from __future__ import annotations

import argparse
import json
import logging
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from astra import config
from astra.core.twitter_http import get_twitter_api, twitter_request

DOCS = Path(__file__).resolve().parent / 'docs'


class TwitterHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DOCS), **kwargs)

    def do_GET(self):
        if twitter_request(self):
            return
        path = urlsplit(self.path).path
        if path == '/twitter-config.js' and config.TWITTER_API_URL:
            payload = ('window.ASTRA_TWITTER_API = ' + json.dumps(config.TWITTER_API_URL) + ';\n').encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'text/javascript; charset=utf-8')
            self.send_header('Content-Length', str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return
        if path in ('/', '/twitter', '/twitter.html'):
            self.send_response(302)
            self.send_header('Location', '/chat.html?view=twitter')
            self.send_header('Content-Length', '0')
            self.end_headers()
            return
        super().do_GET()

    def do_HEAD(self):
        if twitter_request(self):
            return
        super().do_HEAD()

    def do_POST(self):
        if not twitter_request(self):
            self.send_error(404)

    def do_PATCH(self):
        if not twitter_request(self):
            self.send_error(404)

    def do_DELETE(self):
        if not twitter_request(self):
            self.send_error(404)

    def do_OPTIONS(self):
        if not twitter_request(self):
            self.send_error(404)

    def end_headers(self):
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'strict-origin-when-cross-origin')
        super().end_headers()

    def log_message(self, fmt, *args):
        logging.info('%s - %s', self.address_string(), fmt % args)


def main() -> int:
    parser = argparse.ArgumentParser(description='Astra Twitter public API and messenger preview')
    parser.add_argument('--host', default='0.0.0.0')
    parser.add_argument('--port', type=int, default=int(config.env('PORT', '8000')))
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format='%(asctime)s | %(message)s')
    get_twitter_api()
    server = ThreadingHTTPServer((args.host, args.port), TwitterHandler)
    print(f'Astra Twitter: http://{args.host}:{args.port}/', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == '__main__':
    raise SystemExit(main())

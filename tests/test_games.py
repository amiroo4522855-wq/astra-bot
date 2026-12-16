"""Run the standalone messenger game rules and state tests in Node's test runner."""
from __future__ import annotations

import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class TestMessengerGames(unittest.TestCase):
    def test_game_rules_and_state(self):
        node = shutil.which('node')
        if not node:
            self.skipTest('Node.js is needed to execute the standalone game tests')
        result = subprocess.run([node, '--test', 'tests/games.test.js'], cwd=ROOT,
                                text=True, capture_output=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_game_assets_are_loaded_in_order(self):
        html = (ROOT / 'docs' / 'chat.html').read_text(encoding='utf-8')
        for asset in ('assets/games.css', 'assets/games-data.js', 'assets/games-engine.js', 'assets/games-chess.js'):
            self.assertIn(asset, html)
            self.assertTrue((ROOT / 'docs' / asset).is_file())
        self.assertLess(html.index('assets/games-data.js'), html.index('assets/games-engine.js'))
        self.assertLess(html.index('assets/games-engine.js'), html.index('assets/games-chess.js'))
        self.assertLess(html.index('assets/games-chess.js'), html.index('const GAME_STATS_KEY'))

    def test_game_pin_names_all_four_games(self):
        html = (ROOT / 'docs' / 'chat.html').read_text(encoding='utf-8')
        for name in ('شطرنج', 'کوییز', 'دوز', 'چینش کلمات'):
            self.assertIn(name, html)
        self.assertIn('viewParam===\'games\'', html)

    def test_each_game_has_a_distinct_local_banner(self):
        html = (ROOT / 'docs' / 'chat.html').read_text(encoding='utf-8')
        css = (ROOT / 'docs' / 'assets' / 'games.css').read_text(encoding='utf-8')
        for kind in ('chess', 'quiz', 'dooz', 'words'):
            path = f'assets/game-{kind}.webp'
            self.assertIn(path, html)
            self.assertTrue((ROOT / 'docs' / path).is_file())
            self.assertIn(f'id="game{kind.title()}"', html)
        self.assertIn('.g-card-art', css)
        self.assertIn('.g-card-copy', css)


if __name__ == '__main__':
    unittest.main()

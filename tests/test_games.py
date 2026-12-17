"""Run the standalone messenger game rules and state tests in Node's test runner."""
from __future__ import annotations

import shutil
import subprocess
import unittest
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class TestMessengerGames(unittest.TestCase):
    def test_game_rules_and_state(self):
        node = shutil.which('node')
        if not node:
            self.skipTest('Node.js is needed to execute the standalone game tests')
        result = subprocess.run([node, '--test', 'tests/games.test.js', 'tests/backgammon.test.js'], cwd=ROOT,
                                text=True, capture_output=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_game_assets_are_loaded_in_order(self):
        html = (ROOT / 'docs' / 'chat.html').read_text(encoding='utf-8')
        for asset in ('assets/games.css', 'assets/backgammon.css', 'assets/games-data.js', 'assets/games-engine.js', 'assets/games-chess.js', 'assets/games-backgammon.js'):
            self.assertIn(asset, html)
            self.assertTrue((ROOT / 'docs' / asset).is_file())
        self.assertLess(html.index('assets/games-data.js'), html.index('assets/games-engine.js'))
        self.assertLess(html.index('assets/games-engine.js'), html.index('assets/games-chess.js'))
        self.assertLess(html.index('assets/games-chess.js'), html.index('assets/games-backgammon.js'))
        self.assertLess(html.index('assets/games-backgammon.js'), html.index('const GAME_STATS_KEY'))
        self.assertLess(html.index('assets/games.css'), html.index('assets/backgammon.css'))

    def test_game_pin_names_all_five_games(self):
        html = (ROOT / 'docs' / 'chat.html').read_text(encoding='utf-8')
        for name in ('شطرنج', 'تخته‌نرد', 'کوییز', 'دوز', 'چینش کلمات'):
            self.assertIn(name, html)
        self.assertIn('viewParam===\'games\'', html)

    def test_each_game_has_a_distinct_local_banner(self):
        html = (ROOT / 'docs' / 'chat.html').read_text(encoding='utf-8')
        css = (ROOT / 'docs' / 'assets' / 'games.css').read_text(encoding='utf-8')
        for kind in ('chess', 'backgammon', 'quiz', 'dooz', 'words'):
            path = f'assets/game-{kind}.webp'
            self.assertIn(path, html)
            self.assertTrue((ROOT / 'docs' / path).is_file())
            self.assertIn(f'id="game{kind.title()}"', html)
        self.assertIn('.g-card-art', css)
        self.assertIn('.g-card-copy', css)

    def test_backgammon_audio_is_local_stereo_and_nonempty(self):
        html = (ROOT / 'docs' / 'chat.html').read_text(encoding='utf-8')
        self.assertIn("./assets/audio/backgammon-'+kind+'.wav", html)
        for kind in ('roll', 'move', 'hit', 'win'):
            path = ROOT / 'docs' / 'assets' / 'audio' / f'backgammon-{kind}.wav'
            self.assertTrue(path.is_file())
            with wave.open(str(path), 'rb') as sound:
                self.assertEqual(sound.getnchannels(), 2)
                self.assertEqual(sound.getsampwidth(), 2)
                self.assertEqual(sound.getframerate(), 44100)
                self.assertGreater(sound.getnframes(), 8000)
                self.assertTrue(any(sound.readframes(4000)))


if __name__ == '__main__':
    unittest.main()

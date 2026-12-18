"""Run standalone messenger service tests in Node's test runner."""
from __future__ import annotations

import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class TestMessengerServices(unittest.TestCase):
    def test_calculator_notes_username_distance_password_ai_and_mine(self):
        node = shutil.which('node')
        if not node:
            self.skipTest('Node.js is needed to execute the standalone services tests')
        result = subprocess.run([node, '--test', 'tests/services.test.js', 'tests/service-tools.test.js', 'tests/mine-souls.test.js'], cwd=ROOT,
                                text=True, capture_output=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


if __name__ == '__main__':
    unittest.main()

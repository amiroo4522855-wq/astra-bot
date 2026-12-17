#!/usr/bin/env python3
"""Generate original, deterministic backgammon Foley (stdlib only, 44.1 kHz stereo PCM)."""
from __future__ import annotations

import math
import random
import struct
import wave
from pathlib import Path

RATE = 44100
ROOT = Path(__file__).resolve().parents[1] / 'docs' / 'assets' / 'audio'


def render(name: str, duration: float, events: list[tuple], seed: int) -> None:
    rng = random.Random(seed)
    size = int(duration * RATE)
    left = [0.0] * size
    right = [0.0] * size
    for start, kind, gain, pan in events:
        modes = {
            'dice': [(1350, .30, 37), (2180, .22, 61), (3300, .15, 90), (4700, .08, 120), (760, .17, 28)],
            'wood': [(210, .50, 13), (425, .23, 18), (710, .12, 23), (1190, .07, 34)],
            'checker': [(470, .43, 19), (860, .25, 28), (1370, .13, 42), (2200, .07, 64)],
            'hit': [(290, .42, 17), (610, .28, 24), (1110, .15, 35), (1850, .08, 53)],
            'bell': [(784, .25, 2.6), (988, .20, 2.9), (1175, .15, 3.2), (1568, .10, 3.8)],
        }[kind]
        length = 1.2 if kind == 'bell' else (.31 if kind in ('dice', 'wood') else .22)
        frames = min(int(length * RATE), size - int(start * RATE))
        noise = 0.0
        for j in range(frames):
            t = j / RATE
            noise = .24 * noise + .76 * (rng.random() * 2 - 1)
            attack = 1 - math.exp(-t * (2100 if kind == 'dice' else 1000))
            decay = math.exp(-t * (29 if kind == 'dice' else 19 if kind == 'wood' else 22))
            n = noise * (0.27 if kind == 'dice' else .15 if kind in ('wood', 'hit') else .09) * decay * attack
            n += (rng.random() * 2 - 1) * .06 * math.exp(-t * 95) * attack
            for freq, amp, damping in modes:
                phase = 2 * math.pi * freq * t + .015 * math.sin(2 * math.pi * (freq * .12) * t)
                n += amp * math.sin(phase) * math.exp(-damping * t) * attack
            if kind == 'bell':
                n *= .52
            at = int(start * RATE) + j
            l = math.sqrt((1 - pan) / 2)
            r = math.sqrt((1 + pan) / 2)
            left[at] += n * gain * l
            right[at] += n * gain * r
    peak = max(max(map(abs, left)), max(map(abs, right)), .001)
    scale = .82 / peak
    data = bytearray()
    for l, r in zip(left, right):
        data.extend(struct.pack('<hh', int(max(-1, min(1, l * scale)) * 32767), int(max(-1, min(1, r * scale)) * 32767)))
    ROOT.mkdir(parents=True, exist_ok=True)
    with wave.open(str(ROOT / name), 'wb') as out:
        out.setnchannels(2)
        out.setsampwidth(2)
        out.setframerate(RATE)
        out.writeframes(data)


def main() -> None:
    render('backgammon-roll.wav', 1.14, [
        (0.00, 'dice', .32, -.42), (.035, 'dice', .30, .35), (.090, 'dice', .48, -.22),
        (.135, 'wood', .20, .05), (.180, 'dice', .52, .39), (.235, 'dice', .44, -.30),
        (.300, 'dice', .60, .18), (.355, 'dice', .45, -.36), (.420, 'dice', .34, .26),
        (.490, 'wood', .29, -.04), (.535, 'dice', .42, -.22), (.590, 'dice', .51, .34),
        (.675, 'dice', .37, -.08), (.720, 'dice', .42, .24), (.790, 'dice', .25, -.18),
        (.850, 'dice', .25, .10), (.880, 'wood', .11, 0),
    ], 80421)
    render('backgammon-move.wav', .34, [(.0, 'checker', .72, -.10), (.025, 'wood', .14, .08), (.065, 'checker', .17, .08)], 9011)
    render('backgammon-hit.wav', .48, [(.0, 'hit', .83, -.18), (.045, 'dice', .27, .24), (.10, 'checker', .33, .32), (.155, 'wood', .17, -.08)], 7462)
    render('backgammon-win.wav', 1.45, [(.0, 'bell', .65, -.23), (.13, 'bell', .55, .22), (.28, 'bell', .60, -.10), (.45, 'bell', .48, .20)], 8731)


if __name__ == '__main__':
    main()

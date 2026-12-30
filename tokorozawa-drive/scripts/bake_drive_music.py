"""Bake the original Tokorozawa driving loop. Requires numpy and imageio-ffmpeg."""
from pathlib import Path
import subprocess

import imageio_ffmpeg
import numpy as np

RATE = 24000
BEAT = .75
LENGTH = 64
rng = np.random.default_rng(2317)
mix = np.zeros((round(LENGTH * BEAT * RATE), 2), dtype=np.float64)

def add(signal, beat, level, pan=0):
    index = (round(beat * BEAT * RATE) + np.arange(len(signal))) % len(mix)
    mix[index, 0] += signal * level * np.sqrt((1 - pan) / 2)
    mix[index, 1] += signal * level * np.sqrt((1 + pan) / 2)

def keys(note, beat, span, level, pan=0, bass=False):
    t = np.arange(round((span * BEAT + .19) * RATE)) / RATE
    phase = 2 * np.pi * 440 * 2 ** ((note - 69) / 12) * t
    tail = np.exp(-np.maximum(0, t - span * BEAT) / .044)
    env = (1 - np.exp(-t / .018)) * np.exp(-t * (.95 if bass else 1.5)) * tail
    env[-160:] *= np.linspace(1, 0, 160)
    wave = np.sin(phase) + (.17 if bass else .29) * np.sin(2*phase) * np.exp(-4*t)
    if not bass:
        wave += .09 * np.sin(3*phase + .4) * np.exp(-9*t)
    signal = wave * env
    add(signal, beat, level, pan)
    if not bass:
        add(signal, beat + .49, level * .16, -.68 * pan)
        add(signal, beat + .98, level * .06, .8 * pan)

chords = [
    (45, [55,59,60,64]), (41,[53,57,60,64]), (48,[55,59,62,64]), (43,[55,57,62,65]),
    (45, [55,57,60,64]), (38,[53,57,60,64]), (41,[53,57,60,67]), (40,[52,55,59,62]),
    (45, [55,59,60,64]), (41,[53,57,60,64]), (48,[55,59,62,67]), (43,[55,57,62,65]),
    (38, [53,57,60,64]), (41,[53,57,60,67]), (43,[55,57,62,65]), (45,[55,59,60,64]),
]
melody = [
    [(1,72),(2.5,71),(3.5,67)], [(1.5,69),(3,64)], [(1,67),(2,74),(3.25,72)], [(2.5,69)],
    [(1,76),(2.5,72)], [(0.5,74),(2,69),(3.25,65)], [(1,67),(2.75,72)], [(1.5,71),(3,67)],
    [(1,72),(2.5,74),(3.5,76)], [(1.5,77),(3,72)], [(0.5,76),(2,74),(3.25,67)], [(2.5,69)],
    [(0.5,65),(1.5,69),(3.25,72)], [(1,76),(2.75,72)], [(1,74),(2.5,69),(3.5,67)], [(1.5,64)],
]
for bar, ((root, chord), line) in enumerate(zip(chords, melody)):
    start = bar*4
    for i, note in enumerate(chord):
        keys(note, start + .5 + .022*i, 1.85, .047, -.36 + i*.23)
    for i in (1, 2, 3):
        keys(chord[i], start+2.76+.027*i, .77, .031, -.33+i*.22)
    keys(root, start, 1.1, .14, bass=True)
    keys(root + (12 if bar % 4 == 3 else 7), start+2.25, .8, .091, bass=True)
    for beat, note in line:
        keys(note, start+beat, .66, .075, .27)
    for beat in (.5, 1.53, 2.5, 3.53):
        t = np.arange(1400) / RATE
        raw = rng.standard_normal(len(t)+1)
        add(np.diff(raw) * (1-np.exp(-t/.003)) * np.exp(-t/.012), start+beat, .009, .4)
    for beat in (0, 2.25):
        t = np.arange(2400) / RATE
        add(np.sin(2*np.pi*(56*t+.45*(1-np.exp(-t/.025)))) *
            (1-np.exp(-t/.005)) * np.exp(-t/.029), start+beat, .044)

out = Path(__file__).resolve().parents[1] / 'assets' / 'sfx' / 'tokorozawa-drive-loop.mp3'
pcm = (mix.clip(-.95,.95)*32767).astype('<i2')
subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), '-hide_banner', '-loglevel', 'error',
                '-y', '-f', 's16le', '-ar', str(RATE), '-ac', '2', '-i', 'pipe:0',
                '-c:a', 'libmp3lame', '-b:a', '56k', str(out)], input=pcm.tobytes(), check=True)
print(f'{out.name}: {out.stat().st_size} bytes, {LENGTH*BEAT:.0f}s')
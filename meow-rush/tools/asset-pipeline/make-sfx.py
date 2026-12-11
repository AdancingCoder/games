"""Render the original combat and UI cues with Python and FFmpeg."""

from array import array
from math import exp, pi, sin
from pathlib import Path
import subprocess


RATE = 44100
OUTPUT = Path(__file__).resolve().parents[2] / "prototypes" / "meow-rush" / "assets" / "audio"

# Voice: start time, duration, start Hz, end Hz, gain, decay.
CUES = {
    "pop": [(0, .115, 560, 370, .27, 2.9)],
    "gem": [(0, .14, 698, 698, .23, 2.8), (.042, .15, 988, 988, .18, 2.9)],
    "hurt": [(0, .19, 231, 156, .34, 2.5), (.018, .17, 336, 222, .08, 3.2)],
    "upgrade": [(0, .245, 523, 523, .24, 3.1), (.07, .24, 659, 659, .22, 3.0),
                (.14, .28, 880, 880, .23, 3.2)],
    "burst": [(0, .24, 172, 74, .33, 3.3), (.025, .13, 290, 125, .09, 3.4)],
    "boss": [(0, .27, 181, 127, .29, 2.9), (.155, .29, 213, 156, .28, 2.6),
             (.185, .25, 318, 234, .08, 3.6)],
    "wave": [(0, .235, 465, 241, .25, 2.9), (.042, .22, 320, 219, .13, 3.0)],
    "claw": [(0, .15, 757, 315, .21, 3.5), (.034, .15, 488, 258, .12, 3.2)],
}


def render(voices):
    samples = array("f", [0.0]) * round(max(start + duration for start, duration, *_ in voices) * RATE)
    for start, duration, low, end, gain, decay in voices:
        offset = round(start * RATE)
        for i in range(min(round(duration * RATE), len(samples) - offset)):
            t = i / RATE
            envelope = min(1, t / .014, (duration - t) / .036) * exp(-decay * t / duration)
            phase = 2 * pi * (low * t + (end - low) * t * t / (2 * duration))
            samples[offset + i] += gain * envelope * (sin(phase) + .09 * sin(phase * 2))
    return samples


if __name__ == "__main__":
    for name, voices in CUES.items():
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1",
                        "-i", "-", "-codec:a", "libmp3lame", "-b:a", "72k", str(OUTPUT / (name + ".mp3"))],
                       input=render(voices).tobytes(), check=True)

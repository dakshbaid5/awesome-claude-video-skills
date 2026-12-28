"""Narration, sound effects, music, captions and final encode.
python post.py FRAMES_DIR VOICE.onnx FONT.ttf OUT.mp4
"""
import os, re, subprocess, sys, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from piper import PiperVoice, SynthesisConfig

FPS, SR, TOTAL = 12, 44100, 60

LINES = [  # start, latest end, text
    (0.1, 3.0, "Your backpack just honked."),
    (3.3, 8.0, "You open it. It calls you Mom."),
    (8.2, 13.0, "Coach Pigeon sees the crown, and drops his whistle."),
    (13.2, 19.0, "That, he whispers, is the Goose King's son."),
    (19.2, 25.0, "Rule one. Never let him honk twice."),
    (25.2, 29.0, "He honks twice."),
    (29.2, 36.0, "Every goose in the city stands up."),
    (36.2, 43.0, "Your principal offers to trade him for unlimited fries."),
    (43.2, 49.0, "You think about it for way too long."),
    (49.2, 55.0, "Pip starts crying. His tears are lasers."),
    (55.2, 59.6, "Then someone knocks. It's his dad."),
]


def t_(dur):
    return np.arange(int(dur * SR)) / SR


def add(mix, at, sig, gain=1.0):
    i = int(at * SR)
    n = min(len(sig), len(mix) - i)
    if n > 0:
        mix[i:i + n] += sig[:n] * gain


def tone(freq, dur, decay=3.0, harm=(1.0,)):
    t = t_(dur)
    s = sum(a * np.sin(2 * np.pi * freq * (k + 1) * t) for k, a in enumerate(harm))
    return s * np.exp(-decay * t) * np.minimum(1, t * 200)


def honk(pitch=1.0, dur=0.4):
    t = t_(dur)
    f = pitch * (330 - 60 * t / dur + 18 * np.sin(2 * np.pi * 31 * t))
    ph = 2 * np.pi * np.cumsum(f) / SR
    s = sum(np.sin(ph * k) * a for k, a in ((1, .5), (2, .8), (3, .7), (4, .45), (5, .3), (7, .2)))
    return np.tanh(1.6 * s) * np.minimum(1, t * 60) * np.minimum(1, (dur - t) * 25)


def noise(dur, decay, hp=False):
    n = np.random.default_rng(int(dur * 1000)).uniform(-1, 1, int(dur * SR))
    if hp:
        n = np.diff(n, prepend=0)
    return n * np.exp(-decay * t_(dur))


def laser(dur=2.3):
    t = t_(dur)
    f = 900 + 500 * np.sin(2 * np.pi * 14 * t) + 250 * t
    ph = 2 * np.pi * np.cumsum(f) / SR
    return (np.sign(np.sin(ph)) * 0.4 + np.sin(ph * 2) * 0.4) * np.minimum(1, t * 30) * np.minimum(1, (dur - t) * 8)


def sweep(f0, f1, dur):
    t = t_(dur)
    ph = 2 * np.pi * np.cumsum(f0 + (f1 - f0) * t / dur) / SR
    return np.sin(ph) * np.minimum(1, t * 40) * np.minimum(1, (dur - t) * 20)


def sfx():
    m = np.zeros(TOTAL * SR)
    for at in (0.05, 0.75, 1.5):
        add(m, at, honk(1.25, 0.28), 0.35)
    add(m, 4.0, sweep(300, 900, 0.35), 0.25)          # head pops out
    add(m, 5.9, honk(2.0, 0.16), 0.2)
    add(m, 9.5, sweep(1400, 300, 0.9), 0.2)           # whistle falls
    add(m, 10.45, tone(2300, 0.5, 9, (1, .6, .4)), 0.3)
    add(m, 13.0, tone(55, 4.0, 0.7, (1, .5, .3)), 0.35)
    add(m, 21.8, noise(3.0, 0.1) * np.linspace(0, 1, 3 * SR) ** 3, 0.08)  # inhale
    for at in (25.35, 27.25):
        add(m, at, honk(0.9, 1.0), 0.6)
    add(m, 25.45, noise(1.4, 3.0, hp=True), 0.5)      # glass
    for i in range(34):                                # geese stand up
        add(m, 29.6 + (i % 17) * 0.11 + (i % 3) * 0.05, honk(0.8 + (i * 7 % 11) * 0.07, 0.22), 0.09)
    add(m, 37.2, noise(2.0, 0.3) * np.sin(np.pi * t_(2.0) / 2.0), 0.06)   # tray slides
    add(m, 39.4, tone(1760, 0.8, 4, (1, .4)), 0.15)
    for at in (44.0, 45.0, 46.0, 47.0, 48.0):
        add(m, at, tone(1200, 0.08, 40), 0.35)        # clock ticks
    add(m, 49.8, sweep(500, 800, 0.5), 0.15)
    add(m, 51.1, laser(), 0.22)
    add(m, 53.0, noise(0.5, 8), 0.45)
    for at in (55.35, 55.75, 56.15):
        add(m, at, tone(90, 0.25, 18, (1, .7)) + noise(0.25, 30) * 0.4, 0.8)
    add(m, 57.0, sweep(180, 420, 1.4) * (0.6 + 0.4 * np.sin(2 * np.pi * 23 * t_(1.4))), 0.1)  # creak
    add(m, 58.6, honk(0.45, 1.2), 0.7)
    return m


def music():
    """Bouncy plucked loop; drops out for the shadow reveal and the door."""
    m = np.zeros(TOTAL * SR)
    beat = 60 / 118
    roots = (45, 41, 48, 43)
    n = 0
    at = 0.0
    while at < TOTAL:
        if not (13.0 <= at < 19.0 or at >= 55.0):
            root = roots[(n // 8) % 4]
            hz = lambda note: 440 * 2 ** ((note - 69) / 12)
            add(m, at, tone(hz(root), beat * 0.9, 6, (1, .4, .2)), 0.5)
            add(m, at + beat / 2, tone(hz(root + (24, 27, 31, 36)[n % 4]), 0.3, 11, (1, .3)), 0.22)
            add(m, at + beat / 2, noise(0.05, 80, hp=True), 0.25)
            if n % 2 == 0:
                add(m, at, sweep(140, 45, 0.14), 0.55)
        at += beat
        n += 1
    return m


def narration(voice):
    m = np.zeros(TOTAL * SR)
    words = []
    for start, limit, text in LINES:
        for scale in (0.95, 0.85, 0.76, 0.68):
            cfg = SynthesisConfig(length_scale=scale)
            audio = np.concatenate([c.audio_float_array for c in voice.synthesize(text, cfg)])
            sr = voice.config.sample_rate
            voiced = np.where(np.abs(audio) > 0.01)[0]
            audio = audio[max(0, voiced[0] - 200): voiced[-1] + 800]
            if len(audio) / sr <= limit - start:
                break
        dur = len(audio) / sr
        audio = np.interp(np.arange(int(dur * SR)) / SR, np.arange(len(audio)) / sr, audio)
        add(m, start, audio / (np.abs(audio).max() + 1e-9), 0.9)
        # caption timing: share the line's duration by word length, with pauses at punctuation
        toks = text.split()
        weight = [len(re.sub(r"\W", "", w)) + 2 + (3 if w[-1] in ".," else 0) for w in toks]
        acc = start
        for w, k in zip(toks, weight):
            d = dur * k / sum(weight)
            words.append((acc, acc + d, w.upper()))
            acc += d
    return m, words


def chunks(words):
    out, cur = [], []
    for w in words:
        cur.append(w)
        if len(cur) == 3 or w[2][-1] in ".," or sum(len(x[2]) for x in cur) > 11:
            out.append(cur)
            cur = []
    if cur:
        out.append(cur)
    return out


def draw_caption(img, group, t, font_path):
    d = ImageDraw.Draw(img)
    size = 98
    while True:
        font = ImageFont.truetype(font_path, size)
        widths = [d.textlength(w[2], font=font) for w in group]
        total = sum(widths) + 26 * (len(group) - 1)
        if total <= 980 or size <= 50:
            break
        size -= 4
    x = (img.width - total) / 2
    for (s, e, w), wd in zip(group, widths):
        on = s <= t < e
        d.text((x, 1400 - (8 if on else 0)), w, font=font, fill=(255, 221, 40) if on else (255, 255, 255),
               stroke_width=10, stroke_fill=(15, 10, 25))
        x += wd + 26


def main(frames, voice_path, font, out):
    voice = PiperVoice.load(voice_path)
    nar, words = narration(voice)
    fx, mus = sfx(), music()
    duck = np.convolve((np.abs(nar) > 0.02).astype(float), np.ones(4410) / 4410, "same")
    mix = nar + fx * 0.8 + mus * 0.22 * (1 - 0.6 * np.clip(duck * 2, 0, 1))
    mix = np.tanh(mix * 1.1) * 0.89
    wav = out + ".wav"
    with wave.open(wav, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(SR)
        f.writeframes((mix * 32767).astype("<i2").tobytes())

    groups = chunks(words)
    enc = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "1080x1920", "-r", str(FPS),
         "-i", "-", "-i", wav, "-c:v", "libx264", "-crf", "19", "-preset", "medium", "-pix_fmt", "yuv420p",
         "-r", "30", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2", "-t", str(TOTAL),
         "-movflags", "+faststart", out], stdin=subprocess.PIPE)
    for i in range(TOTAL * FPS):
        t = i / FPS
        img = Image.open(os.path.join(frames, "f%04d.png" % i)).convert("RGB").resize((1080, 1920), Image.LANCZOS)
        for k, g in enumerate(groups):
            nxt = groups[k + 1][0][0] if k + 1 < len(groups) else TOTAL
            if g[0][0] <= t < min(nxt, g[-1][1] + 0.35):
                draw_caption(img, g, t, font)
                break
        if t > 59.5:
            img = Image.eval(img, lambda v, a=max(0, (60 - t) / 0.5): int(v * a))
        enc.stdin.write(img.tobytes())
    enc.stdin.close()
    if enc.wait():
        sys.exit("ffmpeg failed")
    os.remove(wav)


if __name__ == "__main__":
    main(*sys.argv[1:5])

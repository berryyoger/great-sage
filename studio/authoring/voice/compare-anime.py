"""Compare the Japanese 解 in the episode 11 Apple preview and a browser render.

Pass 48 kHz stereo WAV files (PCM16 or float32). The app WAV may include the
whole answer if it begins with the isolated marker. NumPy is required. --plot
additionally needs Pillow and a Korean font (--font).
"""
import argparse
import json
import struct
from pathlib import Path

import numpy as np

RATE = 48000
WIN = 480   # 10 ms
HOP = 96    # 2 ms


def read_wave(path):
    data = path.read_bytes()
    if data[:4] != b"RIFF" or data[8:12] != b"WAVE":
        raise ValueError(f"Expected a RIFF WAVE: {path}")
    pos = 12
    while pos + 8 <= len(data):
        tag, size = struct.unpack_from("<4sI", data, pos)
        pos += 8
        if tag == b"fmt ":
            codec, channels, rate, _, _, bits = struct.unpack_from("<HHIIHH", data, pos)
            if codec == 65534:
                codec, = struct.unpack_from("<H", data, pos + 24)
        if tag == b"data":
            if channels != 2 or rate != RATE or (codec, bits) not in [(1, 16), (3, 32)]:
                raise ValueError(f"Expected 48 kHz stereo PCM16 or float32: {path}")
            dtype = "<i2" if codec == 1 else "<f4"
            samples = np.frombuffer(data[pos:pos+size], dtype=dtype).astype(float)
            return samples.reshape(-1, 2) / (32768 if codec == 1 else 1)
        pos += size + (size % 2)
    raise ValueError(f"Missing audio data in {path}")


def bandpass(samples, low, high):
    spectrum = np.fft.rfft(samples)
    frequencies = np.fft.rfftfreq(len(samples), 1 / RATE)
    return np.fft.irfft(spectrum * ((frequencies >= low) & (frequencies <= high)), n=len(samples))


def levels(samples):
    energy = np.r_[0, np.cumsum(samples * samples)]
    starts = np.arange(0, len(samples) - WIN, HOP)
    db = 10 * np.log10(np.maximum((energy[starts + WIN] - energy[starts]) / WIN, 1e-16))
    return (starts + WIN / 2) / RATE, db


def vowel_pitch(mid, onset):
    # Restrict the estimate to highly periodic 40 ms windows near the vowel.
    y = bandpass(mid, 170, 4900)
    lags = np.arange(150, 301)
    estimates = []
    for t in np.arange(onset, onset + .18, .004):
        center = round(t * RATE)
        if center < 960 or center + 960 > len(y):
            continue
        window = y[center - 960:center + 960]
        x = window - window.mean()
        corr = [np.dot(x[:-n], x[n:]) / max(1e-12, np.linalg.norm(x[:-n]) * np.linalg.norm(x[n:])) for n in lags]
        peak = int(np.argmax(corr))
        if corr[peak] >= .68 and 0 < peak < len(lags)-1:
            estimates.append(RATE / lags[peak])
    return round(float(np.median(estimates)), 1) if estimates else None


def measure(samples):
    mid = samples.mean(axis=1)
    side = (samples[:, 0] - samples[:, 1]) / 2
    mid_band = bandpass(mid, 400, 5500)
    side_band = bandpass(side, 400, 5500)
    times, mid_db = levels(mid_band)
    _, side_db = levels(side_band)
    if max(mid_db) < -95 or max(side_db) < -95:
        raise ValueError("Cannot identify both the voice and its stereo field")
    mid_onset = times[np.flatnonzero(mid_db > max(mid_db) - 8)[0]]
    side_onset = times[np.flatnonzero(side_db > max(side_db) - 8)[0]]
    def last_side(level):
        return times[np.flatnonzero(side_db > max(side_db) + level)[-1]]
    metrics = {
        "voiced_f0_hz": vowel_pitch(mid, mid_onset),
        "side_rise_after_mid_ms": round(1000 * (side_onset - mid_onset)),
        "side_last_minus20_to_minus35_ms": round(1000 * (last_side(-35) - last_side(-20))),
        "side_to_mid_energy_db": round(float(10 * np.log10(np.sum(side_band**2) / np.sum(mid_band**2))), 1),
    }
    return times - mid_onset, mid_db - max(mid_db), side_db - max(mid_db), metrics


def plot(results, target, font_path):
    from PIL import Image, ImageDraw, ImageFont
    image = Image.new("RGB", (1320, 920), "#10171c")
    draw = ImageDraw.Draw(image)
    white, blue, soft = "#e6edec", "#73d2c4", "#a9babf"
    def text(x, y, value, size, color=white):
        draw.text((x, y), value, font=ImageFont.truetype(str(font_path), size), fill=color)
    text(48, 28, "일본어 「解」  ·  TV 애니메이션과 앱 음성", 38)
    text(49, 100, "48 kHz  ·  400–5500 Hz  ·  10 ms RMS  ·  2 ms 간격", 22, soft)
    text(51, 148, "가운데 성분  (L+R)/2", 19, white)
    text(358, 148, "좌우 차 성분  (L-R)/2", 19, blue)
    for row, (title, result) in enumerate(zip(("1기 11화 공식 미리보기", "앱의 일식 답변"), results)):
        times, mid, side, metrics = result
        y = 217 + row * 287
        text(51, y - 13, title, 24)
        text(470, y - 9, f"좌우 차 성분의 상승  +{metrics['side_rise_after_mid_ms']} ms      말끝 감쇠  {metrics['side_last_minus20_to_minus35_ms']} ms", 19, soft)
        left, top, right, bottom = 105, y+41, 1258, y+206
        draw.rectangle((left, top, right, bottom), fill="#172128")
        px = lambda t: left + (t + .025)/.525 * (right-left)
        py = lambda db: top + np.clip(-db / 65, 0, 1) * (bottom-top)
        for db in (0, -20, -40, -60):
            draw.line((left, py(db), right, py(db)), fill="#34434b")
            text(50, py(db)-12, str(db), 16, soft)
        for t in (0, .1, .2, .3, .4, .5):
            draw.line((px(t), top, px(t), bottom), fill="#34434b")
            text(px(t)-12, bottom + 7, str(round(t*1000)), 16, soft)
        for curve, color in ((mid, white), (side, blue)):
            mask = (times >= -.025) & (times <= .5)
            draw.line([(px(t), py(db)) for t,db in zip(times[mask],curve[mask])], fill=color, width=3)
    text(48, 787, "가로축은 가운데 성분이 자체 피크의 -8 dB를 처음 통과한 뒤의 시간(ms)입니다.", 19, soft)
    text(48, 822, "세로축은 가운데 성분의 피크 기준 dB입니다. 상승은 각 성분의 -8 dB, 감쇠는 좌우 차 성분의 마지막 -20→-35 dB입니다.", 17, soft)
    text(48, 859, "방송 믹스에는 대사, 배경, 음향이 겹칩니다. 좌우 차 성분은 이 구간의 스테레오 공간음을 비교하는 관측량입니다.", 17, soft)
    image.save(target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("preview", type=Path)
    parser.add_argument("answer", type=Path)
    parser.add_argument("--plot", type=Path)
    parser.add_argument("--font", type=Path, default=Path("C:/Windows/Fonts/malgun.ttf"))
    args = parser.parse_args()
    original = read_wave(args.preview)[round(5.43*RATE):round(5.96*RATE)]
    app = read_wave(args.answer)
    onset_times, onset_db = levels(app.mean(axis=1))
    active = np.flatnonzero(onset_db > -45)
    if not len(active):
        raise ValueError("No speech found in the app render")
    onset = onset_times[active[0]]
    app = app[max(0, round((onset-.04)*RATE)):round((onset+.76)*RATE)]
    results = [measure(original), measure(app)]
    print(json.dumps(dict(zip(("episode11", "app"), (r[-1] for r in results))), indent=2))
    if args.plot:
        plot(results, args.plot, args.font)

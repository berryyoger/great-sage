"""Compare three isolated 解 renders. Requires Python, NumPy and Pillow.

Inputs are the add-on voice.kai and old/new app marker stems rendered as
48 kHz PCM16 or float32 WAVs. See --help for the argument order.
"""

import argparse
import json
import struct
import wave
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont


RATE = 48000
LAGS = (164, 293, 447)
NAMES = ("애드온 원본", "조정 전", "조정 후")
COLORS = ("#eceee9", "#e6a876", "#66d7c9")


def read_wave(path):
    data = memoryview(path.read_bytes())
    if data[:4] != b"RIFF" or data[8:12] != b"WAVE":
        raise ValueError(f"{path} is not a RIFF WAVE file")
    pos = 12
    while pos + 8 <= len(data):
        kind = bytes(data[pos:pos + 4])
        size, = struct.unpack_from("<I", data, pos + 4)
        if kind == b"fmt ":
            codec, channels, rate, _, _, bits = struct.unpack_from("<HHIIHH", data, pos + 8)
            if codec == 65534:
                codec, = struct.unpack_from("<H", data, pos + 32)
        if kind == b"data":
            if rate != RATE or (codec, bits) not in [(1, 16), (3, 32)]:
                raise ValueError(f"{path} must be 48 kHz PCM16 or float32")
            dtype = "<i2" if codec == 1 else "<f4"
            samples = np.frombuffer(data[pos + 8:pos + 8 + size], dtype).astype(float)
            if codec == 1:
                samples /= 32768
            return samples.reshape(-1, channels)
        pos += 8 + size + size % 2
    raise ValueError(f"{path} contains no audio samples")


def echo_strength(samples):
    """Relative height of waveform-copy candidates, not an echo gain or IR."""
    n = 1 << (2 * len(samples) - 1).bit_length()
    spectrum = np.fft.rfft(samples - samples.mean(axis=0), n=n, axis=0)
    power = np.mean(abs(spectrum) ** 2, axis=1)
    frequencies = np.fft.rfftfreq(n, 1 / RATE)
    band = (frequencies >= 350) & (frequencies <= 6500)
    # Remove the broad speech spectral envelope before testing long lags.
    width = max(1, round(130 * n / RATE))
    smooth = np.convolve(power, np.ones(width) / width, mode="same")
    floor = smooth[band].max() * 1e-4
    coeff = np.fft.irfft(np.where(band, power / (smooth + floor), 0), n=n)
    coeff /= coeff[0]
    radius = round(RATE * 0.0005)
    peaks = []
    for ms in LAGS:
        i = round(ms / 1000 * RATE)
        peaks.append(float(abs(coeff[i - radius:i + radius + 1]).max()))
    return peaks


def measure(path):
    x = read_wave(path)
    win, hop = 480, 96  # 10 ms windows every 2 ms, mean power across channels
    energy = np.r_[0, np.cumsum(np.mean(x * x, axis=1))]
    starts = np.arange(0, len(x) - win + 1, hop)
    rms = np.sqrt(np.maximum((energy[starts + win] - energy[starts]) / win, 0))
    peak = rms.max()
    if peak == 0:
        raise ValueError(f"{path} is silent")
    db = 20 * np.log10(np.maximum(rms / peak, 1e-7))
    times = (starts + win / 2) / RATE
    onset = times[np.flatnonzero(db > -20)[0]]
    times -= onset
    ends = {level: float(times[np.flatnonzero(db > level)[-1]]) for level in (-20, -30, -40, -50, -60)}
    # Remove unused preroll and silent padding from the Web Audio render.
    active = np.flatnonzero(db > -85)
    a = max(0, starts[active[0]] - win)
    b = min(len(x), starts[active[-1]] + 2 * win)
    coeffs = echo_strength(x[a:b])
    report = {
        "last_crossing_ms_from_onset": {k: round(1000 * v) for k, v in ends.items()},
        "minus20_to_minus50_ms": round((ends[-50] - ends[-20]) * 1000),
        "autocorrelation_at_old_taps": {k: round(v, 3) for k, v in zip(LAGS, coeffs)},
    }
    return x / peak, onset, times, db, ends, report


def write_listening_comparison(series, path):
    """Preserve each stereo image and the same RMS reference as the plot."""
    clips = []
    for samples, onset, times, db, _, _ in series:
        start = max(0, round((onset - 0.055) * RATE))
        last = times[np.flatnonzero(db > -75)[-1]] + onset
        end = min(len(samples), round((last + 0.025) * RATE))
        clip = samples[start:end]
        if clip.shape[1] == 1:
            clip = np.repeat(clip, 2, axis=1)
        if clip.shape[1] != 2:
            raise ValueError("Listening comparison requires mono or stereo stems")
        clips.append(clip)
    gain = 0.8 / max(abs(clip).max() for clip in clips)
    gap = np.zeros((RATE // 2, 2), dtype="<i2")
    with wave.open(str(path), "wb") as output:
        output.setparams((2, 2, RATE, 0, "NONE", "uncompressed"))
        for index, clip in enumerate(clips):
            if index:
                output.writeframes(gap.tobytes())
            pcm = np.rint(clip * gain * 32767).astype("<i2")
            output.writeframes(pcm.tobytes())


def render(series, output, font):
    image = Image.new("RGB", (1470, 1040), "#10171e")
    d = ImageDraw.Draw(image)
    panel, ink, soft, grid = "#17212b", "#eef2ed", "#b0bfcb", "#354452"
    def label(x, y, text, size=19, color=ink, anchor="la"):
        d.text((x, y), str(text), font=ImageFont.truetype(str(font), size), fill=color, anchor=anchor)

    label(48, 28, "일본어 「解」  /  애드온 원본과 앱 음성", 40)
    label(50, 95, "같은 한마디를 48 kHz로 디코딩하고, 각각의 10 ms RMS 피크를 0 dB로 맞췄습니다.", 21, soft)
    for j, (name, color) in enumerate(zip(NAMES, COLORS)):
        x = 880 + j * 178
        d.line((x, 66, x + 28, 66), fill=color, width=4)
        label(x + 38, 51, name, 20)
    d.rounded_rectangle((40, 151, 1430, 518), 16, fill=panel)
    label(66, 169, "발화 시작에 맞춘 파형", 25)
    label(66, 211, "첫 -20 dB 통과를 0초로 정렬  ·  동일 진폭 축", 16, soft)
    left, right = 200, 1380
    start, end = -.04, 1.92
    def wave_x(t):
        return left + (t - start) / (end - start) * (right - left)
    for tick in (0, .3, .6, .9, 1.2, 1.5, 1.8):
        xx = wave_x(tick)
        d.line((xx, 252, xx, 462), fill=grid)
        label(xx, 475, f"{tick:g}", 16, soft, "ma")
    label(1400, 475, "초", 16, soft)
    common_scale = 31 / max(np.max(abs(item[0])) for item in series)
    for row, (x, onset, _, _, _, _) in enumerate(series):
        cy = 285 + 72 * row
        label(65, cy, NAMES[row], 21, COLORS[row], "lm")
        d.line((left, cy, right, cy), fill=grid)
        for px in range(left, right):
            dt = (end - start) / (right - left)
            a = int((onset + start + (px - left) * dt) * RATE)
            b = int((onset + start + (px - left + 1) * dt) * RATE)
            if a < 0 or b > len(x):
                continue
            values = x[a:b]
            # Uniform scale, all channels retained, max absolute sample does not set gain.
            y1 = cy - values.max() * common_scale
            y2 = cy - values.min() * common_scale
            d.line((px, y1, px, y2), fill=COLORS[row])

    d.rounded_rectangle((40, 540, 865, 933), 16, fill=panel)
    label(67, 560, "말끝에서 사라지는 속도", 25)
    label(67, 605, "마지막 -20 dB 통과를 다시 0초로 정렬", 16, soft)
    label(441, 562, "-20 → -50 dB", 16, soft)
    for i, result in enumerate(series):
        value = result[-1]["minus20_to_minus50_ms"]
        label(441 + i * 105, 597, f"{value} ms", 19, COLORS[i])
    l, r, top, bottom = 117, 834, 665, 878
    dx = lambda t: l + (r-l) * t / 1.16
    dy = lambda db: top + (bottom-top) * (-16-db) / 50
    for threshold in (-20, -30, -40, -50, -60):
        yy = dy(threshold)
        d.line((l, yy, r, yy), fill=grid)
        label(l - 11, yy, f"{threshold}", 16, soft, "rm")
    label(l - 11, 652, "dB", 15, soft, "rm")
    for t in (0, .2, .4, .6, .8, 1):
        xx = dx(t)
        d.line((xx, top, xx, bottom), fill=grid)
        label(xx, 889, f"{t:g}", 16, soft, "ma")
    label(826, 889, "초", 16, soft)
    for row in (1, 0, 2):
        _, _, times, db, ends, _ = series[row]
        t = times - ends[-20]
        pts = []
        for ts, level in zip(t, db):
            if ts < 0 or ts > 1.16 or level < -66:
                if len(pts) > 1:
                    d.line(pts, fill=COLORS[row], width=3)
                pts = []
                continue
            pts.append((dx(ts), dy(min(level, -16))))
        if len(pts) > 1:
            d.line(pts, fill=COLORS[row], width=3)

    d.rounded_rectangle((883, 540, 1430, 933), 16, fill=panel)
    label(905, 560, "이전 에코 시점의 반복 강도", 25)
    label(905, 605, "백색화 자기상관 절댓값  ·  0에 가까울수록 약함", 16, soft)
    columns = (918, 1130, 1248, 1363)
    for j, title in enumerate(("", "164 ms", "293 ms", "447 ms")):
        label(columns[j], 665, title, 17, soft, "la" if j == 0 else "ma")
    for row, result in enumerate(series):
        y = 708 + row * 52
        label(columns[0], y, NAMES[row], 20, COLORS[row])
        coeffs = result[-1]["autocorrelation_at_old_taps"]
        for j, key in enumerate(LAGS, 1):
            label(columns[j], y, f"{coeffs[key]:.3f}", 21, COLORS[row], "ma")
    d.line((907, 858, 1404, 858), fill=grid)
    label(905, 882, "350–6500 Hz  ·  각 지연 시각 ±0.5 ms 내 최댓값", 16, soft)
    label(49, 961, "원본은 Great Sage 0.0.7.1의 voice.kai입니다. 앱은 같은 대사의 합성 발화와 음성 효과만 측정했습니다.", 18, soft)
    label(49, 996, "원본의 무가공 트랙이 없어, 감쇠 곡선에는 발성 자체의 말끝과 녹음에 포함된 잔향이 함께 들어 있습니다.", 17, soft)
    image.save(output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("reference", "before", "after"):
        parser.add_argument(key, type=Path)
    parser.add_argument("--plot", type=Path, help="output PNG path")
    parser.add_argument("--listen", type=Path,
                        help="write a level-matched WAV montage of the three markers in input order")
    parser.add_argument("--font", type=Path, default=Path("C:/Windows/Fonts/malgun.ttf"),
                        help="path to a Korean TrueType font for --plot")
    args = parser.parse_args()
    series = [measure(path) for path in (args.reference, args.before, args.after)]
    print(json.dumps({k: v[-1] for k, v in zip(("reference", "before", "after"), series)}, indent=2))
    if args.plot:
        render(series, args.plot, args.font)
    if args.listen:
        write_listening_comparison(series, args.listen)

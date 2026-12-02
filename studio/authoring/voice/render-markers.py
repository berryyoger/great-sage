"""Render the two dry, normal-speed Japanese cue markers with Praat PSOLA.

Requires numpy and praat-parselmouth (0.4.7 used for the released files).
Run python render-markers.py from any directory. Both originals are stock
Supertonic 3 F1 takes (opener.wav: かい。 and mon-take.wav: もん。).
Use --only mon to rebuild the question opening alone.
"""
from pathlib import Path
import argparse
import wave

import numpy as np
import parselmouth
from parselmouth.praat import call, run

HERE = Path(__file__).resolve().parent
RATE = 44100
LEAD = 0.065
# Relative positions in the original active span and offsets in semitones.
# 解 keeps the short attack and slight lift on /a/, then releases into /i/.
# 問 lifts the center of /o/ before releasing into the closing nasal.
MARKERS = {
    "kai": ("opener.wav", 0.252, -13.0,
            [(0, 2.0), (.27, 2.0), (.50, 2.65), (.67, 2.45), (.84, 1.95), (1, 1.40)]),
    "mon": ("mon-take.wav", 0.290, -14.5,
            [(0, 1.0), (.20, 1.45), (.38, 2.4), (.55, 2.75), (.67, 2.95), (.82, 3.6), (1, 3.2)]),
}


def active_span(samples):
    width = round(.006 * RATE)
    power = np.convolve(samples * samples, np.ones(width) / width, mode="same")
    active = np.flatnonzero(power > 10 ** (-48 / 10))
    return int(active[0]), int(active[-1]) + 1


def resonance_band(samples, edges):
    # A smooth, zero-phase passband avoids displacing the existing vowel pulses.
    pad = round(.060 * RATE)
    padded = np.pad(samples, pad)
    frequencies = np.fft.rfftfreq(len(padded), 1 / RATE)
    opening = np.clip((frequencies - edges[0]) / (edges[1] - edges[0]), 0, 1)
    closing = np.clip((edges[3] - frequencies) / (edges[3] - edges[2]), 0, 1)
    window = np.sin(.5 * np.pi * opening) ** 2 * np.sin(.5 * np.pi * closing) ** 2
    return np.fft.irfft(np.fft.rfft(padded) * window, n=len(padded))[pad:-pad]


def reinforce_vowel(clip, name):
    # Windows were aligned to these edited takes. Leave the /k/ burst and the
    # opening and closing nasals of /moN/ completely dry.
    if name == "kai":
        times, presence_db, lower_db = (.129, .149, .263, .300), 1.8, -25
    else:
        times, presence_db, lower_db = (.149, .168, .236, .267), 1.2, -31
    clock = np.arange(clip.size) / RATE
    envelope = np.interp(clock, times, [0, 1, 1, 0], left=0, right=0)
    envelope = .5 - .5 * np.cos(np.pi * envelope)

    # Derive both layers from this marker. Only a narrow band of the lowered
    # PSOLA copy reaches the mix, below the vowel formants and consonants.
    sound = parselmouth.Sound(clip, RATE)
    manipulation = call(sound, "To Manipulation", .005, 95, 365)
    pitch = call(manipulation, "Extract pitch tier")
    call(pitch, "Multiply frequencies", 0, sound.duration, .5)
    call([manipulation, pitch], "Replace pitch tier")
    run("random_initializeWithSeedUnsafelyButPredictably (581)")
    lower = call(manipulation, "Get resynthesis (overlap-add)").values[0]
    lower = resonance_band(lower, (62, 78, 131, 162))
    core = resonance_band(clip, (125, 162, 243, 315))
    rms_ratio = np.linalg.norm(clip * envelope) / np.linalg.norm(lower * envelope)
    body = clip + envelope * core * (10 ** (presence_db / 20) - 1)
    undertone = envelope * lower * rms_ratio * 10 ** (lower_db / 20)
    # Both polarities have the same sub-band energy. Use the one that leaves
    # the most peak headroom without running the consonant through a limiter.
    return min((body + undertone, body - undertone), key=lambda x: np.max(np.abs(x)))


def render(name):
    source, duration, target_db, curve = MARKERS[name]
    sound = parselmouth.Sound(str(HERE / source))
    if sound.sampling_frequency != RATE:
        sound = sound.resample(RATE, 50)
    first, last = active_span(sound.values[0])
    manipulation = call(sound, "To Manipulation", .005, 100, 370)
    original = call(manipulation, "Extract pitch tier")
    pitch = call("Create PitchTier", name, 0, sound.duration)
    points, offsets = np.asarray(curve).T
    for index in range(1, call(original, "Get number of points") + 1):
        t = call(original, "Get time from index", index)
        hz = call(original, "Get value at index", index)
        position = (t * RATE - first) / (last - first)
        offset = np.interp(position, points, offsets)
        call(pitch, "Add point", t, hz * 2 ** (offset / 12))
    call([manipulation, pitch], "Replace pitch tier")

    target = round(duration * RATE)
    stretch = target / (last - first)
    for _ in range(8):
        tier = call("Create DurationTier", name, 0, sound.duration)
        call(tier, "Add point", sound.duration / 2, stretch)
        call([manipulation, tier], "Replace duration tier")
        # PSOLA uses random windows in unvoiced intervals. Fix their selection.
        run("random_initializeWithSeedUnsafelyButPredictably (581)")
        result = call(manipulation, "Get resynthesis (overlap-add)").values[0].copy()
        begin, end = active_span(result)
        clock = (np.arange(result.size) - begin) / (end - begin)
        if name == "kai":
            articulation = np.interp(clock, [0, .10, .27, .58, .86, 1], [.7, .7, 0, .25, 0, -.8])
        else:
            articulation = np.interp(clock, [0, .14, .42, .74, 1], [-.5, -.2, .25, 0, -.6])
        result *= 10 ** (articulation / 20)
        rms = np.sqrt(np.mean(result[begin:end] ** 2))
        result *= min(10 ** (target_db / 20) / rms, .87 / np.max(np.abs(result)))
        begin, end = active_span(result)
        if abs((end - begin) - target) <= round(.0015 * RATE):
            break
        stretch *= target / (end - begin)
    else:
        raise RuntimeError(f"{name}: could not reach target duration")

    # Keep the natural release and a little pre-roll for the unvoiced consonant.
    lead, trail = round(LEAD * RATE), round(.030 * RATE)
    pad = np.pad(result, (lead, trail))
    clip = pad[begin:lead + end + trail].copy()
    fade = round(.004 * RATE)
    clip[:fade] *= np.linspace(0, 1, fade)
    clip[-fade:] *= np.linspace(1, 0, fade)
    return reinforce_vowel(clip, name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=HERE.parents[2] / "assets")
    parser.add_argument("--only", choices=MARKERS)
    args = parser.parse_args()
    output = args.output
    output.mkdir(parents=True, exist_ok=True)
    for name in [args.only] if args.only else MARKERS:
        samples = render(name)
        with wave.open(str(output / (name + ".wav")), "wb") as writer:
            writer.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
            writer.writeframes(np.round(samples * 32767).astype("<i2").tobytes())
        start, end = active_span(samples)
        print(f"{name}: onset={start / RATE:.4f}, end={end / RATE:.4f}, length={len(samples) / RATE:.4f}")


if __name__ == "__main__":
    main()

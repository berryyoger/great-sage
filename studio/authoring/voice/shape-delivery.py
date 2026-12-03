"""Shape the Japanese readings after the studio edit. Requires numpy, av and praat-parselmouth.

The studio renderer calls this as its final step. To independently shape an
unprocessed master: python shape-delivery.py eclipse original.mp3 polished.mp3
"""
import argparse
from pathlib import Path

import av
import numpy as np
import parselmouth
from parselmouth.praat import call
from narration_tempo import brisk_narration


RATE = 44100
BODY_START = 0.80  # The marker and its decay precede this point.

# (studio-master time in seconds, pitch change in semitones, emphasis in dB).
# Interpolate the offsets over the synthesized reading's original pitch accents.
PHRASES = {
    "eclipse": [
        (0.94, 0, 0), (1.10, -0.7, -0.3), (1.34, 0, 0),
        (1.58, 0.5, 0), (1.83, 0, 0), (2.12, 0.8, 0.2),
        (2.31, 0.2, 0), (2.50, 1.0, 0.3), (2.82, 0.2, 0),
        (3.00, 0.4, 0), (3.16, 1.6, 0.3), (3.26, 0, 0),
        # 光を carries the object; 遮る carries the explanation.
        (3.62, 0, 0), (3.96, -0.7, -0.5), (4.19, -0.4, -0.4),
        (4.36, 1.8, 0.6), (4.53, 2.2, 1.0), (4.78, 1.2, 0.3),
        # Let the voiced part of ためです descend into its unvoiced ending.
        (4.94, 2.5, 0.5), (5.03, 1.9, 0.2), (5.12, 0.9, 0),
        (5.20, 0, -0.4), (5.38, 0, 0),
    ],
    "weight": [
        # Bring どちらも into the same phrase as the answer 同じ.
        (0.95, 0, 0), (1.18, -1.2, -0.6), (1.40, 0, 0),
        (1.55, 1.0, 0.3), (1.71, 2.4, 0.9), (1.86, 1.6, 0.7),
        (2.04, 0.8, 0.1), (2.23, 0.4, 0), (2.38, -0.5, -0.4),
        (2.49, 0, 0), (2.77, 0, 0), (2.93, -0.6, -0.4),
        (3.21, -0.3, -0.2), (3.53, 0.5, 0), (3.66, 0, 0),
        (3.99, -0.8, -0.4), (4.22, -0.8, -0.3), (4.48, 0.5, 0),
        # Give 相当 a small pitch reset before the falling します.
        (4.66, 0.8, 0.2), (4.85, 2.3, 0.9), (5.06, 1.9, 0.6),
        (5.20, 1.5, 0.3), (5.32, 1.1, 0), (5.43, -0.5, -0.4),
        (5.57, 0, 0),
    ],
}


def read_master(path):
    with av.open(str(path)) as container:
        stream = container.streams.audio[0]
        if stream.codec_context.sample_rate != RATE or stream.codec_context.channels != 2:
            raise ValueError("Expected a 44.1 kHz stereo studio master")
        convert = av.AudioResampler(format="fltp", layout="stereo", rate=RATE)
        frames = [out.to_ndarray() for frame in container.decode(stream) for out in convert.resample(frame)]
        frames.extend(out.to_ndarray() for out in convert.resample(None))
    return np.concatenate(frames, axis=1)


def shape(master, scene):
    start = round(BODY_START * RATE)
    body = master[:, start:]
    times, offsets, gains = np.array(PHRASES[scene]).T
    mono = parselmouth.Sound(body.mean(axis=0), RATE)
    manipulation = call(mono, "To Manipulation", 0.01, 120, 390)
    original = call(manipulation, "Extract pitch tier")
    adjusted = call("Create PitchTier", scene, 0, mono.duration)
    voiced_frames = []
    for i in range(1, call(original, "Get number of points") + 1):
        t = call(original, "Get time from index", i)
        pitch = call(original, "Get value at index", i)
        semitones = np.interp(t + BODY_START, times, offsets, left=0, right=0)
        call(adjusted, "Add point", t, pitch * 2 ** (semitones / 12))
        voiced_frames.append(t)
    if not voiced_frames:
        raise ValueError("Could not find voiced speech in the body")
    call([manipulation, adjusted], "Replace pitch tier")

    # Use the same pulses in L/R to preserve the stereo image. Keep the recorded
    # consonants and silence: overlaps are blended only around voiced frames.
    clock = np.arange(body.shape[1]) / RATE
    voiced = np.zeros(len(clock), dtype=bool)
    for t in voiced_frames:
        voiced[max(0, round((t - .008) * RATE)):round((t + .008) * RATE)] = True
    fade = np.hanning(round(.011 * RATE) | 1)
    wet = np.convolve(voiced, fade / fade.sum(), mode="same")
    gain = 10 ** (np.interp(clock + BODY_START, times, gains, left=0, right=0) / 20)
    result = master.copy()
    for channel, samples in enumerate(body):
        call([parselmouth.Sound(samples, RATE), manipulation], "Replace original sound")
        resynth = call(manipulation, "Get resynthesis (overlap-add)").values[0]
        result[channel, start:] = samples + wet * (gain * resynth - samples)
    # Match the body energy before encoding. The opening keeps its original gain.
    result[:, start:] *= np.sqrt(np.mean(body**2) / np.mean(result[:, start:]**2))
    return result


def write_mp3(path, samples):
    with av.open(str(path), "w") as container:
        stream = container.add_stream("libmp3lame", rate=RATE)
        stream.layout = "stereo"
        stream.bit_rate = 256000
        for start in range(0, samples.shape[1], 1152):
            block = np.ascontiguousarray(samples[:, start:start + 1152])
            frame = av.AudioFrame.from_ndarray(block, format="fltp", layout="stereo")
            frame.sample_rate = RATE
            for packet in stream.encode(frame):
                container.mux(packet)
        for packet in stream.encode(None):
            container.mux(packet)


def pace_master(master):
    # Both archived edits start the body at .948 s. Preserve the marker, its
    # original decay, and the body onset used when the player splits the master.
    split = round(.948 * RATE)
    return np.concatenate((master[:, :split], brisk_narration(master[:, split:], RATE)), axis=1)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scene", choices=PHRASES)
    parser.add_argument("master", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.master.resolve() == args.output.resolve():
        parser.error("Use a separate output so the source master can be reproduced")
    write_mp3(args.output, pace_master(shape(read_master(args.master), args.scene)))

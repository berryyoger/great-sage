"""Encode the four mono Supertonic F1 takes used by the segmented presets.

Generate eclipse-disk.wav with synthesize.py, then run this file. The other
three source takes are already in this directory. The player sets playback
level and shapes endings and room reflections once for both presets and live speech.
"""
import argparse
from pathlib import Path
import tempfile
import wave

import av
import numpy as np
from narration_tempo import brisk_narration


HERE = Path(__file__).resolve().parent
SECTIONS = {
    "eclipse-condition": "eclipse-first.wav",
    "eclipse-result": "eclipse-disk.wav",
    "weight-comparison": "weight-first.wav",
    "weight-result": "weight-last.wav",
}


def encode(source, output):
    with wave.open(str(source)) as reader:
        if (reader.getnchannels(), reader.getsampwidth(), reader.getframerate()) != (1, 2, 44100):
            raise ValueError(f"Expected mono 44.1 kHz PCM16 in {source}")
        rate = reader.getframerate()
        pcm = np.frombuffer(reader.readframes(reader.getnframes()), dtype="<i2").astype(np.float32) / 32768
        speech = brisk_narration(pcm.reshape(1, -1), rate)
        with av.open(str(output), "w") as container:
            stream = container.add_stream("libmp3lame", rate=rate)
            stream.layout = "mono"
            stream.bit_rate = 160000
            for start in range(0, speech.shape[1], 1152):
                block = np.ascontiguousarray(speech[:, start:start + 1152])
                frame = av.AudioFrame.from_ndarray(block, format="fltp", layout="mono")
                frame.sample_rate = rate
                for packet in stream.encode(frame):
                    container.mux(packet)
            for packet in stream.encode(None):
                container.mux(packet)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--takes", type=Path, default=HERE / "build" / "new-takes",
                        help="synthesize.py output directory containing eclipse-disk.wav")
    parser.add_argument("--output", type=Path, default=HERE.parents[2] / "assets")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=args.output) as staging:
        for section, take in SECTIONS.items():
            directory = args.takes if section == "eclipse-result" else HERE
            encode(directory / take, Path(staging) / (section + ".mp3"))
        for section in SECTIONS:
            filename = section + ".mp3"
            (Path(staging) / filename).replace(args.output / filename)


if __name__ == "__main__":
    main()

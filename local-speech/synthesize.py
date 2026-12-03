"""Read one UTF-8 {"spoken": "..."} request and write a mono PCM WAV to stdout."""
from contextlib import redirect_stdout
import io
import json
from pathlib import Path
import re
import sys
import wave

import numpy as np
import sherpa_onnx as sherpa


MODEL = Path(__file__).resolve().parents[1] / ".local-tts" / "sherpa-onnx-supertonic-3-tts-int8-2026-05-11"
HIRAGANA = str.maketrans({code: code - 0x60 for code in range(0x30A1, 0x30F7)})


def load_voice():
    network = sherpa.OfflineTtsSupertonicModelConfig(
        duration_predictor=str(MODEL / "duration_predictor.int8.onnx"),
        text_encoder=str(MODEL / "text_encoder.int8.onnx"),
        vector_estimator=str(MODEL / "vector_estimator.int8.onnx"),
        vocoder=str(MODEL / "vocoder.int8.onnx"),
        tts_json=str(MODEL / "tts.json"),
        unicode_indexer=str(MODEL / "unicode_indexer.bin"),
        voice_style=str(MODEL / "voice.bin"),
    )
    config = sherpa.OfflineTtsConfig(model=sherpa.OfflineTtsModelConfig(
        supertonic=network, num_threads=3, provider="cpu"))
    if not config.validate():
        raise RuntimeError("Model files are unavailable")
    return sherpa.OfflineTts(config)


def japanese_clauses(text):
    # Open JTalk supplies contextual readings for place names, dates, counters
    # and kanji. Keep ordinary kana and particles in their written Japanese form.
    import pyopenjtalk
    clause = ""
    for node in pyopenjtalk.run_frontend(text):
        surface = node["string"]
        token = surface
        if (node["pos"] != "記号" or surface.isalnum()) and node["read"] != "*":
            if not re.fullmatch(r"[ぁ-ゖァ-ヺー]+", surface):
                token = node["read"].translate(HIRAGANA)
        # In particular restore the original 。 、 and ？, which share pause
        # readings in the dictionary. Keep each call within the model's context.
        if clause and len(clause) + len(token) > 100:
            yield clause
            clause = ""
        clause += token
        if surface in ("。", "！", "？", "!", "?") or (surface in ("、", ",") and len(clause) > 48):
            yield clause
            clause = ""
    if clause:
        yield clause


def synthesize(spoken, marker=False):
    clauses = [s for s in japanese_clauses(spoken) if any(c.isalnum() for c in s)]
    if not clauses:
        raise ValueError("No speakable text")
    voice = load_voice()
    generation = sherpa.GenerationConfig()
    generation.sid = 0  # Stock F1, as used in the authored 解 recording.
    generation.speed = .95 if marker else 1.07
    generation.num_steps = 16
    generation.extra = {"lang": "ja", "seed": "32"}
    output = io.BytesIO()
    with wave.open(output, "wb") as wav:
        wav.setparams((1, 2, voice.sample_rate, 0, "NONE", "not compressed"))
        for i, clause in enumerate(clauses):
            audio = voice.generate(clause, generation)
            samples = np.asarray(audio.samples, dtype=np.float32)
            active = np.flatnonzero(np.abs(samples) >= .003)
            if not active.size or not np.isfinite(samples).all():
                raise RuntimeError("Synthesis returned empty audio")
            rate = voice.sample_rate
            start = max(0, active[0] - round(.030 * rate))
            end = min(samples.size, active[-1] + round(.055 * rate))
            samples = samples[start:end].copy()
            ramp = min(len(samples) // 2, round(.004 * rate))
            if ramp:
                samples[:ramp] *= np.linspace(0, 1, ramp)
                samples[-ramp:] *= np.linspace(1, 0, ramp)
            if i:
                wav.writeframesraw(bytes(2 * round(.075 * rate)))
            wav.writeframesraw(np.round(np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())
    return output.getvalue()


def main():
    request = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    spoken = request.get("spoken") if isinstance(request, dict) else None
    if not isinstance(spoken, str) or not spoken.strip() or len(spoken) > 1800:
        raise ValueError("Invalid speech request")
    # Third-party diagnostics must never enter the binary stdout protocol.
    with redirect_stdout(sys.stderr):
        data = synthesize(spoken.strip(), marker=request.get("marker") is True)
    sys.stdout.buffer.write(data)


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, ValueError) as exc:
        print("Local Japanese synthesis failed:", type(exc).__name__, file=sys.stderr)
        sys.exit(1)

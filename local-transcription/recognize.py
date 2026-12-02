"""Offline Korean speech recognition for a short browser microphone recording."""
import io
import json
import os
from pathlib import Path
import sys

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
import av
import numpy as np
from faster_whisper import WhisperModel


MODEL = Path(__file__).resolve().parent.parent / ".local-stt" / "model"
FORMATS = {"webm": "matroska", "ogg": "ogg", "mp4": "mov"}
RATE = 16000


def read_audio(data, extension):
    chunks = []
    length = 0
    resampler = av.AudioResampler(format="s16", layout="mono", rate=RATE)
    with av.open(io.BytesIO(data), format=FORMATS[extension], options={"protocol_whitelist": "pipe"}) as container:
        for frame in container.decode(audio=0):
            frame.pts = None
            for output in resampler.resample(frame):
                length += output.samples
                if length > 22 * RATE:
                    raise ValueError("duration")
                chunks.append(output.to_ndarray().reshape(-1))
        for output in resampler.resample(None):
            chunks.append(output.to_ndarray().reshape(-1))
    if not chunks:
        raise ValueError("empty")
    return np.concatenate(chunks).astype(np.float32) / 32768.0


def recognize():
    data = sys.stdin.buffer.read(1024 * 1024 + 1)
    if len(data) > 1024 * 1024:
        return {"status": 413, "error": "녹음 파일이 너무 큽니다."}
    try:
        audio = read_audio(data, sys.argv[1])
    except (av.FFmpegError, IndexError, ValueError, KeyError):
        return {"status": 422, "error": "녹음을 읽지 못했습니다. 20초 이내로 다시 질문해 주세요."}
    if np.max(np.abs(audio)) < 0.004:
        return {"text": ""}
    model = WhisperModel(str(MODEL), device="cpu", compute_type="int8", cpu_threads=min(os.cpu_count() or 1, 4), local_files_only=True)
    segments, _ = model.transcribe(audio, language="ko", beam_size=3, temperature=0, condition_on_previous_text=False)
    return {"text": " ".join(s.text.strip() for s in segments).strip()}


if __name__ == "__main__":
    print(json.dumps(recognize(), ensure_ascii=True))

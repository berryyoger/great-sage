"""Install the offline Japanese F1 voice with python local-speech/setup.py."""
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.request
import venv
import wave


HERE = Path(__file__).resolve().parent
STATE = HERE.parent / ".local-tts"
PYTHON = STATE / "venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
RELEASE = "sherpa-onnx-supertonic-3-tts-int8-2026-05-11"
URL = f"https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/{RELEASE}.tar.bz2"
SHA256 = "82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427"
# SHA-256 of the ordered file digests from that same release.
MODEL_FINGERPRINT = "fb38303cf10a47d15ae79c75af16121de54abd8a3006ce71abd3a670141b70a5"
FILES = (
    "duration_predictor.int8.onnx", "text_encoder.int8.onnx", "vector_estimator.int8.onnx",
    "vocoder.int8.onnx", "tts.json", "unicode_indexer.bin", "voice.bin", "LICENSE", "README.md",
)


def install_model():
    model = STATE / RELEASE
    if all((model / name).is_file() for name in FILES):
        fingerprint = hashlib.sha256()
        for name in FILES:
            with (model / name).open("rb") as source:
                fingerprint.update(hashlib.file_digest(source, "sha256").digest())
        if fingerprint.hexdigest() == MODEL_FINGERPRINT:
            return
    with tempfile.TemporaryDirectory(dir=STATE) as tmp:
        staging = Path(tmp)
        archive = staging / "model.tar.bz2"
        with urllib.request.urlopen(URL, timeout=120) as source, archive.open("wb") as dest:
            shutil.copyfileobj(source, dest)
        with archive.open("rb") as source:
            if hashlib.file_digest(source, "sha256").hexdigest() != SHA256:
                raise RuntimeError("The downloaded model does not match the official release digest")
        expected = {f"{RELEASE}/{name}": name for name in FILES}
        with tarfile.open(archive, "r|bz2") as bundle:
            for entry in bundle:
                name = expected.get(entry.name)
                if name is None:
                    continue
                if not entry.isfile():
                    raise ValueError(f"Expected a regular model file: {name}")
                with bundle.extractfile(entry) as source, (staging / name).open("wb") as dest:
                    shutil.copyfileobj(source, dest)
        if not all((staging / name).is_file() for name in FILES):
            raise RuntimeError("Incomplete Japanese voice archive")
        model.mkdir(exist_ok=True)
        for name in FILES:
            os.replace(staging / name, model / name)


def main():
    if sys.version_info < (3, 11):
        sys.exit("Python 3.11 or later is required.")
    STATE.mkdir(exist_ok=True)
    if not PYTHON.exists():
        venv.EnvBuilder(with_pip=True).create(STATE / "venv")
    subprocess.run([
        str(PYTHON), "-I", "-m", "pip", "install", "--only-binary=:all:",
        "--disable-pip-version-check", "--index-url", "https://pypi.org/simple",
        "sherpa-onnx==2.0.3", "pyopenjtalk-plus[onnxruntime]==0.4.1.post10", "numpy>=1.26,<3",
    ], check=True)
    install_model()
    # Exercise the full WAV protocol and the Japanese dictionary before
    # publishing the readiness marker used by the local HTTP bridge.
    result = subprocess.run([str(PYTHON), "-I", str(HERE / "synthesize.py")],
                            input=json.dumps({"spoken": "音声の確認です。"}).encode(),
                            stdout=subprocess.PIPE, check=True)
    with wave.open(io.BytesIO(result.stdout)) as wav:
        if wav.getframerate() != 44100 or wav.getnframes() <= 4410:
            raise RuntimeError("Japanese synthesis verification failed")
    with tempfile.NamedTemporaryFile(mode="w", encoding="ascii", dir=STATE, delete=False) as temp:
        temp.write(f"{RELEASE}\n")
    os.replace(temp.name, STATE / "ready")
    print("Offline Japanese Supertonic F1 synthesis is ready.")


if __name__ == "__main__":
    main()

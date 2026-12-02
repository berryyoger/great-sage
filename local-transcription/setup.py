"""Install the optional Korean offline transcriber: python local-transcription/setup.py"""
import os
from pathlib import Path
import subprocess
import sys
import venv


ROOT = Path(__file__).resolve().parent.parent
STATE = ROOT / ".local-stt"
PYTHON = STATE / "venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
REVISION = "536b0662742c02347bc0e980a01041f333bce120"


def main():
    if not PYTHON.exists():
        venv.EnvBuilder(with_pip=True).create(STATE / "venv")
    subprocess.run([
        str(PYTHON), "-m", "pip", "install", "--only-binary=:all:", "--no-cache-dir",
        "--disable-pip-version-check", "--index-url", "https://pypi.org/simple",
        "faster-whisper==1.2.1", "av==16.1.0",
    ], check=True)
    # Only this installation step contacts the upstream model repository.
    setup_model = """
import sys
from huggingface_hub import snapshot_download
from faster_whisper import WhisperModel
directory, revision = sys.argv[1:]
snapshot_download('Systran/faster-whisper-small', revision=revision, token=False, local_dir=directory,
                  allow_patterns=['model.bin', 'config.json', 'tokenizer.json', 'vocabulary.txt'])
WhisperModel(directory, device='cpu', compute_type='int8', local_files_only=True)
"""
    env = {**os.environ, "HF_HOME": str(STATE / "cache"), "HF_HUB_DISABLE_TELEMETRY": "1",
           "HF_HUB_DISABLE_IMPLICIT_TOKEN": "1"}
    subprocess.run([str(PYTHON), "-I", "-c", setup_model, str(STATE / "model"), REVISION], env=env, check=True)
    (STATE / "ready").write_text(REVISION + "\n", encoding="ascii")
    print("Offline Korean transcription is ready.")


if __name__ == "__main__":
    main()

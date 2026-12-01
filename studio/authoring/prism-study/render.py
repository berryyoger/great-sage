"""Render three optical passes in Blender, then combine them into a transparent WebP."""
import os
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parent
for name, index in [('red', '1.514'), ('green', '1.523'), ('blue', '1.535')]:
    env = {**os.environ, 'PRISM_NAME': name, 'PRISM_IOR': index}
    env.setdefault('PRISM_SAMPLES', '90')
    subprocess.run([env.get('BLENDER', 'blender'), '-b', '-t', '5', '--python-exit-code', '1', '--python', str(root/'studio.py')], env=env, check=True)
subprocess.run([sys.executable, str(root/'finish.py')], check=True)

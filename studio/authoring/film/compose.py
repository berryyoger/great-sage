import numpy as np,subprocess, argparse
from pathlib import Path
from scipy.io import wavfile
d=Path(__file__).resolve().parent; sr=48000
args=argparse.ArgumentParser()
args.add_argument('eclipse',type=Path)
args.add_argument('weight',type=Path)
answers=args.parse_args()
(d/'build').mkdir(exist_ok=True)
length=20.70;out=np.zeros((round(length*sr),2),dtype=np.float32)
for p,t,g in [(d/'question-eclipse.wav',.16,1), (answers.eclipse,2.5,1), (d/'question-weight.wav',9.16,1), (answers.weight,14.10,1)]:
  raw=subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(p),'-ac','2','-ar',str(sr),'-f','f32le','-']); x=np.frombuffer(raw,'<f4').reshape((-1,2));i=round(t*sr);out[i:i+len(x)]=x*g
  print(p.name,t,len(x)/sr,round(20*np.log10(np.max(abs(x))),2))
wavfile.write(d/'build'/'mixed.wav',sr,(out*32767).clip(-32768,32767).astype(np.int16))

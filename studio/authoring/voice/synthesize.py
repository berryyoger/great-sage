from pathlib import Path
import wave, time
import sherpa_onnx as s
import numpy as np
import argparse
parser=argparse.ArgumentParser(description='Synthesize editable Japanese takes with the stock F1 voice.')
parser.add_argument('model_dir',type=Path)
parser.add_argument('--output',type=Path,default=Path(__file__).resolve().parent/'build'/'new-takes')
parser.add_argument('--only',nargs='+',choices=['opener','mon-take','ryo','ze','hi','eclipse-first','eclipse-last','eclipse-disk','weight-first','weight-last'],help='Generate only the named takes')
args=parser.parse_args()
model=args.model_dir
args.output.mkdir(parents=True,exist_ok=True)
def path(filename): return str(model/filename)
c=s.OfflineTtsConfig(model=s.OfflineTtsModelConfig(supertonic=s.OfflineTtsSupertonicModelConfig(duration_predictor=path('duration_predictor.int8.onnx'),text_encoder=path('text_encoder.int8.onnx'),vector_estimator=path('vector_estimator.int8.onnx'),vocoder=path('vocoder.int8.onnx'),tts_json=path('tts.json'),unicode_indexer=path('unicode_indexer.bin'),voice_style=path('voice.bin')),num_threads=3,provider='cpu'))
assert c.validate()
tts=s.OfflineTts(c)
gen=s.GenerationConfig()
gen.sid=0
gen.num_steps=16
phrases=[
 ('opener','かい。',.97,32),
 ('mon-take','もん。',.97,32),
 ('ryo','りょう。',.97,32),
 ('ze','ぜ。',.97,32),
 ('hi','ひ。',.97,32),
 ('eclipse-first','月が太陽と地球の間に入り、',.97,32),
 ('eclipse-last','そのひかりを さえぎる ためです。',.84,81),
 ('eclipse-disk','たいようのいちぶやぜんぶが隠れるためです。',.93,47),
 ('weight-first','どちらも同じ重さです。',.92,32),
 ('weight-last','せんグラムは、いちキログラムに相当します。',.92,32),
]
for name, text, speed, seed in phrases:
 if args.only and name not in args.only: continue
 gen.speed=speed
 gen.extra={'lang':'ja','seed':str(seed)}
 start=time.monotonic()
 audio=tts.generate(text,gen)
 rate=audio.sample_rate
 samples=np.asarray(audio.samples)
 nonquiet=np.where(np.abs(samples)>0.005)[0]
 assert len(nonquiet)
 samples=samples[max(0,nonquiet[0]-int(rate*0.024)):min(len(samples),nonquiet[-1]+int(rate*0.070))]
 samples=samples.copy()
 samples[:int(rate*0.003)]*=np.linspace(0,1,int(rate*0.003))
 samples[-int(rate*0.018):]*=np.linspace(1,0,int(rate*0.018))
 samples*=min(1.65,0.87/max(abs(samples)))
 with wave.open(str(args.output/(name+'.wav')),'wb') as out:
  out.setparams((1,2,rate,0,'NONE','not compressed'));out.writeframes(np.int16(np.clip(samples,-1,1)*32767).tobytes())
 print(name,len(samples)/rate,'sec',rate,'Hz','time',round(time.monotonic()-start,2),flush=True)

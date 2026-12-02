from pathlib import Path
import numpy as np
from scipy.io.wavfile import read,write
from scipy.signal import fftconvolve,butter,sosfilt
import subprocess, sys
import argparse, json, os
root=Path(__file__).resolve().parent
args=argparse.ArgumentParser(description='Build the original Japanese prosody and room mix.')
args.add_argument('scene',choices=['eclipse','weight'])
args.add_argument('--output',type=Path,default=root/'build')
args.add_argument('--warp',type=Path,default=root/('warp.exe' if os.name=='nt' else 'warp'))
opts=args.parse_args()
preset=json.loads((root/'timing.json').read_text())[opts.scene]
p=opts.output.resolve()/opts.scene
w=p/'warped'; w.mkdir(parents=True,exist_ok=True)
sr=44100
def warp(name,src,windows):
 fs,x=read(root/(opts.scene+'-'+name+'.wav')); assert fs==sr; x=x.astype(np.float32)/32768
 orig=np.round(np.array([0]+src+[len(x)/sr])*sr).astype('uint32')
 dest=np.round(np.cumsum([0,src[0]]+windows+[len(x)/sr-src[-1]])*sr).astype('uint32')
 np.savetxt(w/(name+'.map'),np.c_[orig,dest],fmt='%d')
 x.tofile(w/(name+'.raw'))
 subprocess.run([str(opts.warp.resolve()), str(w/(name+'.map')), str(w/(name+'.raw')), str(w/(name+'.out'))],check=True)
 out=np.fromfile(w/(name+'.out'),dtype=np.float32)
 write(w/(name+'.wav'),sr,out);return out
def edges(a):
 e=np.convolve(a*a,np.ones(round(sr*.006))/round(sr*.006),'same')
 ix=np.flatnonzero(e>10**(-48/10));return ix[0],ix[-1]+1
def rms(x):return np.sqrt(np.mean(x*x))
def opener(duration):
 # The short marker was cut with a floor-rounded six-millisecond window.
 def marker_edges(samples):
  window=int(sr*.006)
  energy=np.convolve(samples*samples,np.ones(window)/window,'same')
  indices=np.flatnonzero(energy>10**(-48/10))
  return int(indices[0]),int(indices[-1]+1)
 fs,x=read(root/'opener.wav')
 assert fs==sr
 a=x.astype(np.float64)/32768
 a=np.pad(a,round(sr*.22)); target=round(duration*sr)
 lo,hi=marker_edges(a)
 speed=(hi-lo)/target
 for i in range(4):
  f=f'rubberband=tempo={speed:.8f}:pitch=1:formant=preserved:pitchq=quality:transients=crisp'
  raw=subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-f','f32le','-ar',str(sr),'-ac','1','-i','pipe:','-af',f,'-f','f32le','pipe:'],input=a.astype('<f4').tobytes(),capture_output=True,check=True).stdout
  out=np.frombuffer(raw,dtype='<f4').astype('float64')
  lo,hi=marker_edges(out)
  if abs((hi-lo)-target)<int(sr*.012):break
  speed *= (hi-lo)/target
 # Preserve low-level consonants on either side of the measured active interval.
 lead=int(sr*.014); trail=int(sr*.026)
 sub=out[max(0,lo-lead):min(len(out),hi+trail)].copy()
 sub[:lead]*=np.linspace(0,1,lead)
 sub[-trail:]*=np.linspace(1,0,trail)
 return sub
first, last = [warp(name,preset[name]['source_boundaries_s'],preset[name]['target_intervals_s']) for name in ('first','last')]
intro=opener(.280)
clips=[intro,first,last];start=[.065]
for x,gap in zip(clips,preset['silence_s']):
 b,e=edges(x);start.append(start[-1]+(e-b)/sr+gap)
end=start[-1]+(edges(last)[1]-edges(last)[0])/sr
dry=np.zeros(round((end+.54)*sr));rvin=dry.copy()
for i,x in enumerate(clips):
 b,e=edges(x); at=round(start[i]*sr)-b; dry[at:at+len(x)]=x; rvin[at:at+len(x)]=x*(.64 if i==0 else 1)
def room(seed):
 rng=np.random.default_rng(seed)
 t=np.arange(round(sr*.53))/sr; ir=np.zeros_like(t)
 for i,(delay,gain) in enumerate([(.019,.58),(.027,.42),(.039,.35),(.052,.27),(.068,.19),(.083,.13)]):
  ir[round(sr*(delay+(0 if not i else rng.uniform(-.0018,.0018))))]=gain*rng.choice([-1,1])
 decay=np.maximum(0,t-.019)
 noise=rng.normal(0,1,len(t))*np.minimum(1,decay/.022)*np.exp(-np.log(1000)*decay/.422)
 noise[t<.019]=0
 return ir+.055*sosfilt(butter(3,[230,5300],btype='bandpass',fs=sr,output='sos'),noise)
impulses=[room(i) for i in (13,48)]
wet=np.stack([fftconvolve(rvin,i,'full')[:len(dry)] for i in impulses],axis=-1)
body=slice(round(start[1]*sr),round(end*sr));wet*=10**(-15/20)*rms(dry[body])/rms(wet[body])
write(p/'mix.wav',sr,(dry[:,None]+wet).astype(np.float32))
print('source dry edges',[(round(edges(x)[0]/sr,4),round(edges(x)[1]/sr,4)) for x in clips])
print('active starts',start,'ends',end,'wet',20*np.log10(rms(wet[body])/rms(dry[body])))
for ir in impulses:
 edc=np.cumsum(ir[::-1]**2)[::-1]; y=10*np.log10(np.maximum(1e-18,edc/edc.max())); cond=(y< -5)&(y> -35)
 print('predelay',np.flatnonzero(ir)[0]/sr,'T30 estimate',-60/np.polyfit(t:=np.arange(len(ir))[cond]/sr,y[cond],1)[0])

(p/'cue-direct-seconds.json').write_text(json.dumps([[round(float(t),4),round(float(t+(edges(x)[1]-edges(x)[0])/sr),4)] for x,t in zip(clips,start)],indent=2))
def run(cmd):return subprocess.run(cmd,capture_output=True,check=True).stderr.decode()
ff=['ffmpeg','-hide_banner','-loglevel','error','-y']
run(ff+['-i',str(p/'mix.wav'),'-af','volume=7dB,alimiter=limit=0.81:attack=5:release=50:level=false:latency=true','-c:a','pcm_f32le',str(p/'limited.wav')])
gain=0
for i in range(5):
 run(ff+['-i',str(p/'limited.wav'),'-af',f'volume={gain:.3f}dB','-c:a','libmp3lame','-b:a','256k',str(p/'master.mp3')])
 m=run(['ffmpeg','-hide_banner','-i',str(p/'master.mp3'),'-af','loudnorm=I=-13:LRA=7:TP=-1:print_format=json','-f','null','-'])
 loud=json.JSONDecoder().raw_decode(m[m.rindex('{'):])[0];delta=-12.92-float(loud['input_i'])
 if abs(delta)<=.02:break
 gain+=delta
print(loud['input_i'],loud['input_tp'],flush=True)
subprocess.run([sys.executable, str(root/'shape-delivery.py'), opts.scene,
                str(p/'master.mp3'), str(p/'final.mp3')], check=True)

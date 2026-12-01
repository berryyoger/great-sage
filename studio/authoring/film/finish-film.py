from pathlib import Path
import json,subprocess,sys
base=Path(__file__).resolve().parent / 'build'
out=base/'question-to-answer.mp4'
cmd=['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(base/'film-video.mp4'),'-i',str(base/'mixed.wav'),'-map','0:v','-map','1:a','-c:v','copy','-c:a','aac','-b:a','256k','-ar','48000','-metadata','title=대현자 · 두 질문','-metadata:s:a:0','language=mul','-metadata:s:a:0','handler_name=한국어 질문 · 日本語の回答','-movflags','+faststart',str(out)]
subprocess.run(cmd,check=True)
p=json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-show_entries','format=duration:stream=index,codec_name,width,height,nb_read_frames,avg_frame_rate,duration,channels,sample_rate','-of','json',str(out)]))
print(json.dumps(p,ensure_ascii=False,indent=2))
v,a=p['streams'];assert (v['codec_name'],v['width'],v['height'],v['avg_frame_rate'],v['nb_read_frames'])==('h264',1920,1080,'30/1','621')
assert a['codec_name']=='aac' and a['channels']==2 and round(float(p['format']['duration']),2)==20.70
subprocess.run(['ffmpeg','-v','error','-i',str(out),'-map','0:v','-map','0:a','-f','null','-'],check=True)

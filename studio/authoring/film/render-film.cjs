const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const fs=require('node:fs');
const base=__dirname+'/';
const output=base+'build/';
fs.mkdirSync(output,{recursive:true});
const meta={answer1:2.50,q2:9.00,answer2:14.10,end:20.70};
const fps=30;
const posterTimes=[0.95,3.00,5.25,7.55,11.5,14.36,16.85,18.70];
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH && {executablePath:process.env.CHROMIUM_PATH}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 try{
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
  page.on('pageerror',e=>{throw e});
  await page.setContent('<html lang="ko"><meta charset="utf-8"><body style="margin:0;background:#101114"></body></html>');
  await page.addScriptTag({content:fs.readFileSync(base+'film.js','utf8')});
  const imgs={};for(const name of ['sun','earth','moon']) imgs[name]='data:image/png;base64,'+fs.readFileSync(base+'assets/'+name+'.png').toString('base64');
  await page.evaluate(async images=>{window.renderFilm=await makeFilm(images);await document.fonts.ready},imgs);
  let frames=Math.round(meta.end*fps);
  const frame=async t=>Buffer.from(await page.evaluate(({t,meta})=>window.renderFilm(t,meta),{t,meta}),'base64');
  for(let i=0;i<posterTimes.length;i++)fs.writeFileSync(output+'plate-'+i+'.jpg',await frame(posterTimes[i]));
  if(process.argv.includes('--stills'))return;
  const ff=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-framerate',String(fps),'-f','image2pipe','-c:v','mjpeg','-i','pipe:0','-an','-c:v','libx264','-crf','16','-preset','fast','-threads','4','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart',output+'film-video.mp4'],{stdio:['pipe','ignore','inherit']});
  const done=once(ff,'close');
  for(let i=0;i<frames;i++){
    const buf=await frame(i/fps);if(!ff.stdin.write(buf))await once(ff.stdin,'drain');
    if(i%120===0)console.log('Rendered',i,'of',frames);
  }
  ff.stdin.end();const [code]=await done;if(code!==0)throw Error('Video encode failed '+code);
  console.log('Encoded',frames,'frames');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});

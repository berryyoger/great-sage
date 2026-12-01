// One timeline drives both the browser study and the exported film.
const svgNS = 'http://www.w3.org/2000/svg';
function radialMarks(target, count, inner, length, spread) {
  const marks = document.querySelector(target);
  for (let i = 0; i < count; i++) {
    const theta = i * Math.PI * 2 / count;
    const variation = (1 + Math.sin(i * 2.76 + .83) * Math.cos(i * .33)) / 2;
    const end = inner + length + variation * spread;
    const line = document.createElementNS(svgNS, 'path');
    line.setAttribute('d', 'M' + (Math.cos(theta)*inner) + ' ' + (Math.sin(theta)*inner) +
      'L' + (Math.cos(theta)*end) + ' ' + (Math.sin(theta)*end));
    line.setAttribute('opacity', String(.2 + variation * .36));
    marks.append(line);
  }
}
radialMarks('#sunTicks', 64, 165, 5, 8);
radialMarks('#rays', 175, 134, 2, 63);
const film = gsap.timeline({paused:true, defaults:{ease:'power2.out'}});
const hidden = ['#verdict','#question','#diagram','#totality','#out','#core','#rings','#pulse','#geometry','#labels','#shadow','#earth','#moon','#clause','#endLine','#spot'];
film.set(hidden,{opacity:0},0)
  .set('#core, #rings, #pulse, #spot, #occultor',{transformOrigin:'50% 50%'},0)
  .set('#core',{scale:.2},0)
  .set('#rings',{scale:.83},0)
  .fromTo('#question',{opacity:0,y:9},{opacity:1,y:0,duration:.22},.12)
  .to('#core',{opacity:1,scale:1,duration:.15},.78)
  .to('#rings',{opacity:1,scale:1,duration:.32},.81)
  .fromTo('#pulse',{scale:.89,opacity:.9},{scale:1.75,opacity:0,duration:.75},.83)
  .to('#question',{opacity:0,duration:.16},1.88)
  .to('#rings',{scale:1.06,opacity:.55,duration:.24},1.9)
  .set('#verdict',{opacity:1},2.12)
  .set('#diagram',{opacity:1},2.49)
  .fromTo('#sun',{attr:{transform:'translate(440 0) scale(0.49)'}},
    {attr:{transform:'translate(0 0) scale(1)'},duration:.66,ease:'power3.inOut'},2.49)
  .fromTo('#earth',{opacity:0,x:1360},{opacity:1,x:1300,duration:.45},2.91)
  .fromTo('#moon',{opacity:0,y:-94},{opacity:1,y:0,duration:1.15,ease:'power2.inOut'},3.23)
  .to('#clause',{opacity:1,duration:.16},3.03)
  .to('#labels',{opacity:1,duration:.33},3.32)
  .to('#geometry',{opacity:1,duration:.45},4.05)
  .to('#shadow',{opacity:1,duration:.44},4.32)
  .to('#spot',{opacity:1,duration:.12},4.62)
  .set('#totality',{opacity:1},5.69)
  .fromTo('#occultor',{x:-109,y:-3},{x:.3,y:-.2,duration:1.50,ease:'power2.out'},5.69)
  .to('#endLine',{opacity:1,duration:.24},6.06)
  .to('#out',{opacity:1,duration:.56,ease:'power2.inOut'},8.44);
const sound = new Audio('eclipse-audio-ja-fx.mp3');
const button = document.getElementById('restart');
sound.preload = 'auto';
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
function displayFrame() {
  if (!reduced.matches) {
    film.time(sound.currentTime);
  } else {
    // Keep meaningful stills while removing motion between the spoken clauses.
    film.time(sound.currentTime < 2.8 ? 1.35 : sound.currentTime < 5.9 ? 4.98 : 7.6);
  }
}
sound.addEventListener('playing', () => {
  gsap.ticker.add(displayFrame);
  displayFrame();
  button.textContent = '처음부터 듣기';
});
sound.addEventListener('pause', () => gsap.ticker.remove(displayFrame));
sound.addEventListener('ended', () => {
  gsap.ticker.remove(displayFrame);
  film.time(reduced.matches ? 4.98 : 1.35);
  button.textContent = '다시 듣기';
});
button.addEventListener('click', async () => {
  sound.currentTime = 0;
  try {
    await sound.play();
  } catch {
    button.textContent = '음성 재생 재시도';
  }
});
film.time(reduced.matches ? 4.98 : 1.35);

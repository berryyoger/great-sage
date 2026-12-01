import { createWakeListener } from './voice.js';
import { mountOrb } from './orb.js';

const el = id => document.getElementById(id);
const orb = mountOrb(el('orb'));
const audio = new Audio();
const options = { session: 'sage:turns:1', mute: 'sage:mute:1' };
function readStorage(storage, key, fallback) {
  try { return JSON.parse(window[storage].getItem(key)) ?? fallback; } catch { return fallback; }
}
function writeStorage(storage, key, data) {
  try { window[storage].setItem(key, JSON.stringify(data)); } catch { /* Private browsing can disable storage. */ }
}
const saved = readStorage('sessionStorage', options.session, []);
let turns = Array.isArray(saved) ? saved.filter(item => typeof item?.question === 'string' && typeof item?.answer === 'string').slice(-24) : [];
let micOn = false;
let micState = 'off';
let phase = '';
let request = null;
let speechRequest = null;
let audioURL = null;
let readyForReplay = false;
let muted = readStorage('localStorage', options.mute, false) === true;
let currentQuestion = '';
let localSpeech = null;
let micPreferenceChanged = false;
const states = {
  off: ['마이크 꺼짐', '“대현자”라고 불러주세요', '처음 한 번 마이크를 허용하면 목소리로 질문할 수 있습니다.'],
  waiting: ['호출 대기', '“대현자”라고 불러주세요', '이름을 부른 다음, 궁금한 것을 말씀하세요.'],
  listening: ['질문 듣는 중', '듣고 있습니다', '말을 마치면 잠시 뒤 답변을 시작합니다.'],
  thinking: ['분석 중', '질문을 분석하고 있습니다', '질문의 맥락과 답을 정리하고 있습니다.'],
  preparing: ['음성 준비 중', '답변을 준비했습니다', '곧 음성으로 들려드립니다.'],
  speaking: ['음성 응답 중', '응답하고 있습니다', '화면에서 답변과 보충 설명을 함께 확인하세요.'],
};
function setText(id, message) {
  const target = el(id);
  if (target.textContent !== message) target.textContent = message;
}
function drawState() {
  const state = phase || micState;
  const [status,title,hint] = states[state] || states.off;
  document.body.dataset.state = state;
  setText('status', status);
  setText('heroTitle', title);
  setText('heroHint', listener.supported ? hint : '이 브라우저에서는 텍스트로 질문할 수 있습니다. 음성 호출은 지원되는 Chrome에서 이용해 주세요.');
  const toggle = el('micEnable');
  toggle.setAttribute('aria-pressed', String(micOn));
  const label = toggle.querySelector('[data-label], .btn-label, span:last-child');
  if (label) label.textContent = micOn ? '마이크 끄기' : '마이크 사용 허용';
  else toggle.textContent = micOn ? '마이크 끄기' : '마이크 사용 허용';
  toggle.disabled = !listener.supported;
  orb.setState(state === 'preparing' ? 'thinking' : state);
  const stop = el('stopSpeech');
  stop.hidden = !(phase === 'speaking' || phase === 'preparing' || readyForReplay || phase === 'thinking');
  stop.textContent = readyForReplay ? '음성 듣기' : phase === 'thinking' ? '분석 취소' : '음성 중지';
}
function notice(message) { setText('feedback', message); }
function showReport(report) {
  setText('answerMark', report.kind === 'clarify' ? '問' : '解');
  setText('headline', report.headline);
  setText('answer', report.spoken);
  el('details').replaceChildren(...report.details.map(text => {
    const line = document.createElement('li'); line.textContent = text; return line;
  }));
}
function clearAudio() {
  speechRequest?.abort(); speechRequest = null;
  if (localSpeech) {
    localSpeech.onend = localSpeech.onerror = localSpeech.onstart = null;
    localSpeech = null; window.speechSynthesis?.cancel();
  }
  audio.onended = audio.onerror = audio.onplaying = null;
  audio.pause();
  audio.removeAttribute('src');
  if (audioURL) { URL.revokeObjectURL(audioURL); audioURL = null; }
  readyForReplay = false;
}
function finishSpeech() {
  clearAudio();
  phase = '';
  listener.resume();
  drawState();
}
function cancelTurn() {
  request?.abort(); request = null;
  finishSpeech();
}
async function jsonError(response, fallback) {
  try { return (await response.json()).error || fallback; } catch { return fallback; }
}
async function playSpeech() {
  readyForReplay = false;
  listener.pause();
  try { await audio.play(); }
  catch {
    if (!audioURL || muted) return;
    readyForReplay = true;
    phase = ''; listener.resume(); drawState();
    notice('브라우저가 자동 재생을 일시 중지했습니다. ‘음성 듣기’를 누르면 들을 수 있습니다.');
  }
}
async function narrate(report) {
  clearAudio();
  if (muted) { phase = ''; listener.resume(); drawState(); return; }
  phase = 'preparing'; drawState();
  const controller = new AbortController();
  speechRequest = controller;
  try {
    const response = await fetch('/api/speak', {method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,
      body:JSON.stringify({spoken: (report.kind === 'clarify' ? '문. ' : '해. ') + report.spoken})});
    if (!response.ok) throw new Error(await jsonError(response, '음성을 재생할 수 없습니다.'));
    const clip = await response.blob();
    if (controller.signal.aborted) return;
    audioURL = URL.createObjectURL(clip);
    audio.src = audioURL;
    audio.onplaying = () => { phase = 'speaking'; notice(''); drawState(); };
    audio.onended = finishSpeech;
    audio.onerror = () => { finishSpeech(); notice('이 기기에서 음성을 재생하지 못했습니다. 화면에서 답변을 확인하세요.'); };
    await playSpeech();
  } catch (e) {
    if (controller.signal.aborted) return;
    finishSpeech(); notice(e.message || '음성 연결을 확인해 주세요.');
  }
}
function showClockTest() {
  const time = new Intl.DateTimeFormat('ko-KR', {hour:'numeric', minute:'2-digit', timeZone:'Asia/Seoul'}).format(new Date());
  const spoken = '현재 한국 시각은 ' + time.replace(/(\d+):(\d+)/u, (_,h,m)=>h+'시 '+Number(m)+'분') + '입니다.';
  showReport({kind:'answer',headline:time,spoken,details:['한국 표준시 · 기기 시계로 계산한 호출 테스트']});
  phase=''; drawState();
  if (muted || !window.speechSynthesis || !window.SpeechSynthesisUtterance) { listener.resume(); return; }
  const utterance = new SpeechSynthesisUtterance('해. ' + spoken);
  utterance.lang = 'ko-KR'; utterance.rate = 0.96;
  const koVoice = speechSynthesis.getVoices().find(v=>v.lang.toLowerCase().startsWith('ko'));
  if (koVoice) utterance.voice=koVoice;
  localSpeech=utterance; phase='preparing'; drawState();
  utterance.onstart=()=>{phase='speaking';drawState();};
  utterance.onend=finishSpeech;
  utterance.onerror=()=>{finishSpeech();notice('한국어 기기 음성을 재생하지 못했습니다. 화면에서 결과를 확인하세요.');};
  window.speechSynthesis.speak(utterance);
}
async function ask(text) {
  const q = text.trim();
  if (!q) return;
  cancelTurn();
  listener.pause();
  currentQuestion = q;
  phase = 'thinking'; drawState();
  document.body.dataset.hasQuestion = 'true';
  setText('question', q); setText('answerMark', '問'); setText('headline','분석 중'); setText('answer','');
  el('details').replaceChildren(); notice('');
  const controller = new AbortController();
  request = controller;
  try {
    const response = await fetch('/api/ask', {method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json'},
      body: JSON.stringify({question:q, history:turns.slice(-6).map(({question,answer})=>({question,answer}))})});
    if (!response.ok) {
      const failure=await response.json().catch(()=>({}));
      const clockQuestion=/^(?:지금|현재|한국|한국표준시|서울|은|이|여기|시각|시간|몇|시|인지|야|예요|에요|인가요|입니까|알려|말해|줘|줄래|주세요|되었어|됐어|됐나요|[\s?.,!])+$/u;
      if (failure.code==='missing_key' && clockQuestion.test(q) && /몇\s*시/u.test(q)) {
        request=null; showClockTest(); return;
      }
      throw new Error(failure.error || '답변을 받지 못했습니다.');
    }
    const report = await response.json();
    if (controller.signal.aborted) return;
    request = null;
    showReport(report);
    turns.push({question:q,answer:report.spoken,headline:report.headline,details:report.details,kind:report.kind});
    turns = turns.slice(-24); writeStorage('sessionStorage',options.session,turns);
    await narrate(report);
  } catch (e) {
    if (controller.signal.aborted) return;
    request = null; phase = '';
    setText('headline','응답을 받을 수 없습니다'); setText('answer',e.message || '연결을 확인하고 다시 시도해 주세요.');
    listener.resume(); drawState();
  }
}
const listener = createWakeListener({
  onState(state) { micState = state; drawState(); if (state === 'listening') notice(''); },
  onTranscript(text) { setText('question',text || (micState === 'listening' ? '질문을 말씀하세요.' : currentQuestion || '아직 질문이 없습니다.')); },
  onQuestion(text) { void ask(text); },
  onError(message) { micOn=false; micState='off'; writeStorage('localStorage','sage:mic',false); drawState(); notice(message); },
});
el('micEnable').addEventListener('click', () => {
  micPreferenceChanged=true;
  if (micOn) { micOn=false; listener.stop(); }
  else { if (phase) listener.pause(); micOn=true; notice(''); listener.start(); }
  writeStorage('localStorage','sage:mic',micOn);
  drawState();
});
el('form').addEventListener('submit', event => {
  event.preventDefault();
  const input = el('input');
  if (!input.value.trim()) { input.focus(); return; }
  const value = input.value; input.value=''; void ask(value);
});
el('stopSpeech').addEventListener('click', () => {
  if (readyForReplay) { void playSpeech(); return; }
  const wasThinking = phase === 'thinking';
  cancelTurn();
  if (wasThinking) { setText('headline','분석을 취소했습니다'); setText('answer',''); }
});
function showHistory() {
  const list = el('historyList');
  list.replaceChildren();
  if (!turns.length) { const p = document.createElement('p'); p.textContent='이 탭에서 나눈 대화가 여기에 표시됩니다.'; list.append(p); }
  for (const turn of [...turns].reverse()) {
    const entry=document.createElement('article');
    const heading=document.createElement('h3'); heading.textContent=turn.question;
    const body=document.createElement('p'); body.textContent=turn.answer;
    entry.append(heading,body); list.append(entry);
  }
  el('clearHistory').disabled=!turns.length;
}
const mute = el('mute'); mute.checked=muted;
mute.addEventListener('change', () => {
  muted=mute.checked; writeStorage('localStorage',options.mute,muted);
  if (muted && (phase === 'speaking' || phase === 'preparing' || readyForReplay)) finishSpeech();
});
el('historyButton').onclick=()=>{showHistory();el('historyDialog').showModal();};
el('settingsButton').onclick=()=>{el('settingsDialog').showModal(); void checkStatus();};
el('clearHistory').onclick=()=>{turns=[];writeStorage('sessionStorage',options.session,[]);showHistory();};
document.querySelectorAll('[data-close]').forEach(button=>button.onclick=()=>button.closest('dialog')?.close());
document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('click',e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom) dialog.close();}}));
async function checkStatus() {
  try { const r=await fetch('/api/status'); if(!r.ok) throw new Error(); const {configured}=await r.json(); el('connectionNote').hidden=configured; setText('apiStatus', configured ? '연결됨' : 'API 키 연결 대기'); }
  catch { setText('apiStatus','연결 확인 필요'); }
}
if (turns.length) {
  const last=turns.at(-1); currentQuestion=last.question;
  const currentReport={kind:last.kind || 'answer', headline:last.headline || '',spoken:last.answer,details:Array.isArray(last.details)?last.details:[]};
  document.body.dataset.hasQuestion='true';setText('question',currentQuestion);showReport(currentReport);
}
window.addEventListener('pagehide',()=>{request?.abort();clearAudio();listener.stop();micOn=false;micState='off';phase='';});
async function restoreMic() {
  if (!listener.supported || micOn || readStorage('localStorage','sage:mic',false)!==true) return;
  try {
    const permission=await navigator.permissions.query({name:'microphone'});
    if (permission.state === 'granted' && !micPreferenceChanged && !micOn && !document.hidden && !phase) {
      micOn=true; listener.start(); drawState();
    }
  } catch { /* Some browsers require a gesture to open the microphone each visit. */ }
}
window.addEventListener('pageshow',()=>{drawState();void restoreMic();});
void checkStatus();
drawState();

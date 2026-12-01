import { createWakeListener } from './voice.js';
import { mountOrb } from './orb.js';
import { mountStage } from './stage.js';
import { matchPreset, examples } from './presets.js';
import { createPlayer } from './playback.js';

const el = id => document.getElementById(id);
const orb = mountOrb(el('orb'));
const stage = mountStage(el('stage'));
const sessionKey = 'sage:turns:1';
const micKey = 'sage:mic';
const muteKey = 'sage:mute:1';

function stored(storage, key, fallback) {
  try { return JSON.parse(window[storage].getItem(key)) ?? fallback; }
  catch { return fallback; }
}
function save(storage, key, value) {
  try { window[storage].setItem(key, JSON.stringify(value)); }
  catch { /* Private browsing can disable storage. */ }
}
function text(id, value) {
  const node = el(id);
  if (node.textContent !== value) node.textContent = value;
}

const saved = stored('sessionStorage', sessionKey, []);
let history = Array.isArray(saved) ? saved.filter(turn =>
  typeof turn?.question === 'string' && typeof turn?.answer === 'string'
).slice(-6).map(({ question, answer }) => ({ question, answer })) : [];
let muted = stored('localStorage', muteKey, false) === true;
let micOn = false;
let micChanged = false;
let micState = 'off';
let phase = '';
let turn = null;
let lastCue = -1;

const states = {
  off: ['마이크 꺼짐', '“대현자”라고 불러주세요', '처음 한 번 마이크를 허용하면 목소리로 질문할 수 있습니다.'],
  waiting: ['호출 대기', '“대현자”라고 불러주세요', '이름을 부른 다음 질문하세요.'],
  listening: ['듣는 중', '듣고 있습니다', '질문을 말씀하세요.'],
  thinking: ['분석 중', '질문을 분석하고 있습니다', ''],
  preparing: ['응답 준비 중', '응답을 준비하고 있습니다', ''],
  speaking: ['응답 중', '응답하고 있습니다', ''],
  blocked: ['재생 대기', '음성 재생을 기다리고 있습니다', ''],
  complete: ['응답 완료', '응답을 마쳤습니다', ''],
};
function render() {
  const state = phase || micState;
  const [status, title, hint] = states[state];
  document.body.dataset.state = state;
  document.body.dataset.muted = String(muted);
  text('status', status);
  text('heroTitle', title);
  text('heroHint', state === 'off' && !listener.supported
    ? '이 브라우저에서는 텍스트로 질문할 수 있습니다.' : hint);
  const mic = el('micEnable');
  mic.disabled = !listener.supported;
  mic.setAttribute('aria-pressed', String(micOn));
  text('micEnable', micOn ? '마이크 끄기' : '마이크 사용 허용');
  el('mute').setAttribute('aria-pressed', String(muted));
  text('mute', muted ? '음소거 해제' : '음소거');
  const stop = el('stopSpeech');
  stop.hidden = !phase;
  if (phase) {
    const labels = { thinking: '분석 취소', preparing: '중지', speaking: '중지', blocked: '음성 재생', complete: '다시 재생' };
    text('stopSpeech', labels[phase]);
  }
  orb.setState(({ preparing: 'thinking', blocked: 'waiting', complete: micState })[state] || state);
}
function setPhase(next) {
  if (phase !== next) { phase = next; render(); }
}
function setView(name) { document.body.dataset.view = name; }
function idle() {
  setView('idle');
  document.body.dataset.cue = 'body';
  stage.idle();
}
function resetTurn() {
  const previous = turn;
  turn = null;
  previous?.controller.abort();
  player.stop();
  lastCue = -1;
  text('subtitle', '');
  text('feedback', '');
}
function paintCue(index, progress) {
  if (!turn?.report) return;
  if (phase === 'preparing' && (index >= 0 || progress > 0)) setPhase('speaking');
  if (index !== lastCue) {
    lastCue = index;
    const cue = turn.report.cues[index];
    const intro = index === 0 && /^(?:解|問|答|かい|もん)[。．.!?？]*$/u.test(cue?.ja.trim() || '');
    document.body.dataset.cue = intro ? 'intro' : 'body';
    text('subtitle', cue?.ko || '');
  }
  stage.show(turn.report.scene, progress);
}

const player = createPlayer({
  onCue: paintCue,
  onEnd() {
    if (!turn?.report) return;
    setPhase('complete');
    listener.resume();
  },
  onBlocked() {
    if (!turn?.report) return;
    setPhase('blocked');
    text('feedback', '음성 재생을 누르면 응답을 들을 수 있습니다.');
    listener.resume();
  },
  onError(message) {
    if (!turn?.report) return;
    const current = turn;
    if (!current.silent) {
      text('feedback', message + ' 자막으로 이어갑니다.');
      playReport(current, true);
      return;
    }
    text('subtitle', current.report.spoken);
    text('feedback', message);
    stage.show(current.report.scene, 1);
    setPhase('complete');
    listener.resume();
  },
});

function playReport(current, silent = muted || current.localClock) {
  if (current !== turn || !current.report) return;
  listener.pause();
  player.stop();
  current.silent = Boolean(silent);
  lastCue = -1;
  document.body.dataset.cue = 'body';
  text('subtitle', '');
  setView('answer');
  setPhase('preparing');
  const { cues, audioUrl, timings, duration, scene } = current.report;
  stage.show(scene, 0);
  void player.play({ cues, audioUrl, timings, duration, muted: current.silent, signal: current.controller.signal });
}

const clockWords = /^(?:대현자(?:님)?|지금|현재|한국표준시|한국|서울|은|이|여기|시각|시간|몇|시|인지|야|예요|에요|인가요|입니까|알려|말해|줘|줄래|주세요|되었어|됐어|됐나요|[\s?.,!])+$/u;
function localClock(question) {
  if (!clockWords.test(question) || !/몇\s*시/u.test(question)) return null;
  const now = new Date();
  const fmt = locale => new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit' }).format(now);
  const time = fmt('ko-KR').replace(/(\d+):(\d+)/u, (_, h, m) => h + '시 ' + Number(m) + '분');
  const spoken = '현재 한국 시각은 ' + time + '입니다.';
  return { kind: 'answer', headline: time, spoken, details: [], scene: { type: 'focus', labels: [time] },
    cues: [{ ja: '解。', ko: '해.' }, { ja: '現在の韓国の時刻は' + fmt('ja-JP') + 'です。', ko: spoken }] };
}

async function ask(raw) {
  const question = raw.trim();
  if (!question) return;
  resetTurn();
  listener.pause();
  const current = { question, controller: new AbortController(), report: null, localClock: false, silent: muted };
  turn = current;
  idle();
  text('question', question);
  setPhase('thinking');
  try {
    let report = matchPreset(question);
    if (!report) {
      const response = await fetch('/api/ask', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        signal: current.controller.signal, body: JSON.stringify({ question, history }),
      });
      const data = await response.json();
      if (current !== turn) return;
      if (response.ok) report = data;
      else if (data.code === 'missing_key') {
        report = localClock(question);
        if (!report) throw new Error('자유 질문은 AI 연결을 기다리고 있습니다. 아래 예시 질문을 선택할 수 있습니다.');
        current.localClock = true;
        text('feedback', '기기 시계로 확인한 한국 시각입니다.');
      } else throw new Error(data.error || '답변을 받지 못했습니다. 다시 시도해 주세요.');
    }
    if (current !== turn) return;
    if (!report?.cues?.length || !report.scene) throw new Error('응답 형식을 읽을 수 없습니다. 다시 시도해 주세요.');
    current.report = report;
    text('mark', report.kind === 'clarify' ? '問' : '解');
    history = [...history, { question, answer: report.spoken }].slice(-6);
    save('sessionStorage', sessionKey, history);
    playReport(current);
  } catch (error) {
    if (current !== turn || current.controller.signal.aborted) return;
    resetTurn();
    idle();
    setPhase('');
    text('feedback', error instanceof TypeError ? '서버에 연결할 수 없습니다. 연결 상태를 확인해 주세요.' : error.message);
    listener.resume();
  }
}

const listener = createWakeListener({
  onState(state) {
    micState = state;
    if (state === 'listening') {
      resetTurn();
      idle();
      phase = '';
      text('question', '');
    }
    render();
  },
  onTranscript(value) {
    if (micState === 'listening') {
      text('question', value);
      text('heroHint', value || '질문을 말씀하세요.');
    }
  },
  onQuestion(value) { void ask(value); },
  onError(message) {
    micOn = false;
    micState = 'off';
    save('localStorage', micKey, false);
    render();
    text('feedback', message);
  },
});

for (const question of examples) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'example-button';
  button.textContent = question.replace(/^대현자[,，]\s*/u, '');
  button.addEventListener('click', () => { void player.unlock(); void ask(question); });
  el('examples').append(button);
}
el('form').addEventListener('submit', event => {
  event.preventDefault();
  const input = el('input');
  if (!input.value.trim()) { input.focus(); return; }
  void player.unlock();
  const value = input.value;
  input.value = '';
  void ask(value);
});
el('micEnable').addEventListener('click', () => {
  void player.unlock();
  micChanged = true;
  micOn = !micOn;
  text('feedback', '');
  if (micOn) {
    if (phase && phase !== 'complete' && phase !== 'blocked') listener.pause();
    else listener.resume();
    listener.start();
  } else listener.stop();
  save('localStorage', micKey, micOn);
  render();
});
el('mute').addEventListener('click', () => {
  void player.unlock();
  muted = !muted;
  save('localStorage', muteKey, muted);
  render();
  if (turn?.report && !turn.localClock && ['preparing', 'speaking', 'blocked'].includes(phase)) {
    text('feedback', '');
    if (!player.setMuted?.(muted)) playReport(turn);
    else turn.silent = muted;
  }
});
el('stopSpeech').addEventListener('click', () => {
  if (!turn) return;
  if (phase === 'blocked') {
    void player.unlock();
    listener.pause();
    text('feedback', '');
    setPhase('preparing');
    void player.resume();
  } else if (phase === 'complete') {
    void player.unlock();
    text('feedback', '');
    playReport(turn);
  } else {
    resetTurn();
    idle();
    setPhase('');
    listener.resume();
  }
});

async function restoreMic() {
  if (micChanged || !listener.supported || micOn || !stored('localStorage', micKey, false)) return;
  try {
    const permission = await navigator.permissions.query({ name: 'microphone' });
    if (permission.state === 'granted' && !micChanged && !micOn && !document.hidden && !phase) {
      micOn = true;
      listener.start();
      render();
    }
  } catch { /* Some browsers ask for a new tap each visit. */ }
}
window.addEventListener('pagehide', () => {
  resetTurn();
  listener.stop();
  micOn = false;
  phase = '';
  micChanged = false;
  idle();
});
window.addEventListener('pageshow', () => { render(); void restoreMic(); });
idle();
render();

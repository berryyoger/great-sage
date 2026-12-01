import { createWakeListener } from './voice.js';
import { mountOrb } from './orb.js';
import { mountStage } from './stage.js';
import { matchPreset } from './presets.js';
import { createPlayer } from './playback.js';

const el = id => document.getElementById(id);
const orb = mountOrb(el('orb'));
const stage = mountStage(el('stage'));
const sessionKey = 'sage:turns:1';
const micKey = 'sage:mic';
const sage = el('sage');
const form = el('form');
const input = el('input');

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
let micOn = false;
let interacted = false;
let micState = 'off';
let phase = '';
let turn = null;
let lastCue = -1;
let returnTimer;
let feedbackTimer;

const actionLabels = {
  waiting: '대현자 호출 대기. 마이크 끄기',
  listening: '질문을 듣고 있습니다. 마이크 끄기',
  thinking: '질문을 분석하고 있습니다. 취소',
  preparing: '응답을 준비하고 있습니다. 취소',
  speaking: '응답 중. 응답 중지',
  blocked: '응답 음성 재생',
  complete: '응답 완료. 대기로 돌아가기',
};

const announcements = {
  waiting: '호출을 기다립니다.', listening: '질문을 듣고 있습니다.',
  thinking: '질문을 받았습니다. 분석합니다.', preparing: '답변을 준비합니다.',
  speaking: '응답을 시작합니다.', blocked: '응답을 재생하려면 원을 눌러 주세요.',
  complete: '응답을 마쳤습니다.',
};

function render() {
  const state = phase || micState;
  document.body.dataset.state = state;
  const defaultLabel = listener.supported ? '대현자. 마이크를 켠 뒤 대현자라고 불러 주세요.' : '대현자에게 텍스트로 질문하기';
  sage.setAttribute('aria-label', actionLabels[state] || (micOn ? actionLabels.waiting : defaultLabel));
  orb.setState(state);
  text('phase-announcement', announcements[state] || '');
}
function setPhase(next) {
  if (phase !== next) { phase = next; render(); }
}
function notice(message = '') {
  clearTimeout(feedbackTimer);
  const element = el('feedback');
  element.hidden = !message;
  text('feedback', message);
  if (message) feedbackTimer = setTimeout(() => notice(), 6500);
}
function idle() {
  document.body.dataset.view = 'idle';
  document.body.dataset.cue = 'body';
  stage.idle();
}
function resetTurn() {
  clearTimeout(returnTimer);
  const previous = turn;
  turn = null;
  previous?.controller.abort();
  player.stop();
  lastCue = -1;
  text('subtitle', '');
  notice();
}
function leaveAnswer() {
  resetTurn();
  idle();
  setPhase('');
  if (form.hidden) listener.resume();
}
function complete() {
  if (!turn?.report) return;
  const completed = turn;
  setPhase('complete');
  if (form.hidden) listener.resume();
  clearTimeout(returnTimer);
  returnTimer = setTimeout(() => {
    if (turn === completed) leaveAnswer();
  }, 1700);
}
function openInput() {
  resetTurn();
  idle();
  form.hidden = false;
  listener.pause();
  setPhase('');
  input.focus();
}
function closeInput(focusSage = true) {
  form.hidden = true;
  input.value = '';
  if (focusSage) sage.focus({ preventScroll: true });
}
function paintCue(index, progress, withinCue) {
  // The playback clock reaches cue zero at speech onset. Keep the preparation
  // signal visible through network, decoding and the opening silence.
  if (!turn?.report || index < 0) return;
  if (phase === 'preparing' || phase === 'blocked') {
    if (phase === 'blocked') {
      listener.pause();
      notice();
    }
    document.body.dataset.view = 'answer';
    setPhase('speaking');
  }
  if (index !== lastCue) {
    lastCue = index;
    const cue = turn.report.cues[index];
    const intro = index === 0 && /^(?:解|問|答|かい|もん)[。．.!?？]*$/u.test(cue?.ja.trim() || '');
    document.body.dataset.cue = intro ? 'intro' : 'body';
    text('subtitle', cue?.ko || '');
  }
  if (document.body.dataset.cue === 'intro') return;
  // Cue zero is the answer marker. Diagram nodes refer to the spoken body cues.
  const bodyCues = Math.max(1, turn.report.cues.length - 1);
  const bodyProgress = Math.max(0, (index - 1 + withinCue) / bodyCues);
  stage.show(turn.report.scene, progress, bodyProgress);
}

const player = createPlayer({
  onCue: paintCue,
  onLevel: value => orb.setOutputLevel(value),
  onEnd: complete,
  onBlocked() {
    if (!turn?.report) return;
    document.body.dataset.view = 'idle';
    setPhase('blocked');
    notice('원을 누르면 응답 음성이 재생됩니다.');
    listener.resume();
  },
  onError(message) {
    if (!turn?.report) return;
    const current = turn;
    if (!current.silent) {
      notice(message + ' 자막으로 이어갑니다.');
      playReport(current, true);
      return;
    }
    text('subtitle', current.report.spoken);
    document.body.dataset.cue = 'body';
    document.body.dataset.view = 'answer';
    notice(message);
    stage.show(current.report.scene, 1);
    complete();
  },
});

function playReport(current, silent = current.localClock) {
  if (current !== turn || !current.report) return;
  listener.pause();
  player.stop();
  current.silent = Boolean(silent);
  lastCue = -1;
  idle();
  text('subtitle', '');
  setPhase('preparing');
  const { cues, audioUrl, timings, duration } = current.report;
  // A fast local answer still gets one contraction before its opening glyph.
  // Network, synthesis and decoding all run during that beat.
  const notBefore = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : current.acceptedAt + 330;
  void player.play({ cues, audioUrl, timings, duration, notBefore, muted: current.silent, signal: current.controller.signal });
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
  const current = { question, acceptedAt: performance.now(), controller: new AbortController(), report: null, localClock: false, silent: false };
  turn = current;
  idle();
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
        if (!report) throw new Error('서버의 AI 연결을 기다리고 있습니다.');
        current.localClock = true;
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
    notice(error instanceof TypeError ? '서버에 연결할 수 없습니다. 연결 상태를 확인해 주세요.' : error.message);
    listener.resume();
  }
}

const listener = createWakeListener({
  onLevel: value => orb.setInputLevel(value),
  onState(state) {
    micState = state;
    if (state === 'listening') {
      resetTurn();
      idle();
      phase = '';
    }
    render();
  },
  onTranscript() { /* Interim speech stays private until the question is complete. */ },
  onQuestion(value) { if (form.hidden) void ask(value); },
  onError(message) {
    micOn = false;
    micState = 'off';
    save('localStorage', micKey, false);
    if (interacted && !turn) openInput();
    render();
    notice(message);
  },
});

sage.setAttribute('aria-keyshortcuts', '/ Escape');
sage.setAttribute('aria-description', '슬래시 키로 질문을 입력하고 Escape 키로 닫거나 응답을 취소할 수 있습니다.');
el('subtitle').setAttribute('aria-live', 'polite');
el('subtitle').setAttribute('aria-atomic', 'true');

sage.addEventListener('click', () => {
  interacted = true;
  void player.unlock();
  if (phase === 'blocked') {
    listener.pause();
    notice();
    setPhase('preparing');
    void player.resume();
    return;
  }
  if (turn) { leaveAnswer(); return; }
  if (!listener.supported) { openInput(); return; }
  if (!form.hidden) closeInput();
  notice();
  micOn = !micOn;
  if (micOn) {
    listener.resume();
    listener.start();
  } else listener.stop();
  save('localStorage', micKey, micOn);
  render();
});

form.addEventListener('submit', event => {
  event.preventDefault();
  if (form.hidden || !input.value.trim()) return;
  interacted = true;
  void player.unlock();
  const value = input.value;
  closeInput();
  void ask(value);
});
document.addEventListener('pointerdown', () => { interacted = true; }, { capture: true, passive: true });
document.addEventListener('keydown', event => {
  interacted = true;
  if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === 'Escape') {
    if (!form.hidden) {
      event.preventDefault();
      closeInput();
      notice();
      listener.resume();
    } else if (turn) {
      event.preventDefault();
      leaveAnswer();
    } else if (micState === 'listening') {
      event.preventDefault();
      listener.pause();
      listener.resume();
    }
  } else if (event.key === '/' && !event.repeat && form.hidden && !event.target?.isContentEditable) {
    event.preventDefault();
    interacted = true;
    void player.unlock();
    openInput();
  }
});
async function restoreMic() {
  if (!listener.supported || stored('localStorage', micKey, false) !== true) return;
  try {
    const permission = await navigator.permissions.query({ name: 'microphone' });
    if (permission.state !== 'granted' || interacted || micOn || turn || !form.hidden || document.hidden) return;
    micOn = true;
    listener.start();
    render();
  } catch { /* A first tap is required when the browser cannot verify permission. */ }
}
window.addEventListener('pagehide', () => {
  interacted = false;
  closeInput(false);
  micOn = false;
  listener.stop();
  resetTurn();
  phase = '';
  idle();
});
window.addEventListener('pageshow', () => { render(); void restoreMic(); });
idle();
render();

import { createWakeListener } from './voice.js';
import { mountOrb } from './orb.js';
import { mountStage, narrationCut } from './stage.js';
import { matchPreset, matchModelView } from './presets.js';
import { createPlayer } from './playback.js';
import { createDeviceVoice } from './device-voice.js';
import { createQuestionRecorder } from './record-question.js';
import { mountCaptions } from './captions.js';
import { openingMarker } from './speech-markers.js';

const el = id => document.getElementById(id);
const orb = mountOrb(el('orb'));
const stage = mountStage(el('stage'));
const sessionKey = 'sage:turns:1';
const micKey = 'sage:mic';
const sage = el('sage');
const kaiMarker = openingMarker('解');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const captions = mountCaptions(el('subtitle'));
const form = el('form');
const input = el('input');
const recordButton = el('record-fallback');
const textButton = el('text-toggle');
const micButton = el('mic-toggle');
const replayButton = el('replay-scene');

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
let lastModelReport = null;
let lastCue = -1;
let returnTimer;
let feedbackTimer;
let inputRevision = 0;
let recordState = '';
let directQuestion = false;
let transcriptionMode;
let statusRequest;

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
  const recordingLabel = recordState === 'recording' ? '녹음을 마치고 질문 보내기' : recordState ? '녹음 취소' : '';
  sage.setAttribute('aria-label', recordingLabel || actionLabels[state] || (micOn ? actionLabels.waiting : defaultLabel));
  const micLabel = recordingLabel || (directQuestion ? '음성 질문 취소' : '마이크로 질문하기');
  micButton.setAttribute('aria-label', micLabel);
  micButton.title = micLabel;
  micButton.setAttribute('aria-pressed', String(Boolean(recordState || directQuestion)));
  textButton.setAttribute('aria-expanded', String(!form.hidden));
  const imageReady = Boolean(turn?.plate || turn?.insertPlate);
  const illustrated = turn?.imagePending || imageReady;
  document.body.toggleAttribute('data-illustrated-answer', illustrated);
  replayButton.hidden = state !== 'complete' || !illustrated;
  replayButton.disabled = !imageReady;
  const replayLabel = imageReady ? '다시 재생' : '그림 준비 중…';
  text('replay-label', replayLabel);
  replayButton.setAttribute('aria-label', imageReady ? '그림과 함께 답변 다시 재생' : replayLabel);
  orb.setState(state);
  text('phase-announcement', state === 'complete' && imageReady
    ? '응답을 마쳤습니다. 그림과 함께 답변을 다시 재생할 수 있습니다.' : announcements[state] || '');
}
function setPhase(next) {
  if (phase !== next) { phase = next; render(); }
}
function notice(message = '', persistent = false) {
  clearTimeout(feedbackTimer);
  const element = el('feedback');
  element.hidden = !message;
  text('feedback', message);
  if (message && !persistent) feedbackTimer = setTimeout(() => notice(), 6500);
}
function heard(value = '') {
  const element = el('heard');
  text('heard', value);
  element.hidden = !value;
  element.scrollTop = element.scrollHeight;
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
  if (previous?.plate) URL.revokeObjectURL(previous.plate.url);
  if (previous?.insertPlate) URL.revokeObjectURL(previous.insertPlate.url);
  player.stop();
  deviceVoice.stop();
  heard();
  lastCue = -1;
  captions.set('');
  notice();
}
function leaveAnswer() {
  resetTurn();
  idle();
  setPhase('');
  if (form.hidden) listener.resume();
}
function scheduleReturn(completed) {
  clearTimeout(returnTimer);
  if (completed.imagePending || document.activeElement === replayButton) return;
  returnTimer = setTimeout(() => {
    if (turn === completed && phase === 'complete') leaveAnswer();
  }, completed.plate || completed.insertPlate ? 15000 : 1700);
}
function showFinalImage(current) {
  const { scene } = current.report;
  const last = (scene.shots?.length || 0) - 1;
  const plate = current.insertPlate?.cue === last ? current.insertPlate : current.plate;
  if (plate) stage.show(scene, 1, 1, last, plate);
}
function complete() {
  if (!turn?.report) return;
  const completed = turn;
  showFinalImage(completed);
  setPhase('complete');
  if (form.hidden) listener.resume();
  if (turn === completed) scheduleReturn(completed);
}
function resetRecording() {
  recordState = '';
  input.disabled = false;
  recordButton.disabled = false;
  recordButton.textContent = '이번 질문만 녹음해 보내기';
}
function cancelRecording() {
  recorder.cancel();
  resetRecording();
}
function endDirectQuestion() {
  if (!directQuestion) return;
  directQuestion = false;
  if (!micOn) listener.stop();
}
async function offerRecording(revision) {
  if (!recorder.supported) return;
  try {
    const response = await fetch('/api/status', {cache:'no-store'});
    const status = response.ok && await response.json();
    if (revision === inputRevision && !form.hidden && (status.transcription === 'local' || status.configured)) recordButton.hidden = false;
  } catch { /* Text input is available even when the server is offline. */ }
}
function embeddedMicBlocked() {
  const policy = document.permissionsPolicy || document.featurePolicy;
  return window.top !== window && policy?.allowsFeature?.('microphone') === false;
}
function resolveTranscriptionMode() {
  if (!statusRequest) {
    statusRequest = fetch('/api/status', { cache: 'no-store', signal: AbortSignal.timeout(5000) })
      .then(async response => {
        if (!response.ok) return undefined;
        const status = await response.json();
        return status.transcription ?? (status.configured ? 'service' : 'none');
      })
      .catch(() => undefined)
      .then(mode => {
        transcriptionMode = mode;
        statusRequest = undefined;
        return mode;
      });
  }
  return statusRequest;
}
function openInput(draft = input.value, allowRecording = !listener.supported, blockedByFrame = false) {
  endDirectQuestion();
  cancelRecording();
  resetTurn();
  idle();
  const revision = ++inputRevision;
  form.hidden = false;
  recordButton.hidden = true;
  el('open-standalone').hidden = !blockedByFrame;
  input.value = draft;
  listener.pause();
  setPhase('');
  render();
  input.focus();
  if (allowRecording && !blockedByFrame) void offerRecording(revision);
}
function closeInput(focusSage = true, clearDraft = true) {
  inputRevision++;
  cancelRecording();
  form.hidden = true;
  if (clearDraft) input.value = '';
  recordButton.hidden = true;
  render();
  if (focusSage) sage.focus({ preventScroll: true });
}
function pictureForCue(current, bodyCue) {
  const action = current.report.scene.shots?.[bodyCue]?.action;
  const sectionCue = current.plate?.section?.cue;
  if (action === 'cutaway' && bodyCue === sectionCue) return current.plate;
  if (action !== 'reveal' && action !== 'detail') return undefined;
  if (current.insertPlate?.cue === bodyCue) return current.insertPlate;
  return sectionCue === undefined || bodyCue > sectionCue ? current.plate : undefined;
}

function paintCue(index, progress, withinCue, caption, timing) {
  // The playback clock reaches cue zero at speech onset. Keep the preparation
  // shot visible through decoding and the opening silence.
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
    const bodyCue = index - 1;
    turn.cuePlate = pictureForCue(turn, bodyCue);
    turn.cutPassed = false;
    if (index > 0) {
      const { scene, localJapaneseSpeech } = turn.report;
      lastModelReport = scene?.type === 'model3d'
        ? { scene, localJapaneseSpeech, view: scene.shots[index - 1]?.view }
        : null;
    }
    const cue = turn.report.cues[index];
    turn.cutAt = index > 0 ? narrationCut(cue, timing) : null;
    const intro = index === 0 && openingMarker(cue?.ja);
    document.body.dataset.cue = intro === kaiMarker ? 'kai' : intro ? 'intro' : 'body';
    const dialogue = index > 0 && (turn.report.kind === 'clarify' || turn.report.cues[0].ja === '了。');
    const subtitle = intro === kaiMarker ? '' : (caption ?? cue?.ko ?? '');
    captions.set(subtitle, timing?.pauses, dialogue);
  }
  captions.paint(withinCue);
  if (document.body.dataset.cue === 'kai') return;
  if (!turn.cutPassed && Number.isFinite(turn.cutAt) && withinCue >= turn.cutAt) {
    turn.cutPassed = true;
    // A late illustration can join at the edit in a long clause. Never
    // interrupt the motion of a fall, a cutaway or another physical action.
    const action = turn.report.scene.shots?.[index - 1]?.action;
    if ((action === 'reveal' || action === 'detail') && !reducedMotion.matches) {
      const overview = turn.plate;
      const canShowContext = turn.cuePlate?.kind === 'insert' && overview &&
        index < turn.report.cues.length - 1 && (overview.section?.cue ?? -1) < index - 1;
      turn.cuePlate = canShowContext ? overview : pictureForCue(turn, index - 1);
    }
  }
  // General-answer motion follows the spoken body cues after the opening marker.
  const bodyCues = Math.max(1, turn.report.cues.length - 1);
  const bodyProgress = index === 0 ? 0 : Math.max(0, (index - 1 + withinCue) / bodyCues);
  stage.show(turn.report.scene, progress, bodyProgress, index - 1, turn.cuePlate, turn.cutAt);
}

const player = createPlayer({
  onCue: paintCue,
  onLevel: value => orb.setOutputLevel(value),
  onEnd: complete,
  onBlocked() {
    if (!turn?.report) return;
    document.body.dataset.view = 'idle';
    setPhase('blocked');
    notice('원을 누르면 응답 음성이 재생됩니다.', true);
    listener.resume();
  },
  onError(message) {
    if (!turn?.report) return;
    const current = turn;
    if (current.voiceMode === 'service') {
      playReport(current, 'device');
      return;
    }
    captions.set(current.report.spoken);
    document.body.dataset.cue = 'body';
    document.body.dataset.view = 'answer';
    notice(message);
    stage.show(current.report.scene, 1, 1, undefined, current.plate);
    complete();
  },
});

const deviceVoice = createDeviceVoice({
  onCue: paintCue,
  onMarker: signal => player.playFallbackChime(signal),
  onEnd: complete,
  onError() {
    if (turn?.voiceMode !== 'device') return;
    notice('일본어 음성을 재생할 수 없어 자막으로 답합니다.');
    playReport(turn, 'captions');
  },
});

function playReport(current, mode = current.useDeviceVoice ? 'device' : 'service') {
  if (current !== turn || !current.report) return;
  clearTimeout(returnTimer);
  listener.pause();
  player.stop();
  deviceVoice.stop();
  current.voiceMode = mode;
  lastCue = -1;
  idle();
  captions.set('');
  setPhase('preparing');
  const { cues, audioUrl, timings, duration, markerEnd, localJapaneseSpeech } = current.report;
  if (mode === 'device') {
    deviceVoice.play({cues,signal:current.controller.signal});
    return;
  }
  // Keep a short pause between accepting a question and starting the reply.
  const notBefore = reducedMotion.matches ? 0 : current.acceptedAt + 330;
  void player.play({ cues, audioUrl, timings, duration, markerEnd, localJapaneseSpeech, notBefore,
    cacheForReplay: Boolean(current.imagePending || current.plate || current.insertPlate), muted: mode === 'captions', signal: current.controller.signal });
}

function requestedSection(question, scene) {
  if (!/단면|절개|절단|내부|안쪽|안에는?|속(?:모습|살|에는?|은|이|을)|반으로\s*(?:자르|자른|잘라|가르|가른|갈라|쪼개)|\b(?:cross[ -]?section|cutaway|inside|interior)\b/iu.test(question)) return undefined;
  const cue = scene.shots.findIndex(shot => {
    const shell = scene.subjects[shot.subject]?.name;
    const interior = scene.subjects[shot.other]?.name;
    return shot.action === 'cutaway' && shell && interior && shell !== interior;
  });
  if (cue < 0) return undefined;
  const { subject, other } = scene.shots[cue];
  return { cue, subject, shell: scene.subjects[subject].name, interior: scene.subjects[other].name };
}

function supportingShot(scene, narration, section) {
  if (scene.subjects.length < 2) return;
  const first = scene.shots[0];
  const cue = scene.shots.findIndex((shot, index) => {
    if (index === 0 || !narration[index] || narration[index] === narration[0]) return false;
    if (shot.action !== 'detail' && shot.action !== 'reveal') return false;
    const newSubject = scene.subjects[shot.subject]?.name !== scene.subjects[first.subject]?.name;
    const openedInterior = section && index > section.cue && shot.subject === scene.shots[section.cue].other;
    return newSubject || (shot.action === 'detail' && openedInterior);
  });
  if (cue >= 0) return { cue, subject: scene.shots[cue].subject };
}

async function fetchScenePlate(brief, signal) {
  const response = await fetch('/api/scene-image', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal, body: JSON.stringify(brief),
  });
  if (!response.ok) return;
  const blob = await response.blob();
  if (!['image/webp', 'image/jpeg', 'image/png'].includes(blob.type) || !blob.size || blob.size > 8 * 1024 * 1024) return;
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    signal.throwIfAborted();
    return { url, width: image.naturalWidth, height: image.naturalHeight };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

async function prepareSceneImage(current) {
  const { question, report } = current;
  const { scene, headline, cues } = report;
  if (scene.type !== 'illustration' || !scene.subjects?.length || !scene.shots?.length) return;
  const narration = (openingMarker(cues[0].ja) ? cues.slice(1) : cues).map(cue => cue.ko);
  const section = requestedSection(question, scene);
  const insert = supportingShot(scene, narration, section);
  const brief = { question, headline, cues: narration, subjects: scene.subjects.map(subject => subject.name),
    layout: scene.subjects.map(({ x, y }) => ({ x, y })), section: section && { shell: section.shell, interior: section.interior },
    orientation: matchMedia('(orientation: portrait)').matches ? 'portrait' : 'landscape' };
  const signal = AbortSignal.any([current.controller.signal, AbortSignal.timeout(125000)]);
  let remaining = insert ? 2 : 1;
  current.imagePending = true;
  async function load(detail) {
    try {
      const plate = await fetchScenePlate(detail ? { ...brief, insert: detail } : brief, signal);
      if (!plate) return;
      if (turn !== current || signal.aborted) { URL.revokeObjectURL(plate.url); return; }
      if (detail) current.insertPlate = { ...plate, ...detail, kind: 'insert', title: narration[detail.cue] };
      else current.plate = { ...plate, title: headline, section };
    } catch {
      // Each photograph can fail independently; the timed drawing is always available.
    } finally {
      current.imagePending = --remaining > 0;
      if (turn === current) {
        if (phase === 'complete') { showFinalImage(current); scheduleReturn(current); }
        render();
      }
    }
  }
  await Promise.all(insert ? [load(), load(insert)] : [load()]);
}

const clockWords = /^(?:대현자(?:님)?|지금|현재|한국표준시|한국|서울|은|이|여기|시각|시간|몇|시|인지|야|예요|에요|인가요|입니까|알려|말해|줘|줄래|주세요|되었어|됐어|됐나요|[\s?.,!])+$/u;
function localClock(question) {
  if (!clockWords.test(question) || !/몇\s*시/u.test(question)) return null;
  const now = new Date();
  const fmt = locale => new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit' }).format(now);
  const time = fmt('ko-KR').replace(/(\d+):(\d+)/u, (_, h, m) => h + '시 ' + Number(m) + '분');
  const spoken = '현재 한국 시각은 ' + time + '입니다.';
  return { kind: 'answer', headline: time, spoken, details: [],
    scene: { type: 'focus', labels: [time], cueCount: 1, beats: [{ action: 'focus', from: 0, to: 0 }] },
    cues: [{ ja: '解。', ko: '해.' }, { ja: '現在の韓国の時刻は' + fmt('ja-JP') + 'です。', ko: spoken }] };
}

async function ask(raw) {
  const question = raw.trim();
  if (!question) return;
  resetTurn();
  listener.pause();
  const current = { question, acceptedAt: performance.now(), controller: new AbortController(), report: null, useDeviceVoice: false };
  turn = current;
  idle();
  setPhase('thinking');
  let deadline;
  try {
    let report = matchModelView(question, lastModelReport) || matchPreset(question);
    if (!report) {
      // A newly drawn illustration shares the answer request with the narration.
      deadline = setTimeout(() => current.controller.abort(new DOMException('Answer timed out','TimeoutError')), 60000);
      const response = await fetch('/api/ask', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        signal: current.controller.signal, body: JSON.stringify({ question, history }),
      });
      const data = await response.json();
      if (current !== turn) return;
      if (response.ok) report = data;
      else if (data.code === 'missing_key') {
        report = localClock(question);
        if (!report) throw new Error('자유 질문에 답하려면 서버에 OpenAI API 키를 연결해야 합니다. 지금은 일식의 원인이나 1킬로그램과 1,000그램의 무게를 물어볼 수 있습니다.');
        current.useDeviceVoice = !data.localJapaneseSpeech;
        report.localJapaneseSpeech = Boolean(data.localJapaneseSpeech);
      } else throw new Error(data.error || '답변을 받지 못했습니다. 다시 시도해 주세요.');
    }
    if (current !== turn) return;
    if (!report?.cues?.length || !report.scene) throw new Error('응답 형식을 읽을 수 없습니다. 다시 시도해 주세요.');
    current.report = report;
    void prepareSceneImage(current);
    history = [...history, { question, answer: report.spoken }].slice(-6);
    save('sessionStorage', sessionKey, history);
    playReport(current);
  } catch (error) {
    if (current !== turn) return;
    const timedOut = current.controller.signal.reason?.name === 'TimeoutError';
    openInput(question, false);
    notice(timedOut ? '응답 시간이 길어졌습니다. 입력한 질문을 다시 보낼 수 있습니다.' :
      error instanceof TypeError ? '서버에 연결할 수 없습니다. 질문을 보관했습니다.' : error.message, true);
  } finally { clearTimeout(deadline); }
}

const listener = createWakeListener({
  onLevel: value => orb.setInputLevel(value),
  onState(state) {
    micState = state;
    if (state === 'listening') {
      resetTurn();
      idle();
      phase = '';
      if (directQuestion) notice('질문을 말씀해 주세요.');
    } else heard();
    render();
  },
  onTranscript(value) { if (micState === 'listening' && !turn && form.hidden) heard(value); },
  onEmpty() {
    endDirectQuestion();
    heard();
    render();
    notice('질문을 듣지 못했습니다. 마이크를 눌러 다시 말씀해 주세요.');
  },
  onQuestion(value) {
    endDirectQuestion();
    if (form.hidden) void ask(value);
  },
  onError(message, code, draft = '') {
    directQuestion = false;
    micOn = false;
    micState = 'off';
    save('localStorage', micKey, false);
    const frame = embeddedMicBlocked() || (window.top !== window && ['not-allowed','service-not-allowed'].includes(code));
    if (interacted && !turn) openInput(draft || input.value, ['network','service-not-allowed','unsupported','language-not-supported','service-unavailable','start-failed'].includes(code), frame);
    render();
    notice(message);
  },
});

const recorder = createQuestionRecorder({
  onLevel: value => orb.setInputLevel(value),
  onState(state) {
    recordState = state;
    recordButton.disabled = state !== 'recording';
    recordButton.textContent = state === 'recording' ? '녹음 마치고 보내기' : '질문을 받아쓰는 중';
    setPhase(state === 'recording' ? 'listening' : 'thinking');
    if (state === 'recording') notice('질문을 말씀해 주세요.');
  },
  onTranscript(value) {
    closeInput();
    void ask(value);
  },
  onError(message) {
    resetRecording();
    setPhase('');
    if (form.hidden) openInput();
    else { render(); input.focus(); }
    notice(message, true);
  },
});

function startRecording() {
  if (recordState === 'recording') { recorder.finish(); return; }
  if (recordState) return;
  void player.unlock();
  listener.pause();
  recordState = 'starting';
  input.disabled = true;
  recordButton.disabled = true;
  recordButton.textContent = '마이크 연결 중';
  notice('마이크 연결 중…', true);
  render();
  void recorder.start();
}
recordButton.addEventListener('click', startRecording);
replayButton.addEventListener('click', () => {
  if (phase !== 'complete' || !(turn?.plate || turn?.insertPlate)) return;
  void player.unlock();
  sage.focus({ preventScroll: true });
  playReport(turn, turn.voiceMode);
});
replayButton.addEventListener('focus', () => clearTimeout(returnTimer));
replayButton.addEventListener('blur', () => {
  if (phase === 'complete' && turn) scheduleReturn(turn);
});

function dismissInput() {
  closeInput(false);
  notice();
  setPhase('');
  listener.resume();
  textButton.focus({ preventScroll: true });
}

textButton.addEventListener('click', () => {
  interacted = true;
  void player.unlock();
  if (form.hidden || recordState) openInput();
  else dismissInput();
});

micButton.addEventListener('click', async () => {
  interacted = true;
  void player.unlock();
  if (recordState === 'recording') { recorder.finish(); return; }
  if (recordState) { openInput(); return; }
  if (directQuestion) {
    endDirectQuestion();
    if (micOn) { listener.pause(); listener.resume(); }
    heard(); notice(); render();
    return;
  }
  if (embeddedMicBlocked()) {
    openInput(input.value, false, true);
    notice('이 화면에서는 마이크를 사용할 수 없습니다. 새 탭에서 열거나 질문을 입력해 주세요.', true);
    return;
  }
  if (turn) leaveAnswer();
  if (!form.hidden) closeInput(false, false);
  const revision = ++inputRevision;
  directQuestion = true;
  render();
  const mode = transcriptionMode ?? await resolveTranscriptionMode();
  if (!directQuestion || revision !== inputRevision || document.hidden) return;
  if (!mode || (mode === 'local' && !recorder.supported)) {
    openInput(input.value, false);
    notice(!mode ? '마이크 연결 방식을 확인하지 못했습니다. 다시 누르거나 질문을 입력해 주세요.' :
      '이 브라우저는 로컬 마이크 녹음을 지원하지 않습니다. 질문을 입력해 주세요.', true);
    return;
  }
  if (recorder.supported && (mode === 'local' || !listener.supported)) {
    directQuestion = false;
    startRecording();
    return;
  }
  notice('질문을 말씀해 주세요.');
  listener.startQuestion();
  render();
});

sage.setAttribute('aria-keyshortcuts', '/ Escape');
sage.setAttribute('aria-description', '슬래시 키로 질문을 입력하고 Escape 키로 닫거나 응답을 취소할 수 있습니다.');
el('subtitle').setAttribute('aria-live', 'polite');
el('subtitle').setAttribute('aria-atomic', 'true');

sage.addEventListener('click', () => {
  interacted = true;
  void player.unlock();
  if (recordState) {
    if (recordState === 'recording') recorder.finish();
    else {
      cancelRecording(); setPhase(''); render(); notice();
      if (form.hidden) listener.resume();
    }
    return;
  }
  if (directQuestion) {
    micButton.click();
    return;
  }
  if (phase === 'blocked') {
    listener.pause();
    notice();
    setPhase('preparing');
    void player.resume();
    return;
  }
  if (turn) { leaveAnswer(); return; }
  if (embeddedMicBlocked()) {
    if (form.hidden) openInput('', false, true);
    notice('이 화면에서는 마이크 사용이 차단되어 있습니다. 새 탭에서 열거나 질문을 입력해 주세요.', true);
    return;
  }
  if (!listener.supported) {
    if (form.hidden) {
      openInput('', true);
      notice('이 브라우저에서는 음성 호출을 지원하지 않습니다. 질문을 입력해 주세요.');
    } else input.focus();
    return;
  }
  if (!form.hidden) {
    closeInput();
    if (micOn) { notice(); listener.resume(); return; }
  }
  notice();
  micOn = !micOn;
  if (micOn) {
    listener.resume();
    listener.start();
    if (micOn && micState !== 'listening') notice('“대현자”라고 부른 뒤 질문을 말씀해 주세요.');
  } else listener.stop();
  save('localStorage', micKey, micOn);
  render();
});

const fullscreenToggle = el('fullscreen-toggle');
if (document.fullscreenEnabled) {
  fullscreenToggle.hidden = false;
  const syncFullscreen = () => {
    const expanded = Boolean(document.fullscreenElement);
    const label = expanded ? '전체 화면 종료' : '전체 화면으로 보기';
    fullscreenToggle.setAttribute('aria-pressed', String(expanded));
    fullscreenToggle.setAttribute('aria-label', label);
    fullscreenToggle.title = label;
  };
  document.addEventListener('fullscreenchange', syncFullscreen);
  syncFullscreen();
  fullscreenToggle.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      notice('이 창에서는 전체 화면으로 전환할 수 없습니다.');
    }
  });
}

let composing = false;
let imeEnter = false;
input.addEventListener('compositionstart', () => { composing = true; });
input.addEventListener('compositionend', () => { composing = false; });
input.addEventListener('keydown', event => {
  if (event.key === 'Enter' && (event.isComposing || composing || event.keyCode === 229)) {
    imeEnter = true;
    setTimeout(() => { imeEnter = false; }, 0);
  }
});
form.addEventListener('submit', event => {
  event.preventDefault();
  if (composing || imeEnter || form.hidden || input.disabled || !input.value.trim()) return;
  interacted = true;
  void player.unlock();
  const value = input.value;
  closeInput();
  void ask(value);
});
document.addEventListener('pointerdown', () => { interacted = true; }, { capture: true, passive: true });
document.addEventListener('keydown', event => {
  interacted = true;
  if (event.isComposing || composing || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === 'Escape') {
    if (recordState && form.hidden) {
      event.preventDefault();
      openInput();
    } else if (!form.hidden) {
      event.preventDefault();
      dismissInput();
    } else if (turn) {
      event.preventDefault();
      leaveAnswer();
    } else if (micState === 'listening') {
      event.preventDefault();
      endDirectQuestion();
      listener.pause();
      listener.resume();
      notice(); render();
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
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  if (directQuestion || recordState === 'starting' || recordState === 'recording') {
    endDirectQuestion();
    if (recordState) {
      cancelRecording();
      setPhase('');
      if (form.hidden) listener.resume();
    }
    heard(); notice(); render();
  }
});
window.addEventListener('pagehide', () => {
  interacted = false;
  directQuestion = false;
  closeInput(false);
  micOn = false;
  listener.stop();
  resetTurn();
  phase = '';
  idle();
});
window.addEventListener('pageshow', () => {
  render();
  void restoreMic();
  void resolveTranscriptionMode();
});
idle();
render();

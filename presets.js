export const examples = [
  '대현자, 일식은 왜 일어나?',
  '대현자, 1킬로그램과 1,000그램 중 어느 쪽이 더 무거워?',
];

const eclipse = {
  kind: 'answer',
  headline: '달이 태양을 가립니다.',
  spoken: '달이 태양과 지구 사이에 들어와 태양의 일부나 전부가 가려지기 때문입니다.',
  details: [],
  scene: { type: 'eclipse', labels: ['태양', '달', '지구'] },
  cues: [
    { ja: '解。', ko: '해.' },
    { ja: '月が太陽と地球の間に入り、', ko: '달이 태양과 지구 사이에 들어와', clip: '/assets/eclipse-condition.mp3', speechDuration: 2.072 },
    { ja: '太陽の一部や全部が隠れるためです。', ko: '태양의 일부나 전부가 가려지기 때문입니다.', clip: '/assets/eclipse-result.mp3', speechDuration: 3.376, masterCaption: '햇빛을 가리기 때문입니다.' },
  ],
  audioUrl: '/assets/eclipse.mp3',
  markerEnd: 0.348,
  timings: [0.065, 0.948, 3.390],
  duration: 5.933,
};

const weight = {
  kind: 'answer',
  headline: '두 무게는 같습니다.',
  spoken: '둘 다 무게가 같습니다. 1,000그램은 1킬로그램에 해당합니다.',
  details: [],
  scene: { type: 'balance', labels: ['1 kg', '1,000 g'] },
  cues: [
    { ja: '解。', ko: '해.' },
    { ja: 'どちらも同じ重さです。', ko: '둘 다 무게가 같습니다.', clip: '/assets/weight-comparison.mp3', speechDuration: 1.488 },
    { ja: '千グラムは、一キログラムに相当します。', ko: '1,000그램은 1킬로그램에 해당합니다.', clip: '/assets/weight-result.mp3', speechDuration: 2.688 },
  ],
  audioUrl: '/assets/weight.mp3',
  markerEnd: 0.348,
  timings: [0.065, 0.948, 2.757],
  duration: 6.117,
};

// Keep the whole utterance anchored. A date, an object, a third quantity, or a
// second question needs its own answer, even if it contains these same words.
const request = '(?:좀)?(?:(?:알려|설명해|말해|얘기해)(?:줘요?|주세요|주시겠어요|주실래요|줄래요?|줄수있(?:어|어요|나요))|알고싶(?:어|어요|습니다)|궁금(?:해요?|합니다))';
const what = '(?:뭐(?:야|죠|지|예요|에요|인가요)?|뭘까(?:요)?|뭔(?:가요|데|지)|무엇(?:이야|일까(?:요)?|인가요|입니까))';
const conversational = '(?:거(?:야|지|죠|니|냐|예요|에요)|건(?:데요?|가요|지|가)|걸까(?:요)?|것(?:인가요|입니까))';
const causeWord = '(?:왜|어째서|어떻게|어쩌다|어떤원리로|무슨이유로)';
const eclipseTopic = '일식(?:현상)?(?:은|이)?';
const causeLead = new RegExp('^(?:' + eclipseTopic + causeWord + '|' + causeWord + eclipseTopic + ')', 'u');
const eclipseVerb = new RegExp(
  '^(?:(?:일어나|생겨|발생해)(?:요)?' +
  '|(?:일어나|생기|발생하)(?:나요|죠|지|니|냐|는가요?|는' + conversational + '|는지' + request + ')' +
  '|(?:일어나|생기|발생하)는지요|(?:일어날|생길|발생할)까(?:요)?|(?:일어납|생깁|발생합)니까)$', 'u'
);
const eclipseCause = new RegExp(
  '^일식(?:현상)?(?:은|이|의)?(?:일어나는|생기는|발생하는|발생)?(?:원인|원리|이유)' +
  '(?:은|는|이|가|을|를)?(?:' + what + '|(?:뭔지|무엇인지)?' + request + ')?$', 'u'
);

function isEclipse(query) {
  const cause = query.match(causeLead);
  return cause ? eclipseVerb.test(query.slice(cause[0].length)) : eclipseCause.test(query);
}

const pairConnector = /^(?:과|와|하고|이랑|랑|대|vs|그리고|과그리고|와그리고)?$/u;
const among = '(?:(?:두개|두가지|둘)?(?:중에서|중에|중))';
const pairEnd = new RegExp('^(?:이요|요)?(?:은|는|이|가|의)?(?:' + among + ')?(?:은|는)?', 'u');
const which = '(?:어느|어떤)(?:쪽(?:의|이)?|편(?:이)?|것(?:이)?|거(?:가)?|게)|뭐가?|무엇이?';
const heavier = '(?:무거워(?:요)?|무겁(?:나요?|니|냐|죠|지|습니까)|무거울까(?:요)?|무거운(?:가요?|' + conversational + '|지' + request + '))';
const compareWhich = new RegExp('^(?:' + which + ')(?:무게가)?(?:더)?(?:' + heavier + '|나가(?:요)?|나갈까(?:요)?)$', 'u');
const compareReverse = new RegExp('^(?:더)?무거운(?:건|게|것은|쪽은)(?:' + what + ')$', 'u');
const same = '(?:(?:똑)?같(?:아(?:요)?|나(?:요)?|니|지|죠|은가(?:요)?|을까(?:요)?|은' + conversational + ')|동일(?:한가(?:요)?|해(?:요)?))';
const equality = new RegExp('^(?:서로|둘다|둘의)?(?:무게(?:가|는)?)?(?:' + same + '|(?:똑)?같은무게(?:야|인가요|입니까|예요|에요))$', 'u');
const compareRequest = new RegExp('^무게(?:를)?비교(?:해|해줘요?|해주세요|해줄래요?)$', 'u');
const directHeavier = new RegExp('^(?:이|가|은|는)?(?:더)?' + heavier + '$', 'u');

// Split at the two explicitly named masses so flexible word order still checks
// both sides of every number. For example, the leading 0. in 0.1kg survives.
function isWeight(query) {
  const amounts = query
    .replace(/(?:1000|1,000|일천|천)(?:그램|그람|g)/gu, '1000g')
    .replace(/(?:1|일|한)(?:(?:킬로|키로)(?:그램|그람)?|kg)/gu, '1kg')
    .split(/(1kg|1000g)/u);
  if (amounts.length !== 5) return false;
  const [start, first, middle, second, end] = amounts;
  if (first === second) return false;
  if (start) {
    // “어느 쪽이 더 무거워, 1kg이랑 1000g 중에서?”
    return compareWhich.test(start) && pairConnector.test(middle) && !end.replace(pairEnd, '');
  }
  if (pairConnector.test(middle)) {
    const intent = end.replace(pairEnd, '');
    return compareWhich.test(intent) || compareReverse.test(intent) || equality.test(intent) || compareRequest.test(intent);
  }
  // “1kg이 무거워, 천 그램이 무거워?” and “천 그램도 1kg하고 같아?”
  if (directHeavier.test(middle)) return directHeavier.test(end);
  if (!/^(?:도|은|는|이|가)$/u.test(middle)) return false;
  if (/^(?:하고|이랑|랑|과|와)/u.test(end)) return equality.test(end.replace(/^(?:하고|이랑|랑|과|와)/u, ''));
  return end.startsWith('보다') && directHeavier.test(end.slice(2).replace(/^얼마나/u, ''));
}

export function matchPreset(question) {
  if (typeof question !== 'string') return null;
  const query = question.normalize('NFKC').toLowerCase()
    .replace(/\s+/gu, '')
    .replace(/^(?:대현자|대연자)(?:님|야|여)?[,，.·!?:~…]*/u, '')
    .replace(/([가-힣g])[,，:·]+/gu, '$1')
    .replace(/[?!.,。？！~…]+$/u, '');
  if (isEclipse(query)) return eclipse;
  return isWeight(query) ? weight : null;
}

const viewpoints = {
  '앞': ['front', '앞', '正面'],
  '옆': ['side', '옆', '側面'],
  '뒤': ['back', '뒤', '背面'],
  '위': ['top', '위', '真上'],
};

// A camera-only follow-up can keep the exact mesh the user just saw.
// Questions that name a different subject still go through answer generation.
export function matchModelView(question, previous) {
  if (previous?.scene?.type !== 'model3d') return null;
  const words = question.normalize('NFKC').replace(/\s+/gu, '').replace(/[.!?。？！]+$/u, '');
  const match = /^(?:이번에?는|이번엔|그러면|그럼)?(?:방금(?:본|보여준)?)?(?:(?:그|이|같은)(?:모형|모델|물체|거|것)(?:를|을|도)?|그걸|이걸)?(앞|옆|뒤|위)(?:쪽|편|면)?(?:에서도?|에서|으로|로|을|도)?(?:돌려(?:서)?)?(?:다시)?(?:보여줘요?|보여주세요|볼래요?|보자)$/u.exec(words);
  if (!match) return null;
  const [view, ko, ja] = viewpoints[match[1]];
  const spoken = '같은 모형을 ' + ko + '에서 본 모습입니다.';
  return { kind: 'answer', headline: spoken, spoken, details: [], localJapaneseSpeech: previous.localJapaneseSpeech,
    cues: [{ ja: '了。', ko: '알겠습니다.' }, { ja: '同じ模型を' + ja + 'から見た様子です。', ko: spoken }],
    scene: { type: 'model3d', objects: previous.scene.objects, cueCount: 1,
      shots: [{ action: previous.view === view ? 'show' : 'orbit', subject: 0, other: 0,
        axis: 'y', fromView: previous.view || 'threeQuarter', view }] } };
}

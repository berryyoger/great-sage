export const examples = [
  '대현자, 일식은 왜 일어나?',
  '대현자, 1킬로그램과 1,000그램 중 어느 쪽이 더 무거워?',
];

const eclipse = {
  kind: 'answer',
  headline: '달이 태양을 가립니다.',
  spoken: '달이 태양과 지구 사이에 들어와 햇빛을 가리기 때문입니다.',
  details: [],
  scene: { type: 'eclipse', labels: ['태양', '달', '지구'] },
  cues: [
    { ja: '解。', ko: '해.' },
    { ja: '月が太陽と地球の間に入り、', ko: '달이 태양과 지구 사이에 들어와' },
    { ja: 'その光を遮るためです。', ko: '햇빛을 가리기 때문입니다.' },
  ],
  audioUrl: '/assets/eclipse.mp3',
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
    { ja: 'どちらも同じ重さです。', ko: '둘 다 무게가 같습니다.' },
    { ja: '千グラムは、一キログラムに相当します。', ko: '1,000그램은 1킬로그램에 해당합니다.' },
  ],
  audioUrl: '/assets/weight.mp3',
  timings: [0.065, 0.948, 2.757],
  duration: 6.117,
};

// Match the entire request. Extra dates, quantities, or follow-up questions
// change its meaning and should go through the ordinary answer path.
const eclipseForms = [
  /^(?:일식(?:현상)?(?:은|이)?(?:왜|어떻게)|왜일식(?:현상)?(?:은|이)?)(?:일어나|생겨|발생해)(?:요)?$/u,
  /^(?:일식(?:현상)?(?:은|이)?(?:왜|어떻게)|왜일식(?:현상)?(?:은|이)?)(?:일어나|생기|발생하)(?:나요|죠|지|니|는거야|는거지|는거예요|는건가요|는걸까|는지알려줘|는지설명해줘)$/u,
  /^일식(?:현상)?(?:은|이|의)?(?:일어나는|생기는|발생하는)?(?:원인|이유|원리)(?:은|는|가|를)?(?:뭐야|뭐예요|뭘까|뭔가요|무엇인가요|무엇입니까|알려줘|알려주세요|설명해줘|설명해주세요)?$/u,
];

// Normalize only these two amounts. Keep signs, decimals, objects, and all
// other numbers intact so they cannot accidentally match this recording.
function normalizeMasses(text) {
  return text
    .replace(/1,000/gu, '1000')
    .replace(/(?:1000|일천|천)(?:그램|그람|g)/gu, '1000g')
    .replace(/(?:1|일|한)(?:킬로그램|키로그램|킬로그람|킬로|키로|kg)/gu, '1kg');
}

const massPair = /^(?:1kg(?:과|와|하고|이랑|랑|대|vs|,)1000g|1000g(?:과|와|하고|이랑|랑|대|vs|,)1kg)/u;
const weightForms = [
  /^(?:(?:둘|두개)?(?:중에서|중에|중)|은|는)?(?:어느쪽이?|어떤쪽이?|어느것이?|어느게|어떤게|어느거|어떤거|뭐가?|무엇이?)(?:더)?(?:무거워요?|무겁나요|무겁죠|무겁습니까|무거운가요?|무거운거(?:야|지|예요)|무거운지알려줘|무거울까요?|무겁지|무겁냐)$/u,
  /^(?:은|는|이|가|의)?(?:서로|둘다)?(?:무게가)?(?:같아|같나|같니|같은가|같을까|똑같아|동일한가)(?:요)?$/u,
  /^(?:의)?무게(?:를)?비교해(?:줘|주세요)?$/u,
];

export function matchPreset(question) {
  if (typeof question !== 'string') return null;
  const query = question.normalize('NFKC').toLowerCase()
    .replace(/\s+/gu, '')
    .replace(/^(?:대현자|대연자)(?:님|야|여)?[,，.·!?:~-]*/u, '')
    .replace(/[?!.,。？！~]+$/u, '');
  if (eclipseForms.some(form => form.test(query))) return eclipse;

  const normalized = normalizeMasses(query);
  const pair = normalized.match(massPair);
  if (!pair) return null;
  const comparison = normalized.slice(pair[0].length);
  return weightForms.some(form => form.test(comparison)) ? weight : null;
}

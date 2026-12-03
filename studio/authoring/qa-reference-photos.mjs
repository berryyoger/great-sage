import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { selectReferenceMaterials } from '../../reference-photos.js';

const cue = (title, role) => ({ title, role });

test('fan photos match visible components and each appears once', () => {
  const materials = [
    cue('날개는 중앙의 허브에 달려 있습니다.', 'context'),
    cue('모터의 회전축이 돌며 힘을 전달합니다.', 'mechanism'),
    cue('회전하는 날개의 양쪽에는 압력 차가 생깁니다.', 'evidence'),
    cue('모터와 회전축이 함께 돕니다.', 'result'),
  ];
  const [blades, rotor, air, repeated] = selectReferenceMaterials('선풍기는 어떻게 돌아가나요?', materials);
  assert.match(blades.url, /desk-fan-blades/);
  assert.match(rotor.url, /fan-rotor/);
  assert.equal(air, null);
  assert.equal(repeated, null);
  assert.equal(selectReferenceMaterials('새는 어떻게 날아?', [materials[0]])[0], null);
  assert.equal(selectReferenceMaterials('날개 없는 선풍기는?', [materials[0]])[0], null);
  assert.equal(selectReferenceMaterials('선풍기 날개와 모터의 구조는?', [cue('압력이 달라집니다.')])[0], null);
});

test('an interior process or a different volcano keeps its own diagram', () => {
  const materials = [
    cue('지하에서 마그마 속 가스가 팽창합니다.'),
    cue('화산재가 하늘에 기둥처럼 솟습니다.'),
    cue('용암이 지표를 따라 흐릅니다.'),
  ];
  const [interior, ash, lava] = selectReferenceMaterials('화산이 분출하면?', materials);
  assert.equal(interior, null);
  assert.match(ash.url, /st-helens-ash/);
  assert.match(lava.url, /kilauea-lava/);
  assert.deepEqual(selectReferenceMaterials('후지산의 화산재와 용암은?', materials), [null, null, null]);
  assert.equal(selectReferenceMaterials('킬라우에아의 분출은?', materials)[1], null);
  assert.equal(selectReferenceMaterials('세인트헬렌스산의 분출은?', materials)[2], null);
  assert.equal(selectReferenceMaterials('화산이 분출하면?', [cue('화산재가 토양에 쌓입니다.')])[0], null);
  assert.deepEqual(selectReferenceMaterials('메라피산의 화산 폭발은?', materials), [null, null, null]);
  assert.deepEqual(selectReferenceMaterials('오늘의 화산 분출은?', materials), [null, null, null]);
  assert.deepEqual(selectReferenceMaterials('세인트헬렌스산의 2004년 화산 분출은?', materials), [null, null, null]);
  assert.deepEqual(selectReferenceMaterials('1980년 3월 27일의 화산 폭발은?', materials), [null, null, null]);
});

test('the requested view, process diagram and per-cue composition take priority', () => {
  const title = '선풍기 날개가 중앙 허브에 달려 있습니다.';
  const q = '선풍기의 날개는 어디에 달렸어?';
  for (const visual of ['뒤에서 보이는 날개와 허브', '회전축 단면', '공기의 흐름을 화살표로 표시', '고정자 코일의 클로즈업']) {
    assert.equal(selectReferenceMaterials(q, [{ title, visual }])[0], null);
  }
  assert.equal(selectReferenceMaterials('선풍기를 옆에서 보여줘', [cue(title)])[0], null);
  assert.equal(selectReferenceMaterials(q, [{ title, action: 'cutaway' }])[0], null);
  const subshots = [0, 1, 2].map(part => ({ part, parts: 3, title, visual: '정면의 날개와 중심 허브' }));
  const [first, second, third] = selectReferenceMaterials(q, subshots);
  assert.match(first.url, /desk-fan-blades/);
  assert.equal(second, null);
  assert.equal(third, null);
});

test('selected assets are local WebP files with source and reuse information', () => {
  const all = [
    ...selectReferenceMaterials('선풍기', [cue('날개가 중심축을 기준으로 회전합니다.'), cue('모터의 고정자와 회전자입니다.')]),
    ...selectReferenceMaterials('화산', [cue('분출한 화산재가 하늘로 솟습니다.'), cue('용암은 땅 위를 흐릅니다.')]),
  ];
  for (const { url, width, height, credit } of all) {
    assert.match(url, /^\/assets\/references\/[\w-]+\.webp$/);
    const bytes = readFileSync(new URL('../..' + url, import.meta.url));
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    assert.ok(Math.max(width, height) >= 900);
    assert.ok(credit.title && credit.author && credit.license && credit.changes);
    assert.ok(credit.sourceUrl.startsWith('https://') && credit.licenseUrl.startsWith('https://'));
  }
});

test('spoken changes from fan blades to magnetic drive to airflow receive independent materials', () => {
  const question = '탁상 선풍기의 날개는 어떻게 돌아가고 바람을 보내?';
  const materials = [
    { title: '탁상 선풍기 날개는 모터 회전자에 붙어 있습니다.', visual: '날개가 중심축에 연결된 정면', role: 'context' },
    { title: '모터의 고정자와 회전자는 자기장으로 날개를 돌립니다.', action: 'cutaway', visual: '고정자와 회전자의 단면', role: 'mechanism' },
    { title: '날개가 공기를 밀어 바람이 나옵니다.', visual: '모터의 고정자와 회전자 자기장 형성', role: 'result' },
  ];
  const [fan, section, airflow] = selectReferenceMaterials(question, materials);
  assert.match(fan.url, /desk-fan-blades\.webp$/);
  assert.match(section.url, /fan-motor-section\.svg$/);
  assert.match(airflow.url, /axial-fan-airflow\.svg$/);
  for (const figure of [section, airflow]) {
    assert.equal(figure.credit, undefined);
    const svg = readFileSync(new URL('../..' + figure.url, import.meta.url), 'utf8');
    assert.match(svg, /prefers-reduced-motion/);
    assert.match(svg, /role="img"/);
    assert.match(svg, /<desc id="desc">[^<]+<\/desc>/u);
    assert.equal([...svg.matchAll(/id="([^"]+)"/g)].length, new Set([...svg.matchAll(/id="([^"]+)"/g)].map(m => m[1])).size);
  }
  assert.equal(selectReferenceMaterials('선풍기 날개를 뒤에서 보여줘', [materials[2]])[0], null);
  assert.equal(selectReferenceMaterials('무날개 선풍기의 원리는?', [materials[2]])[0], null);
  assert.equal(selectReferenceMaterials(question, [cue('고장나서 바람이 나오지 않습니다.')])[0], null);
});

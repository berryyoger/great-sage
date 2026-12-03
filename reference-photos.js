// Select the physical observation from the narration. The question and the
// current subject disambiguate terms such as "날개" that occur across topics.
const base = '/assets/references/';
const publicDomain = 'https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits';

const references = {
  air: { url: base + 'axial-fan-airflow.svg', stillUrl: base + 'axial-fan-airflow.svg#still', width: 1440, height: 900 },
  motorSection: { url: base + 'fan-motor-section.svg', stillUrl: base + 'fan-motor-section.svg#still', width: 1440, height: 900 },
  blades: {
    url: base + 'desk-fan-blades.webp', width: 1440, height: 1389,
    credit: {
      title: '탁상 선풍기의 날개와 허브', author: 'DogsRNice',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:Vintage_desk_fan_at_the_Age_of_Steam_Roundhouse_April_2022.jpg',
      license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      changes: '사진을 잘라내고 축소해 WebP로 변환했습니다.',
    },
  },
  rotor: {
    url: base + 'fan-rotor-stator.webp', width: 1440, height: 1080,
    credit: {
      title: '팬 모터의 회전자와 고정자', author: 'tony_duell',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:Fan_Rotor_and_Stator_(31947131773).jpg',
      license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/',
      changes: '사진을 축소해 WebP로 변환했습니다.',
    },
  },
  ash: {
    url: base + 'st-helens-ash.webp', width: 958, height: 1440,
    credit: {
      title: '세인트헬렌스산의 화산재 기둥 · 1980년 5월 18일', author: 'Austin Post / USGS',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:MSH80_eruption_mount_st_helens_05-18-80.jpg',
      license: 'Public domain (US)', licenseUrl: publicDomain,
      changes: '사진을 축소해 WebP로 변환했습니다.',
    },
  },
  lava: {
    url: base + 'kilauea-lava.webp', width: 900, height: 594,
    credit: {
      title: '킬라우에아 남쪽 사면의 용암', author: 'Jeffrey Judd / USGS',
      sourceUrl: 'https://www.usgs.gov/media/images/kilauea-lava-flow-1',
      license: 'Public domain (US)', licenseUrl: publicDomain,
      changes: '사진을 WebP로 변환했습니다.',
    },
  },
};

const fan = /선풍기|환풍기|탁상\s*팬|스탠드\s*팬|\b(?:desk|table|pedestal|electric) fan\b/i;
const differentFan = /날개\s*없는|무날개|블레이드리스|터빈|냉각팬|컴퓨터|원심팬|천장|bladeless|turbine|centrifugal|ceiling fan/i;
const volcano = /화산|용암|마그마|킬라우에아|세인트\s*헬렌[스즈]|\b(?:volcano(?:es)?|volcanic|lava|magma|k[iī]lauea)\b/i;
const helens = /세인트\s*헬렌[스즈]|st\.?\s*helens/i;
const kilauea = /킬라우에아|킬라웨아|하와이|k[iī]lauea|hawai/i;
const otherVolcano = /후지|백두|한라|에트나|폼페이|베수비오|베수비우스|피나투보|크라카타우|마우나|아이슬란드|통가|옐로스톤|이탈리아|일본|인도네시아|필리핀|火星|화성|금성|목성|해저|수중|얼음\s*화산|이오의|fuji|vesuvius|etna|mauna|underwater|submarine volcano/i;
const diagram = /단면|절개|투시|투명하게|도해|도식|흐름도|화살표|경로선|등압선|벡터|분해도|cross[ -]?section|cutaway|see[ -]through|transparent|schematic|arrows?|diagram|exploded view/i;
const alternateAngle = /뒷(?:면|모습|쪽)|후면|측면|옆면|옆에서|아래에서|뒤에서|위에서|탑뷰|rear view|back view|side[ -](?:view|on)|top[ -]down|from (?:behind|above|below|the side)|underneath/i;
const liveEvent = /실시간|생중계|오늘|어제|올해|이번\s*(?:분출|분화)|현재\s*(?:분출|분화)|live (?:view|footage)|today|yesterday|this year/i;

function fanDiagram(material, question, title, visual) {
  // A generated shot may repeat the previous motor visual even after the
  // narration has moved to airflow. The spoken clause is the source of truth.
  const request = question + ' ' + title;
  const air = /공기|바람|\bair(?:flow)?\b/i.test(title);
  const transport = /밀[어려립]|미는|밉니다|흘[러렀]|흐[르른름릅]|불어|불게|불고|내보[내냅]|보[내냅]|토출|송풍|빨아들|흡입|빠져나|바람.{0,10}(?:나옵|나오|나가|생[겨기깁]|만[들듭])|push|blow|flow/i.test(title);
  const contraryFlow = /(?:앞|전면).{0,8}(?:뒤|후면)로|역(?:방향|회전|류)|좌우|선회|시계\s*(?:방향|반대)|위에서|위쪽으로|아래쪽으로|옆으로|리본.{0,12}(?:보여|실험)|reverse|oscillat|clockwise/i.test(request);
  const anotherView = /정면|앞에서|뒤에서|뒷면|후면에서|위에서|아래에서|front view|back view|rear view|top view/i.test(question);
  if (air && transport && !contraryFlow && !anotherView &&
      !/공기.{0,8}밀지\s*않|바람.{0,8}(?:없|아니|않|안\s*나)|압력\s*(?:분포|곡선)|소음|소리|냄새|진동|압축/i.test(title)) {
    return ['air', material.role === 'result' ? 10 : 9];
  }
  const pair = /고정자|stator/i.test(title) && /회전자|rotor/i.test(title);
  const field = /자기장|자력|전자기|magnetic/i.test(title);
  const section = diagram.test(title + ' ' + visual) || material.action === 'cutaway';
  if (pair && (field || section) && !/뒷면|뒤에서|측면|옆에서|위에서|아래에서|시계\s*방향|반시계|극수|브러시리스|영구\s*자석|brushless|permanent.magnet/i.test(request)) {
    return ['motorSection', material.role === 'mechanism' ? 10 : 9];
  }
  return null;
}

function mentionsOtherPeak(text) {
  const peaks = text.match(/[가-힣]{2,}산(?=[은는이가을를의에과도\s,?.!]|$)/gu) || [];
  return peaks.some(name => !name.endsWith('화산') && !helens.test(name)) ||
    /\b(?:mount|mt\.?)\s+(?!st\.?\s+helens\b)[a-z]+/i.test(text);
}

function observation(question, material) {
  const title = String(material?.title || '');
  const visual = String(material?.visual || '').trim();
  const subject = material?.scene?.subjects?.[material?.subject]?.name || '';
  const topic = [question, title, subject].join(' ');
  const direction = [question, title, visual].join(' ');
  const matches = [];
  // Later parts of a split cue request a new composition of the same words.
  if (material?.part > 0) return matches;
  const axialFan = fan.test(topic) && !differentFan.test(direction);
  if (axialFan) {
    const diagramMatch = fanDiagram(material, question, title, visual);
    if (diagramMatch) return [diagramMatch];
  }
  if (material?.action === 'cutaway' || diagram.test(direction) || alternateAngle.test(direction)) return matches;
  if (axialFan) {
    const blade = /날개|블레이드|허브|\b(?:blades?|hub)\b/i.test(title);
    const motor = /모터|전동기|회전자|고정자|\b(?:motor|rotor|stator)\b/i.test(title);
    const shaft = /회전축|중심축|모터\s*축|\bshaft\b/i.test(title);
    // The photographs cannot show these hidden joints or air movement.
    const hidden = /키\s*홈|나사산|잠금\s*너트|스플라인|단면|압력차|압력\s*차|기압|베르누이|양력|유선|공기\s*흐름|airflow|pressure|cross.section/i.test(title);
    const countsBlades = /(?:[0-9]+|두|세|네|다섯|여섯)\s*(?:개|장|엽)|(?:two|three|four|five|six)[ -]blad/i.test(direction);
    if (!hidden && !countsBlades && blade && (!visual || /날개|블레이드|허브|blade|hub/i.test(visual)) &&
        /중심|중앙|허브|축|달[려린]|붙|날개가\s*(?:돌|회전)|모양|각도|기울|blade|hub/i.test(title)) {
      matches.push(['blades', material.role === 'context' ? 4 : 3]);
    }
    if (!hidden && motor && (!visual || /모터|전동기|회전자|고정자|회전축|코일|권선|rotor|stator|shaft|motor/i.test(visual)) &&
        (shaft || /회전자|고정자|코일|권선|감긴|rotor|stator|windings?/i.test(title))) {
      matches.push(['rotor', material.role === 'mechanism' ? 5 : 4]);
    }
  }
  if (volcano.test(topic) && !otherVolcano.test(topic + ' ' + visual) &&
      !mentionsOtherPeak(direction) && !liveEvent.test(direction)) {
    const years = direction.match(/\b(?:1[0-9]{3}|20[0-9]{2})\b/g) || [];
    const explicitDate = /\d+\s*(?:월|일)|\d{4}-\d{2}-\d{2}/.test(direction);
    const ashDateMatches = !explicitDate || /5\s*월\s*18\s*일|1980-05-18/.test(direction);
    if (!kilauea.test(topic + ' ' + visual) && years.every(year => year === '1980') && ashDateMatches &&
        (!visual || /화산재|분연주|재\s*기둥|ash|eruption column/i.test(visual)) &&
        /화산재|분연주|재\s*기둥|ash (?:cloud|plume|column)/i.test(title) &&
        /기둥|분출|분연주|하늘|솟|뿜|치솟|분연|분사|plume|column|erupt/i.test(title)) {
      matches.push(['ash', 4]);
    }
    if (!helens.test(topic + ' ' + visual) && !years.length && !explicitDate &&
        (!visual || /용암|lava/i.test(visual)) && /용암|\blava\b/i.test(title) &&
        /흐[르른를름]|흘[러렀]|굳[는어은]|식으|땅\s*위|지표|flow|crust|surface/i.test(title) &&
        !/지하|분수|기둥|화산재|바닷속|under(?:ground|water)|fountain/i.test(title)) {
      matches.push(['lava', 4]);
    }
  }
  return matches;
}

// Reserve the most specific match first, so an introductory mention cannot
// consume the only motor photo before the sentence explaining its shaft.
export function selectReferenceMaterials(question, materials) {
  const result = materials.map(() => null);
  const used = new Set();
  const candidates = materials.flatMap((material, index) =>
    observation(question, material).map(([key, score]) => ({ index, key, score })));
  candidates.sort((a, b) => b.score - a.score || a.index - b.index);
  for (const { index, key } of candidates) {
    if (result[index] || used.has(key)) continue;
    result[index] = references[key];
    used.add(key);
  }
  return result;
}

const viewNames = { front: '정면', side: '측면', back: '후면', top: '바로 위', bottom: '바로 아래' };

// A named side is an observation point only when the speaker asks to look there.
export function observationViews(text) {
  if (!/보여|보면|보이|보는|봤|본|볼래|보자|바라|내려다|올려다|관찰|시점|모습|생겼|생긴|생긴지|[면쪽]만|면도/u.test(text)) return [];
  const angles = text.replace(/(위|옆|뒤|앞|아래)(?:와|과|랑|하고)\s*(?=(?:위|옆|뒤|앞|아래)(?:쪽)?에서)/gu, '$1에서 ');
  const directions = [
    ['back', /뒤(?:쪽|편|에서)|뒷면|후면/u],
    ['top', /위(?:쪽에서|에서)|윗면|상면|조감/u],
    ['side', /옆(?:에서|쪽|면)|측면/u],
    ['front', /앞(?:에서|쪽|면)|정면/u],
    ['bottom', /아래(?:쪽)?에서|밑(?:에서|면)|저면/u],
  ];
  return directions.filter(([, expression]) => expression.test(angles)).map(([view]) => view);
}

// Archived replies have named objects and shots but no two-dimensional artwork.
// Keep the observations for individual plates without rendering the old meshes.
export function flattenLegacyScene(scene, cues, question = '') {
  if (scene?.type !== 'model3d') return scene;
  if (!Array.isArray(scene.objects) || !Array.isArray(cues) || !cues.length || cues.length > 5 ||
      !cues.every(cue => typeof cue?.ko === 'string')) return null;
  const names = scene.objects.slice(0, 6).map(object =>
    typeof object?.name === 'string' ? object.name.trim().slice(0, 48) : '');
  if (!names.some(Boolean)) return null;
  const nameAt = index => Number.isInteger(index) ? names[index] : undefined;

  const requested = observationViews(question);
  const subjects = [];
  const shots = cues.map(({ ko }, cue) => {
    const old = scene.shots?.[cue];
    const inside = old?.action === 'section' && nameAt(old.other);
    const name = inside || nameAt(old?.subject) || names.find(value => value && ko.includes(value)) || names.find(Boolean);
    let subject = subjects.findIndex(item => item.name === name);
    if (subject < 0) {
      subject = subjects.length;
      subjects.push({ name, x: 50, y: 50, size: 68, shapes: [], pictograph: '' });
    }
    const view = requested.length === 1 ? requested[0] : observationViews(ko)[0] || old?.view;
    const aspect = typeof view === 'string' && Object.hasOwn(viewNames, view) ? viewNames[view] + '에서 관찰한 ' : '';
    const form = old?.action === 'section' ? '단면도' : '관찰 자료';
    const visual = (aspect + name + '의 ' + form + '. ' + ko).slice(0, 300);
    return { subject, other: subject, action: cue === 0 ? 'reveal' : 'detail', visual };
  });
  return { type: 'illustration', subjects, shots, cueCount: cues.length };
}

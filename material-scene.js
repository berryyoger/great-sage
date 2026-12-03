// These scene types already name the subjects and identify which ones a
// spoken clause connects. Reuse that plan for independently illustrated shots.
export function asMaterialScene(scene) {
  if (!['diagram', 'compare', 'sequence'].includes(scene?.type)) return;
  const names = scene.type === 'diagram' ? scene.nodes?.map(node => node.label) : scene.labels;
  if (!Array.isArray(names) || names.length < 2 || !names.every(name => typeof name === 'string' && name.trim())) return;
  if (!scene.beats?.length || scene.beats.length !== scene.cueCount) return;
  const subjects = names.map((name, i) => ({
    name, x: 20 + 60 * i / (names.length - 1), y: 50, size: 42,
  }));
  const shots = [];
  for (const { action, from, to } of scene.beats) {
    if (!Number.isInteger(from) || !subjects[from] || !Number.isInteger(to) || !subjects[to]) return;
    // A trace names a relationship. Its destination is the new evidence for
    // the sentence, but the image prompt still receives the whole sentence.
    const subject = action === 'trace' ? to : from;
    shots.push({ action: action === 'focus' ? 'detail' : 'reveal', subject, other: subject === to ? from : to });
  }
  return { type: 'illustration', subjects, shots, cueCount: scene.cueCount };
}

// A material is a source composition for one spoken clause (or one part of it).
// Keep the opening response marker outside the body storyboard.
export function planMaterials(scene, cues) {
  if (!scene?.subjects?.length || !cues.length || scene.shots?.length !== cues.length) return [];
  const parts = cues.map(() => 1);
  if (parts.length === 1) parts[0] = 3;
  if (parts.length === 2) parts[cues[1].ja.length > cues[0].ja.length ? 1 : 0] = 2;
  const count = parts.reduce((sum, n) => sum + n, 0);
  const materials = [];
  for (const [cue, shot] of scene.shots.entries()) {
    for (let part = 0; part < parts[cue]; part++) {
      const index = materials.length;
      const role = index === 0 ? 'context' : index === count - 1 ? 'result' : index === 1 ? 'mechanism' : 'evidence';
      const subject = shot.action === 'cutaway' && role !== 'context' ? shot.other : shot.subject;
      materials.push({ index, cue, part, parts: parts[cue], role, subject, action: shot.action,
        title: cues[cue].ko, visual: shot.visual, scene });
    }
  }
  return materials;
}

// Place additional shots inside the spoken portion. Snap to a measured
// breath when it is close to the intended cut, keeping adjacent shots legible.
export function timeMaterials(materials, cue, timing) {
  const shots = materials.filter(material => material.cue === cue);
  const voiced = timing?.duration > 0 && timing.voicedEnd > 0
    ? Math.max(.25, Math.min(1, timing.voicedEnd / timing.duration)) : 1;
  const interval = voiced / shots.length;
  const starts = shots.map((_, part) => {
    if (part === 0) return 0;
    const target = interval * part;
    let cut = target;
    let distance = interval * .27;
    for (const pause of timing?.pauses || []) {
      if (Math.abs(pause - target) < distance) {
        distance = Math.abs(pause - target);
        cut = pause;
      }
    }
    return cut;
  });
  return shots.map((material, i) => ({ material, start: starts[i], end: starts[i + 1] ?? 1 }));
}

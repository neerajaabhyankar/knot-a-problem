// Why one arm has to go in as pieces: in the finished model, no whole arm can
// leave (or arrive) along any straight line. Tried for an R arm and an L arm
// (every other arm is one of these under the symmetry), over 4000 directions,
// with the tubes at full size and at 40%.
//
//     node caged.mjs           writes caged.json
import { writeFileSync } from 'node:fs';
import { build, DESIGN } from './model.mjs';
import { sat, mul } from './geometry.mjs';
import { swept, fibonacci } from './plan.mjs';

const DIRS = fibonacci(4000);
function freeDirections(M, X) {
  let free = 0, best = -Infinity;
  for (const w of DIRS) {
    const S = swept(X.solid, [0, 0, 0], mul(w, 3));
    let g = Infinity;
    for (const Y of M.arms) {
      if (Y.id === X.id) continue;
      const s = sat(S, Y.solid);
      // its two neighbours touch it on the cut faces: leaving them is fine, cutting into them is not
      g = Math.min(g, Y.id === X.prev || Y.id === X.next ? (s < -1e-9 ? s : Infinity) : s);
      if (g < best) break;
    }
    if (g > 0) free++;
    best = Math.max(best, g);
  }
  return { free, bestGap: best };
}
const out = { directions: DIRS.length, cases: [] };
for (const k of [1, 0.4]) {
  const M = build({ ...DESIGN, section: DESIGN.section.map(([a, b]) => [a * k, b * k]) });
  for (const X of [M.arms[0], M.arms[1]]) {
    const r = freeDirections(M, X);
    out.cases.push({ scale: k, arm: X.type, ...r, bestGapMm: r.bestGap * DESIGN.mmPerUnit });
    console.log(`tubes x${k}, ${X.type} arm: ${r.free} of ${DIRS.length} directions free; best leaves an overlap of ${(-r.bestGap * DESIGN.mmPerUnit).toFixed(2)} mm`);
  }
}
writeFileSync(new URL('./caged.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');

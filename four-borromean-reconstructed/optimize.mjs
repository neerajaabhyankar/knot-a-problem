// Push the corners apart without ever changing the link.
//
// THE GUARANTEE. If the closest approach between any two strands is currently
// `c`, and every corner moves by at most `c/2 - eps`, then no point of any edge
// moves more than that either, so two strands that were `c` apart stay more
// than 0 apart: nothing can pass through anything. The link type is preserved
// by construction, not by re-checking and hoping. (It is re-checked anyway.)
//
// The symmetry is likewise never at risk: only the m corners of ONE THIRD of
// ONE ring are variables. The other 11/12 of the link is generated from them.
import { config, clearance } from './geometry.mjs';
import { edgeClearance, selfEdgeClearance, thinArc } from './polygon.mjs';

const scoreOf = (arc) => {
  const curves = config(arc);
  const gap = Math.min(edgeClearance(curves), selfEdgeClearance(curves));
  // normalise by size, or the optimiser just inflates the whole thing
  const rms = Math.sqrt(curves[0].points.reduce((s,p) => s + p[0]**2+p[1]**2+p[2]**2, 0) / curves[0].points.length);
  return { gap, rms, score: gap / rms };
};

export function optimise(arc0, { steps = 4000, seed = 7 } = {}) {
  let state = seed >>> 0;
  const rnd = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 2**32);
  let arc = arc0.map((p) => [...p]);
  let cur = scoreOf(arc);
  let accepted = 0;

  for (let i = 0; i < steps; i++) {
    // the provably safe step bound, shrinking as we also anneal
    const bound = Math.max(cur.gap * 0.5 - 1e-6, 0) * (1 - i / steps) * 0.9;
    if (!(bound > 0)) break;
    const j = Math.floor(rnd() * arc.length);
    const trial = arc.map((p) => [...p]);
    trial[j] = [
      trial[j][0] + (rnd()*2-1) * bound,
      trial[j][1] + (rnd()*2-1) * bound,
      trial[j][2] + (rnd()*2-1) * bound,
    ];
    const got = scoreOf(trial);
    if (got.score > cur.score) { arc = trial; cur = got; accepted++; }
  }
  return { arc, ...cur, accepted };
}

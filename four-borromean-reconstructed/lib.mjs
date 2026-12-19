// Asking knotlib what a set of curves actually is.
import { project, directions, simplify, DegenerateProjection } from '../knotlib/index.js';
import { fingerprint, linking } from '../knotlib/index.js';
import { borromean, circle } from '../knotlib/test/fixtures.mjs';

/**
 * knotlib's own `choose()` cannot be used here, and the reason is a bug report
 * rather than a preference.
 *
 * `project()` runs five genericity checks and raises `DegenerateProjection`
 * when one fails; `choose()` skips exactly those. But a direction can pass all
 * five and still produce a diagram that fails the Euler check inside the
 * `Diagram` constructor -- "12 crossings in 1 piece(s) need 14 faces, traced
 * 12". That arrives as a bare `Error`, `choose()` does not catch it, and one
 * bad sample kills the whole direction search. It fires on roughly 1 in 300 of
 * the corrugated curves here, so it is not a rare-event curiosity.
 *
 * Locally: treat any throw as "this direction is unusable", which is the policy
 * `choose()` already applies to the five named failures.
 */
export function bestProjection(curves, samples = 128) {
  let best = null, usable = 0;
  for (const d of directions(samples)) {
    let got;
    try { got = project(curves, d); } catch { continue; }
    usable++;
    if (!best || got.diagram.n < best.diagram.n) best = got;
  }
  if (!best) throw new DegenerateProjection(`no usable direction among ${samples}`);
  return { ...best, tried: samples, usable };
}

/** Fingerprint (component count + linking numbers + Jones) or the reason there isn't one. */
export function idOf(curves, samples = 128) {
  try {
    const { diagram, usable } = bestProjection(curves, samples);
    return { ok: true, n: diagram.n, diagram, print: fingerprint(diagram), lk: linking(diagram).value, usable };
  } catch (e) {
    return { ok: false, why: `${e.constructor.name}: ${e.message}` };
  }
}

/** Reduce a diagram as far as R1 and R2 will take it. */
export function reduce(diagram) {
  const out = simplify(diagram);
  return out.diagram ?? out;
}

export const REFERENCE = {
  borromean: idOf(borromean(), 96).print,
  unlink3: idOf([circle({ at: [-3,0,0] }), circle(), circle({ at: [3,0,0] })], 32).print,
};

/** Every 3-ring sublink, labelled by the tetrahedron vertex it weaves around. */
export function sublinks(curves) {
  return [0,1,2,3].map((k) => ({
    dropped: k,
    vertex: k + 1,
    curves: curves.filter((_, i) => i !== k),
  }));
}

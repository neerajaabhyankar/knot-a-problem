// Straight edges and corners: the same link, built from four flat-sided rings.
//
// WHY THIS IS NOT JUST A DRAWING CHANGE. Replacing a smooth ring by a polygon
// moves the strand. Move it far enough and it passes through another ring, and
// then it is a different link. So each candidate polygon has to be re-verified
// from scratch, and most of the coarse ones fail.
//
// The symmetry comes for free. A ring is built as arc + R3(arc) + R3^2(arc), so
// ANY subset of the stored arc yields a ring that is still exactly 3-fold
// symmetric, and the four rings are still exact images of each other. Corner
// count is therefore the only thing being searched.
import { ARC, ringA, config, clearance, checkSymmetry } from './geometry.mjs';

/** Take `m` corners out of the 48-point arc, starting at `offset`. */
export function thinArc(m, offset = 0) {
  const stride = ARC.length / m;
  return Array.from({ length: m }, (_, i) => ARC[(Math.round(i * stride) + offset) % ARC.length]);
}

/** A polygonal link with 3*m corners per ring. */
export const polygonConfig = (m, offset = 0) => config(thinArc(m, offset));

// --- distances between straight edges, which vertex sampling gets wrong ------
const sub = (a,b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];

/** Shortest distance between two line SEGMENTS. */
function segDist(p0, p1, q0, q1) {
  const u = sub(p1,p0), v = sub(q1,q0), w = sub(p0,q0);
  const a = dot(u,u), b = dot(u,v), c = dot(v,v), d = dot(u,w), e = dot(v,w);
  const D = a*c - b*b;
  let s, t;
  if (D < 1e-12) { s = 0; t = (c > 1e-12) ? e/c : 0; }
  else { s = (b*e - c*d)/D; t = (a*e - b*d)/D; }
  s = Math.max(0, Math.min(1, s)); t = Math.max(0, Math.min(1, t));
  // one refinement pass after clamping, which is what makes the clamp correct
  t = Math.max(0, Math.min(1, (b*s + e)/(c > 1e-12 ? c : 1)));
  s = Math.max(0, Math.min(1, (b*t - d)/(a > 1e-12 ? a : 1)));
  const diff = [w[0] + s*u[0] - t*v[0], w[1] + s*u[1] - t*v[1], w[2] + s*u[2] - t*v[2]];
  return Math.hypot(...diff);
}

const edges = (c) => c.points.map((p, i) => [p, c.points[(i+1) % c.points.length]]);

/** Closest approach between edges of two DIFFERENT rings. */
export function edgeClearance(curves) {
  let best = Infinity;
  for (let a = 0; a < curves.length; a++) {
    for (let b = a+1; b < curves.length; b++) {
      for (const [p0,p1] of edges(curves[a])) {
        for (const [q0,q1] of edges(curves[b])) best = Math.min(best, segDist(p0,p1,q0,q1));
      }
    }
  }
  return best;
}

/** Closest approach between non-adjacent edges of the SAME ring. */
export function selfEdgeClearance(curves) {
  let best = Infinity;
  for (const c of curves) {
    const E = edges(c), n = E.length;
    for (let i = 0; i < n; i++) {
      for (let j = i+2; j < n; j++) {
        if (i === 0 && j === n-1) continue;
        best = Math.min(best, segDist(E[i][0], E[i][1], E[j][0], E[j][1]));
      }
    }
  }
  return best;
}

/** Edge lengths, which decide whether a paper model is buildable. */
export function edgeStats(curves) {
  const L = edges(curves[0]).map(([p,q]) => Math.hypot(...sub(p,q)));
  return { min: Math.min(...L), max: Math.max(...L), distinct: new Set(L.map(x=>x.toFixed(4))).size };
}

// The geometry the paper model is built from: rings, mitre frames, arm solids.
//
// THE ONE FACT EVERYTHING RESTS ON. Two straight tubes meet at a corner on the
// plane that bisects the angle between the two arm BODIES; its normal is
// t_in + t_out. Reflecting one arm in that plane lands it exactly on the other,
// so their cut ends coincide face for face (a mitre, like a picture frame) —
// provided the next arm's cross-section is the previous one's reflection.
// Carried all the way round, that rule must come back to where it started.
//
// For the rings used here it does, for ANY cross-section, because each ring is
// mirror-symmetric and the mirror plane through each corner IS the mitre plane
// there. See `ringOf` below and ReadMe.md.
import { fromArc } from '../lib/polygon.mjs';

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a) => mul(a, 1 / len(a));
export const deg = (r) => r * 180 / Math.PI;
export const reflect = (v, n) => sub(v, mul(n, 2 * dot(v, n)));

/** The 3-fold rotation that carries ring A to itself, two corners on. */
export const R3 = ([x, y, z]) => [z, x, y];
const R3i = ([x, y, z]) => [y, z, x];
/** The half-turns that carry ring A to rings B, C, D. */
export const TO_RING = [(p) => p, ([x, y, z]) => [x, -y, -z], ([x, y, z]) => [-x, y, -z], ([x, y, z]) => [-x, -y, z]];

const AXIS = unit([1, 1, 1]);
const E1 = unit([1, -1, 0]);
const E2 = cross(AXIS, E1);

/**
 * The two generator corners of a mirror-symmetric ring.
 *
 * Put corner p and the rotated corner R3(q) on one plane through the ring's
 * 3-fold axis (the plane at angle `beta` about it). Reflection in that plane
 * then fixes p and R3(q) and swaps the others in pairs, so the ring is its own
 * mirror image — and a mirror plane through a corner, swapping the two arms
 * that meet there, is necessarily the plane bisecting them: the mitre plane.
 * Five numbers: beta, and two coordinates for each corner in that plane.
 */
export function arcOf([beta, a, h, b, k]) {
  const w = add(mul(E1, Math.cos(beta)), mul(E2, Math.sin(beta)));
  return [add(mul(w, a), mul(AXIS, h)), R3i(add(mul(w, b), mul(AXIS, k)))];
}

/** All four rings (6 corners each) from the two generator corners. */
export const ringsOf = (arc) => fromArc(arc).map((c) => c.points);

/** Mitre normal at each corner of a ring: the bisector of the two arm bodies. */
export function mitres(ring) {
  const n = ring.length;
  const T = ring.map((p, i) => unit(sub(ring[(i + 1) % n], p)));
  return { T, M: ring.map((_, i) => unit(add(T[(i - 1 + n) % n], T[i]))) };
}

/**
 * A frame for each arm, carried from arm to arm by reflection in the mitre
 * plane. `u` of arm 0 points along the ring's axis (made perpendicular to the
 * arm); every other arm's frame is whatever the reflections make of it. That is
 * what makes one cross-section, written once in arm 0's frame, the right one
 * for every arm. `closure` is how far the frame misses itself after one lap.
 */
export function framesOf(ring) {
  const n = ring.length;
  const { T, M } = mitres(ring);
  let u = unit(sub(AXIS, mul(T[0], dot(AXIS, T[0]))));
  const F = [];
  for (let i = 0; i < n; i++) {
    if (i > 0) u = reflect(u, M[i]);
    F.push({ i, a: ring[i], b: ring[(i + 1) % n], t: T[i], u, v: cross(T[i], u),
             L: len(sub(ring[(i + 1) % n], ring[i])), mStart: M[i], mEnd: M[(i + 1) % n] });
  }
  return { F, closure: len(sub(reflect(u, M[0]), F[0].u)) };
}

/**
 * One arm as a solid: the prism of cross-section `sec` ([[u, v], ...],
 * counter-clockwise) along the arm, cut on the mitre plane at each end. Points
 * on crease j (the prism edge through section corner j) are at distance
 * `lamS[j]` .. `lamE[j]` along the arm from its start corner.
 */
export function armSolid(f, sec) {
  const k = sec.length;
  const off = sec.map(([a, b]) => add(mul(f.u, a), mul(f.v, b)));
  const lamS = off.map((o) => -dot(o, f.mStart) / dot(f.t, f.mStart));
  const lamE = off.map((o) => f.L - dot(o, f.mEnd) / dot(f.t, f.mEnd));
  const S = off.map((o, j) => add(add(f.a, o), mul(f.t, lamS[j])));
  const E = off.map((o, j) => add(add(f.a, o), mul(f.t, lamE[j])));
  const faces = [];
  for (let j = 0; j < k; j++) faces.push([S[j], S[(j + 1) % k], E[(j + 1) % k], E[j]]);
  faces.push([...S].reverse(), [...E]);
  const edges = [];
  for (let j = 0; j < k; j++) edges.push([S[j], E[j]], [S[j], S[(j + 1) % k]], [E[j], E[(j + 1) % k]]);
  const normals = off.map((o, j) => unit(cross(sub(off[(j + 1) % k], o), f.t)));
  normals.push(f.mStart, f.mEnd);
  const dirs = [f.t, ...normals.slice(0, k).map((n) => unit(cross(n, f.mStart))),
                ...normals.slice(0, k).map((n) => unit(cross(n, f.mEnd)))];
  return { verts: [...S, ...E], start: S, end: E, faces, edges, normals, dirs, lamS, lamE,
           minLength: Math.min(...lamE.map((e, j) => e - lamS[j])) };
}

/** A solid moved by a rigid map `g` (a rotation, here). */
export const moved = (S, g) => ({ ...S, verts: S.verts.map(g), start: S.start.map(g), end: S.end.map(g),
  faces: S.faces.map((f) => f.map(g)), edges: S.edges.map((e) => e.map(g)), normals: S.normals.map(g), dirs: S.dirs.map(g) });

// --- separation between convex solids ---------------------------------------

const span = (V, a) => { let lo = Infinity, hi = -Infinity; for (const p of V) { const x = dot(p, a); if (x < lo) lo = x; if (x > hi) hi = x; } return [lo, hi]; };

/**
 * Separating-axis test for two convex solids. Positive: they are apart, and
 * this is the widest gap along any candidate axis (never more than their true
 * distance, so it is safe to use as a clearance). Negative: they overlap, by
 * this much along the axis that overlaps least. Candidate axes are every face
 * normal of both and every cross product of their edge directions, which is
 * complete for convex polyhedra.
 */
export function sat(P, Q) {
  const axes = [...P.normals, ...Q.normals];
  for (const a of P.dirs) for (const b of Q.dirs) { const c = cross(a, b), l = len(c); if (l > 1e-9) axes.push(mul(c, 1 / l)); }
  let gap = -Infinity, overlap = Infinity;
  for (const ax of axes) {
    const [a0, a1] = span(P.verts, ax), [b0, b1] = span(Q.verts, ax);
    const ov = Math.min(a1 - b0, b1 - a0);
    if (-ov > gap) gap = -ov;
    if (ov < overlap) overlap = ov;
  }
  return gap > 0 ? gap : -overlap;
}

function segSeg(p0, p1, q0, q1) {
  const u = sub(p1, p0), v = sub(q1, q0), w = sub(p0, q0);
  const a = dot(u, u), b = dot(u, v), c = dot(v, v), d = dot(u, w), e = dot(v, w), D = a * c - b * b;
  let s = D < 1e-14 ? 0 : Math.max(0, Math.min(1, (b * e - c * d) / D));
  const t = c > 1e-14 ? Math.max(0, Math.min(1, (b * s + e) / c)) : 0;
  s = a > 1e-14 ? Math.max(0, Math.min(1, (b * t - d) / a)) : 0;
  return len(sub(add(p0, mul(u, s)), add(q0, mul(v, t))));
}
function pointFace(p, face) {
  const n = unit(cross(sub(face[1], face[0]), sub(face[2], face[0])));
  const h = dot(sub(p, face[0]), n), q = sub(p, mul(n, h));
  for (let i = 0; i < face.length; i++) {
    const a = face[i], b = face[(i + 1) % face.length];
    if (dot(cross(sub(b, a), sub(q, a)), n) < -1e-12) return Infinity;   // lands outside: an edge pair covers it
  }
  return Math.abs(h);
}
/** True distance between two convex solids that do not overlap: the closest pair of features. */
export function distance(P, Q) {
  let d = Infinity;
  for (const [a, b] of P.edges) for (const [c, e] of Q.edges) d = Math.min(d, segSeg(a, b, c, e));
  for (const p of P.verts) for (const f of Q.faces) d = Math.min(d, pointFace(p, f));
  for (const p of Q.verts) for (const f of P.faces) d = Math.min(d, pointFace(p, f));
  return d;
}
/** Signed clearance: the true distance if apart, minus the overlap if they intersect. */
export const clearance = (P, Q) => { const s = sat(P, Q); return s > 0 ? distance(P, Q) : s; };

/**
 * How far a cross-section comes back rotated after two corners (mapped home by
 * the 3-fold), in degrees. Zero is what lets one cross-section serve all six
 * arms; for a mirror-symmetric ring it is zero exactly.
 */
export function twist(ring) {
  const { M } = mitres(ring);
  const t0 = unit(sub(ring[1], ring[0]));
  const e0 = unit(cross(t0, [0.3, 0.5, 0.8]));
  const back = R3i(reflect(reflect(e0, M[1]), M[2]));
  return deg(Math.atan2(dot(cross(e0, back), t0), dot(e0, back)));
}

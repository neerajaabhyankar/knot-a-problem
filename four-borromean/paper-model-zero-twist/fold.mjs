// The flat pattern as a hinged chain: which piece of paper hangs off which,
// about which line, and by how much it turns. The page animates exactly this;
// `chainCheck` runs the chain to the end and measures how far it lands from
// the solid arm, so the animation is a check, not an illustration.
import { add, sub, mul, dot, cross, len, unit } from './geometry.mjs';

/** Net coordinates (x, y, 0) -> 3D, for one face of the arm: an isometry, so its axes are unit vectors. */
function frameOfFace(N, m) {
  const O = N.fold(m, [0, 0]);
  const ex = sub(N.fold(m, [1, 0]), O), ey = sub(N.fold(m, [0, 1]), O);
  return { O, ex, ey, ez: cross(ex, ey) };
}
const toLocal = (F, v) => [dot(v, F.ex), dot(v, F.ey), dot(v, F.ez)];

/** Fold the flap onto the inside of face 0, `lift` above it so the two layers do not coincide. */
export const foldFlap = (N, p, lift = 0) => {
  const F = frameOfFace(N, 0);
  return add(N.fold(0, [p[0] - N.X[N.k] + N.X[0], p[1]]), mul(F.ez, lift));
};

/**
 * Pieces of paper and their hinges. Face `root` stays put; every other piece
 * turns about its hinge (a line in the flat pattern, with direction `axis`) by
 * `angle`, relative to the piece it hangs from.
 */
export function chainOf(N, { root = 1, lift = 0 } = {}) {
  const k = N.k, pieces = [];
  const place = (id) => (id.startsWith('face') ? (p) => N.fold(+id.slice(4), p)
    : id === 'flap' ? (p) => foldFlap(N, p, lift)
    : (p) => N.foldTab(N.tabs[+id.slice(3)], p));
  const polyOf = (id) => (id.startsWith('face') ? N.faces[+id.slice(4)].poly : id === 'flap' ? N.flap : N.tabs[+id.slice(3)].poly);
  const add2 = (id, parent, h0, h1) => {
    const axis = unit([h1[0] - h0[0], h1[1] - h0[1], 0]);
    let angle = 0;
    if (parent) {
      // a point of the child well off the hinge: where it is flat, and where it ends up (in the parent's frame)
      const poly = polyOf(id);
      const q = poly.reduce((best, p) => {
        const d = Math.abs((p[0] - h0[0]) * axis[1] - (p[1] - h0[1]) * axis[0]);
        return d > best.d ? { p, d } : best;
      }, { p: null, d: -1 }).p;
      const along = (q[0] - h0[0]) * axis[0] + (q[1] - h0[1]) * axis[1];
      const f = [q[0] - h0[0] - axis[0] * along, q[1] - h0[1] - axis[1] * along, 0];
      const F = frameOfFace(N, +parent.slice(4));
      const H0 = place(parent)(h0), Q = place(id)(q);
      const a3 = sub(place(parent)(h1), H0);
      const a3u = unit(a3);
      const g3 = sub(sub(Q, H0), mul(a3u, dot(sub(Q, H0), a3u)));
      const g = toLocal(F, g3);
      angle = Math.atan2(dot(axis, cross(f, g)), dot(f, g));
    }
    pieces.push({ id, parent, hinge: [h0, h1], axis, angle, poly: polyOf(id) });
  };
  add2('face' + root, null, [0, 0], [0, 1]);
  for (let m = root - 1; m >= 0; m--) add2('face' + m, 'face' + (m + 1), [N.X[m + 1], N.lamS[m + 1]], [N.X[m + 1], N.lamE[m + 1]]);
  for (let m = root + 1; m < k; m++) add2('face' + m, 'face' + (m - 1), [N.X[m], N.lamS[m]], [N.X[m], N.lamE[m]]);
  if (N.flap) add2('flap', 'face' + (k - 1), [N.X[k], N.lamS[k]], [N.X[k], N.lamE[k]]);
  N.tabs.forEach((t, j) => add2('tab' + j, 'face' + t.m, t.cut[0], t.cut[1]));
  const F = frameOfFace(N, root);
  return { pieces, rootFrame: F };
}

// --- the same chain, run in plain JS (the page has an identical copy) --------
function rot(axis, a) {
  const [x, y, z] = axis, c = Math.cos(a), s = Math.sin(a), C = 1 - c;
  return [[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]];
}
const mv = (M, v) => [M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2], M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2], M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2]];
const mm = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
/** Rigid maps (R, t) for every piece at fold fraction s, in the root face's frame. */
export function posed(chain, s) {
  const T = new Map();
  for (const P of chain.pieces) {
    if (!P.parent) { T.set(P.id, { R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] }); continue; }
    const par = T.get(P.parent);
    const h = [P.hinge[0][0], P.hinge[0][1], 0];
    const Rl = rot(P.axis, P.angle * s);
    // x -> par( h + Rl (x - h) )
    const R = mm(par.R, Rl), t = add(mv(par.R, sub(h, mv(Rl, h))), par.t);
    T.set(P.id, { R, t });
  }
  return T;
}
/** Run the chain to the end and compare with where each corner should be. */
export function chainCheck(N, chain, target) {
  const T = posed(chain, 1), F = chain.rootFrame;
  const world = (p) => add(F.O, add(add(mul(F.ex, p[0]), mul(F.ey, p[1])), mul(F.ez, p[2])));
  let worst = 0;
  for (const P of chain.pieces) {
    const { R, t } = T.get(P.id);
    for (const q of P.poly) {
      const got = world(add(mv(R, [q[0], q[1], 0]), t));
      worst = Math.max(worst, len(sub(got, target(P.id, q))));
    }
  }
  return worst;
}

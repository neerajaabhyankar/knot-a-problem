// The flat pattern of one arm, and the map that folds it back up.
//
// The pattern is drawn as seen from the side that ends up INSIDE the tube —
// the side you draw on — with the arm's direction of travel pointing up the
// page. Faces run left to right; a glue flap on the right tucks inside the
// first face. Both ends are cut on the mitre plane, which on a flat face is a
// straight line between the two crease points.
//
// TABS. At the joint, each face of this arm meets the matching face of the
// next arm along one straight edge — the two faces are mirror images in the
// mitre plane. So a flap that carries on past the cut, folded along it, lies
// flat against the next arm's face. Unfolded onto this sheet it is simply the
// mirror image, across the cut line, of the last stretch of this arm's own
// face. That is the whole tab construction: no other angle enters.
import { add, sub, mul, dot, cross, len, unit, reflect } from './geometry.mjs';

const sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]];
const unit2 = (a) => { const l = Math.hypot(a[0], a[1]); return [a[0] / l, a[1] / l]; };
const crossz = (a, b) => a[0] * b[1] - a[1] * b[0];
/** Keep the part of convex polygon `poly` on the same side of the line (P, direction d) as point `keep`. */
function clipHalf(poly, P, d, keep) {
  const side = Math.sign(crossz(d, sub2(keep, P)));
  return clipBy(poly, (q) => side * crossz(d, sub2(q, P)));
}
/** Keep the part of `poly` with (q - P) . n <= 0. */
function clipHalfN(poly, P, n) { return clipBy(poly, (q) => -((q[0] - P[0]) * n[0] + (q[1] - P[1]) * n[1])); }
function clipBy(poly, val) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], vp = val(p), vq = val(q);
    if (vp >= 0) out.push(p);
    if ((vp >= 0) !== (vq >= 0)) { const t = vp / (vp - vq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return out;
}
/** Mirror point p across the line through a and b (2D). */
export function mirror2(p, a, b) {
  const d = [b[0] - a[0], b[1] - a[1]], L2 = d[0] * d[0] + d[1] * d[1];
  const s = ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / L2;
  const f = [a[0] + d[0] * s, a[1] + d[1] * s];
  return [2 * f[0] - p[0], 2 * f[1] - p[1]];
}

/**
 * @param f      the arm's frame (geometry.framesOf)
 * @param sec    cross-section, counter-clockwise, in the frame's (u, v)
 * @param opts   { tabs: 'end' | 'start' | null, depth, inset, flap, chamfer, flapGap }
 */
export function netOf(f, sec, { tabs = 'end', depth, inset, flap, chamfer = 0, flapGap = 0 } = {}) {
  const k = sec.length;
  // Inside view = the cross-section walked clockwise.
  const W = [sec[0], ...sec.slice(1).reverse(), sec[0]];
  const off = W.map(([a, b]) => add(mul(f.u, a), mul(f.v, b)));
  const lamS = off.map((o) => -dot(o, f.mStart) / dot(f.t, f.mStart));
  const lamE = off.map((o) => f.L - dot(o, f.mEnd) / dot(f.t, f.mEnd));
  const X = [0];
  for (let m = 0; m < k; m++) X.push(X[m] + len(sub(off[m + 1], off[m])));
  const faces = [];
  for (let m = 0; m < k; m++)
    faces.push({ m, poly: [[X[m], lamS[m]], [X[m + 1], lamS[m + 1]], [X[m + 1], lamE[m + 1]], [X[m], lamE[m]]],
                 width: X[m + 1] - X[m] });

  // Glue flap: overlaps the first face from the inside, so it is trimmed to
  // that face's two cut lines (pulled in by flapGap so it never shows).
  const cutS0 = (s) => lamS[0] + (lamS[1] - lamS[0]) * s / faces[0].width;
  const cutE0 = (s) => lamE[0] + (lamE[1] - lamE[0]) * s / faces[0].width;
  const Xk = X[k];
  const flapPoly = flap > 0 ? [
    [Xk, lamS[k]], [Xk + flap, cutS0(flap) + flapGap + flap * 0.4],
    [Xk + flap, cutE0(flap) - flapGap - flap * 0.4], [Xk, lamE[k]],
  ] : null;

  // Tabs. Where the zigzag cut dips into a crease, the tabs on either side
  // flare towards each other on the flat sheet; the free paper above that
  // crease is shared out along the bisector of the corner, so neither tab can
  // run into the other or into the next face.
  const tabList = [];
  if (tabs) {
    const lam = tabs === 'end' ? lamE : lamS, sgn = tabs === 'end' ? -1 : 1;
    const cutPt = (j) => [X[j], lam[j]];
    // the cut polyline, plus the flap's edge on the right, as the neighbours a tab must respect
    const pts = [...X.map((_, j) => cutPt(j))];
    if (flapPoly) pts.push(tabs === 'end' ? flapPoly[2] : flapPoly[1]);
    for (let m = 0; m < k; m++) {
      const a = cutPt(m), b = cutPt(m + 1);
      const at = (x) => [x, lam[m] + (lam[m + 1] - lam[m]) * (x - X[m]) / (X[m + 1] - X[m])];
      const P1 = at(X[m] + inset), P2 = at(X[m + 1] - inset);
      const back = (p, dd) => [p[0], p[1] + sgn * dd];
      const Q = [P1, P2, back(P2, depth), back(P1, depth)];
      let poly = Q.map((p, i) => (i < 2 ? p : mirror2(p, a, b)));
      const inside = [(P1[0] + P2[0]) / 2, (P1[1] + P2[1]) / 2 - sgn * 1e-6];
      for (const [P, A, C] of [[a, pts[m - 1], b], [b, a, pts[m + 2]]]) {
        if (!A || !C) continue;
        const d1 = unit2(sub2(A, P)), d2 = unit2(sub2(C, P));
        let bis = [d1[0] + d2[0], d1[1] + d2[1]];
        if (Math.hypot(...bis) < 1e-9) bis = [0, -sgn]; else bis = unit2(bis);
        if (bis[1] * -sgn < 0) bis = [-bis[0], -bis[1]];               // point away from the strip
        poly = clipHalf(poly, P, bis, inside);
      }
      if (chamfer > 0) {                                                 // take the far corners off
        const far = poly.slice(2);
        for (const c of [poly[poly.length - 1], poly[2]]) {
          const n = unit2(sub2(c, inside));
          poly = clipHalfN(poly, [c[0] - n[0] * chamfer, c[1] - n[1] * chamfer], n);
        }
      }
      tabList.push({ m, hinge: [P1, P2], poly, cut: [a, b] });
    }
  }

  /** Fold a point of face m back into 3D. */
  const fold = (m, [x, y]) => {
    const s = (x - X[m]) / (X[m + 1] - X[m]);
    const o = add(off[m], mul(sub(off[m + 1], off[m]), s));
    return add(add(f.a, o), mul(f.t, y));
  };
  /** Fold a point of tab m: undo the mirror, fold, then reflect in the mitre plane into the next arm. */
  const foldTab = (tab, p) => {
    const q = mirror2(p, tab.cut[0], tab.cut[1]);
    const P = fold(tab.m, q);
    const corner = tabs === 'end' ? f.b : f.a, n = tabs === 'end' ? f.mEnd : f.mStart;
    return add(corner, reflect(sub(P, corner), n));
  };
  return { k, X, W, lamS, lamE, faces, flap: flapPoly, tabs: tabList, fold, foldTab,
           width: Xk + (flap || 0), creases: X.slice(1, k).map((x, j) => ({ x, from: lamS[j + 1], to: lamE[j + 1] })) };
}


// Every claim the build instructions make, measured on this run.
//
//     node checks.mjs            prints the report, writes checks.json
//
// Nothing here is excluded for being "obviously fine". In particular the two
// arms that meet at a corner ARE tested against each other: they must touch on
// the cut face and nowhere overlap. (The previous attempt skipped exactly
// those pairs, and they overlapped by 11 mm.)
import { writeFileSync } from 'node:fs';
import { build, flatPiece } from './model.mjs';
import { sat, distance, sub, add, mul, dot, cross, len, unit, reflect, twist, mitres, R3 } from './geometry.mjs';
import { fromArc } from '../lib/polygon.mjs';
import { checkSymmetry } from '../lib/tetra.mjs';
import { allLinking } from '../lib/linking.mjs';
import { idOf, REFERENCE, sublinks } from '../lib/identify.mjs';

export function sat2(P, Q) {           // 2D convex polygons: positive = apart
  let best = -Infinity;
  for (const poly of [P, Q]) for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    let nx = b[1] - a[1], ny = -(b[0] - a[0]); const L = Math.hypot(nx, ny); if (L < 1e-12) continue; nx /= L; ny /= L;
    const pr = (V) => { let lo = Infinity, hi = -Infinity; for (const p of V) { const x = p[0] * nx + p[1] * ny; lo = Math.min(lo, x); hi = Math.max(hi, x); } return [lo, hi]; };
    const [a0, a1] = pr(P), [b0, b1] = pr(Q); best = Math.max(best, b0 - a1, a0 - b1);
  }
  return best;
}
const area2 = (p) => p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0) / 2;

export function runChecks(M = build(), { knotlib = true } = {}) {
  const out = {}, A = M.arms, margin = M.design.margin;
  const ok = (cond) => (cond ? 'PASS' : 'FAIL');

  // 1. the link
  const curves = fromArc(M.design.arc);
  let sym = 'exact, |T| = 12'; try { checkSymmetry(curves); } catch (e) { sym = 'FAILED ' + e.message; }
  const lk = allLinking(curves);
  out.link = { symmetry: sym, linking: lk.lk.map((x) => x.value), linkingSlop: lk.slop };
  if (knotlib) {
    const subs = sublinks(curves).map((s) => { const a = idOf(s.curves, 192); return a.ok ? a : idOf(s.curves, 768); });
    out.link.sublinkCrossings = subs.map((s) => (s.ok ? s.n : null));
    out.link.everyTripleBorromean = subs.every((s) => s.ok && s.print === REFERENCE.borromean);
  }

  // 2. why the joints close: each ring is its own mirror image in every mitre plane
  const ring = M.rings[0];
  const { M: mit } = mitres(ring);
  out.mirror = ring.map((c, i) => Math.max(...ring.map((p) => Math.min(...ring.map((q) => len(sub(add(c, reflect(sub(p, c), mit[i])), q)))))));
  out.twistDeg = twist(ring);
  out.frameClosure = M.closure;

  // 3. every pair of arms, as solids
  let worstApart = { d: Infinity }, worstJoint = 0, worstFace = 0;
  for (let a = 0; a < A.length; a++) for (let b = a + 1; b < A.length; b++) {
    const P = A[a], Q = A[b];
    const s = sat(P.solid, Q.solid);
    if (P.next === Q.id || Q.next === P.id) {
      // neighbours at a corner: must touch, never overlap, and share the cut face exactly
      worstJoint = Math.min(worstJoint, s);
      const [first, second] = P.next === Q.id ? [P, Q] : [Q, P];
      worstFace = Math.max(worstFace, ...first.solid.end.map((p, j) => len(sub(p, second.solid.start[j]))));
    } else {
      const d = s > 0 ? distance(P.solid, Q.solid) : s;
      if (d < worstApart.d) worstApart = { d, a: P.id, b: Q.id };
    }
  }
  out.solids = { pairs: A.length * (A.length - 1) / 2, closestNonNeighbours: worstApart, neighbourOverlap: -worstJoint,
                 cutFaceMismatch: worstFace, shortestCrease: Math.min(...A.map((x) => x.solid.minLength)) };

  // 4. congruence: one template (R) and its mirror image (L) make all 24
  const shape = (S) => { const D = []; for (let i = 0; i < S.verts.length; i++) for (let j = i + 1; j < S.verts.length; j++) D.push(len(sub(S.verts[i], S.verts[j]))); return D; };
  const same = (X, Y) => Math.max(...shape(X).map((d, i) => Math.abs(d - shape(Y)[i])));
  out.congruence = { R: Math.max(...A.filter((x) => x.type === 'R').map((x) => same(x.solid, A[0].solid))),
                     L: Math.max(...A.filter((x) => x.type === 'L').map((x) => same(x.solid, A[1].solid))) };
  // the L solid is the R solid reflected in the mitre plane they share
  const c1 = M.rings[0][1], m1 = mit[1];
  const mirrored = A[0].solid.verts.map((p) => add(c1, reflect(sub(p, c1), m1)));
  out.congruence.LisMirrorOfR = Math.max(...mirrored.map((p) => Math.min(...A[1].solid.verts.map((q) => len(sub(p, q))))));

  // 5. the flat patterns: they fold back onto the solids, and their pieces do not overlap on the sheet
  out.nets = {};
  for (const [name, arm] of [['R', A[0]], ['L', A[1]]]) {
    const N = arm.net;
    let fold = 0;
    for (const fc of N.faces) for (const p of fc.poly) { const P = N.fold(fc.m, p); fold = Math.max(fold, Math.min(...M.arms[arm.i].solid.verts.map((v) => len(sub(v, P))))); }
    const pieces = [...N.faces.map((f) => ['face ' + f.m, f.poly]), ...N.tabs.map((t) => ['tab ' + t.m, t.poly]), ['flap', N.flap]];
    let overlap = 0, overlapWhere = null;
    for (let a = 0; a < pieces.length; a++) for (let b = a + 1; b < pieces.length; b++) {
      const s = sat2(pieces[a][1], pieces[b][1]);
      if (s < overlap - 1e-12) { overlap = s; overlapWhere = `${pieces[a][0]} / ${pieces[b][0]}`; }
    }
    out.nets[name] = { foldError: fold, worstOverlapOnSheet: -overlap, where: overlapWhere,
                       tabAreas: N.tabs.map((t) => Math.abs(area2(t.poly))), faceWidths: N.faces.map((f) => f.width) };
  }

  // 6. tabs: on the next arm's face plane, inside that face by at least the inset, and clear of everything else
  let offPlane = 0, inside = Infinity, tabClear = Infinity, tabTab = Infinity;
  for (const arm of A) {
    const next = A[arm.next];
    for (const tab of arm.tabs) {
      const fits = next.solid.faces.slice(0, 3).map((face) => {
        const n = unit(cross(sub(face[1], face[0]), sub(face[2], face[0])));
        return { face, n, d: Math.max(...tab.verts.map((P) => Math.abs(dot(sub(P, face[0]), n)))) };
      }).sort((x, y) => x.d - y.d);
      const { face, n, d } = fits[0];
      offPlane = Math.max(offPlane, d);
      // distance from each tab corner to the face's two crease edges (edges 1 and 3 of the face quad run along the arm)
      for (const P of tab.verts) for (const e of [1, 3]) {
        const a = face[e], b = face[(e + 1) % 4];
        inside = Math.min(inside, dot(cross(sub(b, a), sub(P, a)), n) / len(sub(b, a)));
      }
      for (const other of A) if (other.id !== arm.id && other.id !== next.id) {
        const s = sat(tab, other.solid); tabClear = Math.min(tabClear, s > 0 ? distance(tab, other.solid) : s);
      }
    }
    for (let x = 0; x < arm.tabs.length; x++) for (let y = x + 1; y < arm.tabs.length; y++) tabTab = Math.min(tabTab, sat(arm.tabs[x], arm.tabs[y]));
  }
  out.tabs = { offPlane, minInsetFromCreases: inside, clearanceToOtherArms: tabClear, tabToTabInSameJoint: tabTab };

  out.verdict = {
    link: knotlib ? ok(out.link.everyTripleBorromean && out.link.linking.every((x) => x === 0) && sym.startsWith('exact')) : 'skipped',
    jointsClose: ok(Math.max(...out.mirror) < 1e-9 && Math.abs(out.twistDeg) < 1e-7 && out.frameClosure < 1e-9),
    neighboursMeetCleanly: ok(out.solids.neighbourOverlap < 1e-9 && out.solids.cutFaceMismatch < 1e-9),
    armsApart: ok(out.solids.closestNonNeighbours.d >= margin - 1e-12),
    armsWellFormed: ok(out.solids.shortestCrease > 0),
    oneTemplate: ok(out.congruence.R < 1e-9 && out.congruence.L < 1e-9 && out.congruence.LisMirrorOfR < 1e-9),
    netsFold: ok(out.nets.R.foldError < 1e-9 && out.nets.L.foldError < 1e-9),
    netsCutFromOneSheet: ok(out.nets.R.worstOverlapOnSheet < 1e-9 && out.nets.L.worstOverlapOnSheet < 1e-9),
    tabsSeated: ok(out.tabs.offPlane < 1e-9 && out.tabs.minInsetFromCreases >= M.design.tab.inset - 1e-9 && out.tabs.clearanceToOtherArms >= margin - 1e-12 && out.tabs.tabToTabInSameJoint > 0),
  };
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = runChecks();
  console.log(JSON.stringify(r, (k, v) => (typeof v === 'number' ? +v.toPrecision(6) : v), 1));
  writeFileSync(new URL('./checks.json', import.meta.url), JSON.stringify(r, null, 1) + '\n');
}

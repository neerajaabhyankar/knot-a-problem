// Everything the build page draws, in millimetres, computed on this run.
//
//     node export.mjs          writes page/model.json
//
// The page does no geometry of its own beyond running the hinge chain and the
// assembly paths written here, and both of those are checked in node first.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { build } from './model.mjs';
import { chainOf, chainCheck, foldFlap } from './fold.mjs';
import { runChecks } from './checks.mjs';
import { piecesFor } from './assemble.mjs';
import { add, sub, mul, dot, cross, len, unit, deg, TO_RING } from './geometry.mjs';

const M = build();
const MM = M.design.mmPerUnit;
const r1 = (x) => Math.round(x * MM * 100) / 100;                 // mm, to 0.01
const P3 = (p) => p.map(r1);
const P2 = (p) => p.map(r1);
const asm = JSON.parse(readFileSync(new URL('./assembly.json', import.meta.url), 'utf8'));
const checks = runChecks(M);

// --- the two flat patterns, and the chain that folds them -------------------
const nets = {};
for (const [name, N] of Object.entries(M.nets)) {
  const chain = chainOf(N);
  const target = (id, q) => (id.startsWith('face') ? N.fold(+id.slice(4), q) : id === 'flap' ? foldFlap(N, q) : N.foldTab(N.tabs[+id.slice(3)], q));
  const err = chainCheck(N, chain, target);
  if (err > 1e-9) throw new Error(`${name}: folded chain misses the arm by ${err}`);
  nets[name] = {
    faces: N.faces.map((f) => f.poly.map(P2)), widths: N.faces.map((f) => r1(f.width)),
    flap: N.flap.map(P2), tabs: N.tabs.map((t) => ({ m: t.m, poly: t.poly.map(P2), cut: t.cut.map(P2) })),
    creases: N.creases.map((c) => ({ x: r1(c.x), from: r1(c.from), to: r1(c.to) })),
    X: N.X.map(r1), lamS: N.lamS.map(r1), lamE: N.lamE.map(r1),
    chain: chain.pieces.map((p) => ({ id: p.id, parent: p.parent, hinge: p.hinge.map(P2), axis: p.axis, angle: p.angle, poly: p.poly.map(P2) })),
    foldCheckMm: err * MM,
  };
}

// --- the three-piece arm: an ordinary pattern, cut square across twice ------------
const splitArm = M.arms[asm.split];
const splitNet = splitArm.type === 'R' ? M.nets.R : M.nets.L;
// where the cuts fall on the drawn pattern, measured up from its lowest corner
const cutHeights = asm.cuts.map((c) => r1(c - Math.min(...splitNet.lamS)));

// --- the joint rule: top mark Q_j of an arm lands on bottom mark P_j of the next --
const markOf = (N, j, top) => N.fold(Math.min(j, N.k - 1), [N.X[j], top ? N.lamE[j] : N.lamS[j]]);
let jointRule = 0;
for (let i = 0; i < 6; i++) for (let j = 0; j <= 3; j++) {
  const q = markOf(M.arms[i].net, j, true), p = markOf(M.arms[(i + 1) % 6].net, j, false);
  jointRule = Math.max(jointRule, len(sub(q, p)) * MM);
}
if (jointRule > 1e-9) throw new Error(`Q_j does not meet P_j: ${jointRule} mm`);

// --- every arm in place -------------------------------------------------------
const outsideJoint = new Set(asm.outsideJoints);
const pieces = piecesFor(M, asm.split, asm.cuts);
const pieceOf = new Map(pieces.map((p) => [p.id, p]));
const lastPieceOf = (armId) => pieces.filter((p) => p.arm.id === armId).at(-1);
const firstPieceOf = (armId) => pieces.find((p) => p.arm.id === armId && (p.sub ?? 0) === 0);
const arms = M.arms.map((a) => {
  const net = a.type === 'R' ? M.nets.R : M.nets.L;
  const ch = chainOf(net);
  const F = ch.rootFrame;                                    // ring A's arm of this type; carry it to this arm
  const g = TO_RING[a.ring], base = M.arms[a.i % 2 === 0 ? 0 : 1];
  // the rigid map taking ring A arm (0 or 1) to this arm: rotate by the 3-fold (i>>1 times) then the half-turn
  const R3 = ([x, y, z]) => [z, x, y];
  const turns = a.i >> 1;
  const carry = (p) => { let q = p; for (let k = 0; k < turns; k++) q = R3(q); return g(q); };
  const endKey = `${lastPieceOf(a.id).id}>${firstPieceOf(M.arms[a.next].id).id}`;
  // where marks P0..P3 / Q0..Q3 of its template end up on the folded arm
  const marks = { P: net.X.map((_, j) => P3(carry(markOf(net, j, false)))), Q: net.X.map((_, j) => P3(carry(markOf(net, j, true)))) };
  return {
    id: a.id, ring: a.ring, i: a.i, type: a.type, marks,
    verts: a.solid.verts.map(P3),
    tabs: a.tabs.map((t) => t.verts.map(P3)),
    tabsOutside: outsideJoint.has(endKey),
    // where face 1 of the flat pattern sits: origin and axes (the chain is run in that frame)
    frame: { O: P3(carry(F.O)), ex: carry(F.ex), ey: carry(F.ey), ez: carry(F.ez) },
    axis: carry(base.frame.t),
  };
});

// --- the assembly, step by step ----------------------------------------------
const steps = asm.steps.map((s) => {
  const p = pieceOf.get(s.piece);
  const part = p.parts[0];
  return { n: s.n, piece: s.piece, name: s.name, arm: s.arm, ring: s.ring, sub: s.sub,
           from: s.from === null ? null : r1(s.from), to: s.to === null ? null : r1(s.to),
           verts: part.verts.map(P3), path: s.path.map(P3), minGapMm: Number.isFinite(s.minGap) ? r1(s.minGap) : null, closest: s.closest,
           does: s.does, waits: s.waits };
});

// --- measurements a ruler can take --------------------------------------------
const ring = M.rings[0];
const elbow = ring.map((c, i) => { const a = sub(ring[(i + 5) % 6], c), b = sub(ring[(i + 1) % 6], c); return deg(Math.acos(dot(a, b) / (len(a) * len(b)))); });
const widest = (pts) => { let w = 0; for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) w = Math.max(w, len(sub(pts[i], pts[j]))); return w; };
const allVerts = M.arms.flatMap((a) => a.solid.verts);

const out = {
  mmPerUnit: MM, margin: r1(M.design.margin),
  rings: M.rings.map((r) => r.map(P3)),
  section: M.design.section.map(P2),
  elbowsDeg: elbow.slice(0, 2), edgeMm: r1(len(sub(ring[1], ring[0]))),
  modelAcrossMm: r1(widest(allVerts)),
  nets, arms, steps,
  split: { arm: asm.split, type: splitArm.type, cuts: asm.cuts.map(r1), cutHeights }, jointRuleMm: jointRule, outsideJoints: asm.outsideJoints,
  tabDepthMm: r1(M.design.tab.depth), tabInsetMm: r1(M.design.tab.inset), flapMm: r1(M.design.tab.flap),
  checks: JSON.parse(JSON.stringify(checks, (k, v) => (typeof v === 'number' ? +v.toPrecision(6) : v))),
};
mkdirSync(new URL('./page/', import.meta.url), { recursive: true });
writeFileSync(new URL('./page/model.json', import.meta.url), JSON.stringify(out));
console.log(`wrote page/model.json: ${arms.length} arms, ${steps.length} steps, model ${out.modelAcrossMm} mm across; folds check ${nets.R.foldCheckMm.toExponential(1)} / ${nets.L.foldCheckMm.toExponential(1)} mm`);

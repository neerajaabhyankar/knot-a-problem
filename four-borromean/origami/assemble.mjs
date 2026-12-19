// The build order, and proof that every move in it is clear.
//
//     node assemble.mjs          writes assembly.json
//
// No arm can be put into (or taken out of) the finished model along a straight
// line — measured, see ReadMe.md — because each arm is caged by the rings it
// weaves through and held at both ends by its own ring's mitres. So ONE arm,
// the very last, goes in as pieces cut square across: each piece is short
// enough to be lowered into place. Everything else goes in whole.
//
// The order is found backwards (plan.mjs): take the finished model apart, a
// piece at a time, each along a straight line that touches nothing; then
// reverse. Joints start out as tabs folded INSIDE the next arm, which only let
// go along that arm's axis; where that makes a piece impossible to move, the
// joint becomes one whose tabs fold over the OUTSIDE after both are in place.
import { writeFileSync } from 'node:fs';
import { build } from './model.mjs';
import { disassemble, partOf } from './plan.mjs';

/** Pieces: every arm whole, except arm `split`, cut square at axial positions `cuts`. */
export function piecesFor(M, split, cuts) {
  const A = M.arms, sec = M.design.section, pieces = [];
  for (const a of A) {
    if (a.id !== split) { pieces.push({ id: `a${a.id}`, name: `arm ${a.id}`, parts: [a.solid], tabs: a.tabs, arm: a }); continue; }
    const bounds = [null, ...cuts, null];
    // cut square across; the pieces are joined by paper patches over the seams once both are in
    for (let k = 0; k + 1 < bounds.length; k++)
      pieces.push({ id: `a${a.id}.${k}`, name: `arm ${a.id} piece ${k + 1}`, parts: [partOf(a, sec, bounds[k], bounds[k + 1])],
                    tabs: k === bounds.length - 2 ? a.tabs : [], arm: a, sub: k, nsub: bounds.length - 1, from: bounds[k], to: bounds[k + 1] });
  }
  const first = (arm) => pieces.find((p) => p.arm.id === arm.id && (p.sub ?? 0) === 0);
  const last = (arm) => pieces.filter((p) => p.arm.id === arm.id).at(-1);
  for (const p of pieces) {
    const a = p.arm;
    p.prev = (p.sub ?? 0) > 0 ? pieces.find((q) => q.arm.id === a.id && q.sub === p.sub - 1).id : last(A[a.prev]).id;
    p.next = p.sub !== undefined && p.sub < p.nsub - 1 ? pieces.find((q) => q.arm.id === a.id && q.sub === p.sub + 1).id : first(A[a.next]).id;
  }
  return pieces;
}

export function planFor(M, split, cuts, { dirs = 300, comfort = 0, ringsLast = [], log = () => {} } = {}) {
  const late = new Set(ringsLast);
  const pieces = piecesFor(M, split, cuts);
  const byId = new Map(pieces.map((p) => [p.id, p]));
  const outside = new Set();
  const key = (x, y) => `${x.id}>${y.id}`;
  // joints across a square cut are always made from outside: nothing can slide along there
  for (const p of pieces) if (p.sub !== undefined && p.sub < p.nsub - 1) outside.add(key(p, byId.get(p.next)));
  const joint = (x, y) => (outside.has(key(x, y)) ? 'outside' : 'inside');
  const flip = (x, y, v) => (v === 'outside' ? outside.add(key(x, y)) : outside.delete(key(x, y)));
  // Which piece to try first. Read backwards, this is the build order, and a
  // builder wants each ring to grow as ONE chain from its first piece (a piece
  // with no neighbour in place yet just floats: rings never touch each other),
  // and wants as few rings on the go at once as possible. So: never take a piece
  // out of the middle of a ring's chain; keep taking apart a ring once it has
  // been opened; open a new ring only when nothing else can move.
  const order = (cands, present) => {
    const ringCount = new Map();
    for (const id of present) { const r = byId.get(id).arm.ring; ringCount.set(r, (ringCount.get(r) ?? 0) + 1); }
    const total = new Map(); for (const p of pieces) total.set(p.arm.ring, (total.get(p.arm.ring) ?? 0) + 1);
    const score = (P) => {
      const intact = ringCount.get(P.arm.ring) === total.get(P.arm.ring);
      const end = intact || !present.has(P.prev) || !present.has(P.next);
      return (late.has(P.arm.ring) ? 0 : 1000) + (end ? 0 : 100) + (intact ? 10 : 0) + ringCount.get(P.arm.ring) * 0.1;
    };
    return cands.sort((x, y) => score(x) - score(y));
  };
  const res = disassemble(pieces, { joint, flip, slideDir: (x, y) => y.arm.frame.t, D: M.design.tab.depth + M.design.tab.slack,
                                    dirs, comfort, order, log });
  return { ...res, pieces, outside: [...outside], split, cuts };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const M = build();
  const { split, cuts } = M.design.assembly;
  const t0 = Date.now();
  const r = planFor(M, split, cuts, { comfort: M.design.assembly.comfortMm / M.design.mmPerUnit, ringsLast: M.design.assembly.ringsLast ?? [], dirs: 400, log: (s) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(4) + 's  ' + s) });
  if (!r.ok) { console.log('STUCK:', r.stuck.join(', ')); process.exit(1); }
  const order = [...r.steps].reverse();
  const byId = new Map(r.pieces.map((p) => [p.id, p]));
  // What each step does, read off the joints and what is already in place.
  const outside = new Set(r.outside);
  const kind = (a, b) => (outside.has(`${a.id}>${b.id}`) ? 'outside' : 'inside');
  const placed = new Set();
  const steps = order.map((s, n) => {
    const p = byId.get(s.id), prev = byId.get(p.prev), next = byId.get(p.next);
    const square = (a, b) => a.arm.id === b.arm.id;          // a square cut inside the split arm
    const does = [];
    if (placed.has(prev.id)) does.push({ with: prev.id, joint: square(prev, p) ? 'patch' : kind(prev, p), role: 'receives' });
    if (placed.has(next.id)) does.push({ with: next.id, joint: square(p, next) ? 'patch' : kind(p, next), role: 'gives' });
    const waits = [];
    if (!placed.has(next.id) && !square(p, next)) waits.push({ with: next.id, joint: kind(p, next) });
    placed.add(p.id);
    // reversed: the piece comes IN along the path it went out on
    return { n: n + 1, piece: s.id, name: p.name, arm: p.arm.id, ring: p.arm.ring, sub: p.sub ?? null, nsub: p.nsub ?? null,
             from: p.from ?? null, to: p.to ?? null, path: [...s.path].reverse(), minGap: s.gap, closest: s.who, does, waits };
  });
  const out = { split, cuts, outsideJoints: r.outside, steps };
  writeFileSync(new URL('./assembly.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
  console.log(`${order.length} steps, ${r.outside.length} joints made from outside; smallest gap on any move ${Math.min(...order.map((s) => s.gap)).toFixed(4)}`);
}

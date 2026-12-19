// Assembly order, found backwards: take the finished model apart one piece at a
// time, each piece leaving along a straight line that touches nothing, and
// read the list in reverse.
//
// Every move is checked exactly. A convex piece translated along a segment
// sweeps a convex volume (the piece plus the segment), so "does this move hit
// anything" is a separating-axis test per pair — nothing is sampled.
//
// Joints. A tab folded INSIDE the next arm only lets go along that arm's own
// axis, so a piece held by such a joint must leave that way first. A joint made
// from OUTSIDE (tabs folded over the neighbour after it is in place) holds
// nothing during assembly. `joint(prev, next)` says which each joint is.
import { sat, cross, len, unit, mul, add, sub, dot, armSolid } from './geometry.mjs';
import { flatPiece } from './model.mjs';

const shift = (P, d) => ({ ...P, verts: P.verts.map((p) => add(p, d)) });
export function swept(P, from, to) {
  const d = sub(to, from), L = len(d);
  const A = shift(P, from);
  if (L < 1e-12) return A;
  const w = mul(d, 1 / L);
  const extra = P.dirs.map((e) => cross(e, w)).filter((c) => len(c) > 1e-9).map(unit);
  return { verts: [...A.verts, ...A.verts.map((p) => add(p, d))], normals: [...P.normals, ...extra], dirs: [...P.dirs, w] };
}
export function fibonacci(n) {
  const out = [], g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y); out.push([r * Math.cos(g * i), y, r * Math.sin(g * i)]); }
  return out;
}

/** A straight piece of an arm between axial positions s0 and s1; an end given as null keeps the mitre cut. */
export function partOf(arm, sec, s0, s1) {
  const f = arm.frame, k = sec.length;
  const off = sec.map(([a, b]) => add(mul(f.u, a), mul(f.v, b)));
  const at = (o, s, which) => {
    if (s !== null) return add(add(f.a, o), mul(f.t, s));
    const m = which === 'start' ? f.mStart : f.mEnd, c = which === 'start' ? f.a : f.b;
    const lam = -dot(sub(add(f.a, o), c), m) / dot(f.t, m);
    return add(add(f.a, o), mul(f.t, lam));
  };
  const S = off.map((o) => at(o, s0, 'start')), E = off.map((o) => at(o, s1, 'end'));
  const nStart = s0 === null ? f.mStart : f.t, nEnd = s1 === null ? f.mEnd : f.t;
  const normals = off.map((o, j) => unit(cross(sub(off[(j + 1) % k], o), f.t)));
  normals.push(nStart, nEnd);
  const dirs = [f.t, ...normals.slice(0, k).map((n) => unit(cross(n, nStart))), ...normals.slice(0, k).map((n) => unit(cross(n, nEnd)))];
  const faces = []; for (let j = 0; j < k; j++) faces.push([S[j], S[(j + 1) % k], E[(j + 1) % k], E[j]]);
  faces.push([...S].reverse(), [...E]);
  const edges = []; for (let j = 0; j < k; j++) edges.push([S[j], E[j]], [S[j], S[(j + 1) % k]], [E[j], E[(j + 1) % k]]);
  return { verts: [...S, ...E], start: S, end: E, normals, dirs, faces, edges };
}

/**
 * pieces: [{ id, name, parts: [convex...], tabs: [flat...], arm, prev, next }]  (prev/next: piece ids it is joined to)
 * joint(a, b): 'inside' | 'outside' for the joint where piece a hands over to piece b
 * slideDir(a, b): the axis along which the 'inside' joint a->b lets go (unit vector, b's axis)
 */
export function disassemble(pieces, { joint, slideDir, D, dirs = 400, far = 3, order = null, flip = null, comfort = 0, flipFirst = false, log = () => {} }) {
  const DIRS = fibonacci(dirs);
  const present = new Set(pieces.map((p) => p.id));
  const byId = new Map(pieces.map((p) => [p.id, p]));
  const steps = [];
  const touching = (P, Q) => P.next === Q.id || P.prev === Q.id;
  // a piece's end tabs are part of it only while they are folded INTO the next piece
  const partsOf = (P) => (P.tabs && P.next !== null && joint(P, byId.get(P.next)) === 'inside' ? [...P.parts, ...P.tabs] : P.parts);

  function exit(P) {
    // the first move is forced by any inside joint to a neighbour still present
    const forced = [];
    const prev = P.prev !== null && present.has(P.prev) ? byId.get(P.prev) : null;
    const next = P.next !== null && present.has(P.next) ? byId.get(P.next) : null;
    if (prev && joint(prev, P) === 'inside') forced.push(mul(slideDir(prev, P), D));      // slide off prev's tabs
    if (next && joint(P, next) === 'inside') forced.push(mul(slideDir(P, next), -D));     // pull tabs out of next
    if (forced.length > 1) return null;
    const first = forced[0] ?? [0, 0, 0];
    const others = [...present].filter((id) => id !== P.id).map((id) => byId.get(id));
    const statics = [];
    for (const Q of others) for (const q of partsOf(Q)) statics.push({ q, Q });
    const allowed = (pp, Q) => touching(P, Q);   // a piece may touch its neighbour, but not cut into it
    const gapOf = (path) => {
      let g = Infinity, who = null;
      for (let k = 0; k + 1 < path.length; k++) for (const pp of partsOf(P)) {
        const S = swept(pp, path[k], path[k + 1]);
        for (const { q, Q } of statics) {
          let v = sat(S, q);
          if (allowed(pp, Q)) { if (v > -1e-9) continue; }
          if (v < g) { g = v; who = Q.name; }
        }
      }
      return { g, who };
    };
    let best = null;
    for (const w of DIRS) {
      const path = [[0, 0, 0], first, add(first, mul(w, far))];
      const r = gapOf(path);
      if (!best || r.g > best.g) best = { ...r, w, path };
      if (best.g > Math.max(0.02, comfort)) break;   // good enough: take it
    }
    return best;
  }

  const flipped = [];
  // Prefer moves with room to spare: first look for a piece that leaves with at
  // least `comfort` of clearance all the way; only if none does, take the best
  // tight one (and only then consider turning joints into outside joints).
  while (present.size) {
    let done = false;
    const candidates = order ? order([...present].map((id) => byId.get(id)), present) : [...present].map((id) => byId.get(id));
    let tight = null;
    for (const P of candidates) {
      const r = exit(P);
      if (r && r.g >= comfort) { steps.push({ id: P.id, name: P.name, gap: r.g, path: r.path, who: r.who }); present.delete(P.id); log(`out: ${P.name} (gap ${r.g.toFixed(4)})`); done = true; break; }
      if (r && r.g > 0 && (!tight || r.g > tight.r.g)) tight = { P, r };
    }
    if (done) continue;
    if (tight && !(flip && flipFirst)) { const { P, r } = tight; steps.push({ id: P.id, name: P.name, gap: r.g, path: r.path, who: r.who }); present.delete(P.id); log(`out (tight): ${P.name} (gap ${r.g.toFixed(4)})`); continue; }
    // Stuck. If allowed, make one more joint an OUTSIDE joint — the first one that frees a piece.
    if (!flip) return { ok: false, steps, flipped, stuck: [...present].map((id) => byId.get(id).name) };
    for (const P of candidates) {
      for (const Q of [P.prev, P.next].filter((id) => id !== null && present.has(id)).map((id) => byId.get(id))) {
        const [a, b] = P.next === Q.id ? [P, Q] : [Q, P];
        if (joint(a, b) !== 'inside') continue;
        flip(a, b, 'outside');
        const r = exit(P);
        if (r && r.g > 0) { flipped.push(`${a.name} -> ${b.name}`); log(`made ${a.name} -> ${b.name} an outside joint`); done = true; break; }
        flip(a, b, 'inside');
      }
      if (done) break;
    }
    // no single joint does it: try making BOTH of a piece's joints outside joints
    if (!done) for (const P of candidates) {
      const pairs = [P.prev, P.next].filter((id) => id !== null && present.has(id)).map((id) => byId.get(id))
        .map((Q) => (P.next === Q.id ? [P, Q] : [Q, P])).filter(([a, b]) => joint(a, b) === 'inside');
      if (pairs.length < 2) continue;
      pairs.forEach(([a, b]) => flip(a, b, 'outside'));
      const r = exit(P);
      if (r && r.g > 0) { pairs.forEach(([a, b]) => { flipped.push(`${a.name} -> ${b.name}`); log(`made ${a.name} -> ${b.name} an outside joint`); }); done = true; break; }
      pairs.forEach(([a, b]) => flip(a, b, 'inside'));
    }
    if (!done) return { ok: false, steps, flipped, stuck: [...present].map((id) => byId.get(id).name) };
  }
  return { ok: true, steps, flipped };
}

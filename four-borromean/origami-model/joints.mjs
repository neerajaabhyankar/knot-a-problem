// Which point meets which, at every joint.
//
// The two cut ends at a corner have the same outline, so each corner of one
// end sits exactly on a corner of the other. This works out which, and says it
// in the labels printed on the blanks: P0..P3 along the end without the
// tongue, Q0..Q3 along the end with it, numbered from the left edge of the
// strip (P3/Q3 are the same points as P0/Q0, since the strip wraps).
import { design } from './design.mjs';
import { unitFor, tongueFor } from './units.mjs';
import { patternFor } from './pattern.mjs';
import { edgesOf, frameOf, add, sub, mul, dot, cross, len, unit } from './skeleton.mjs';

const D = design(Number(process.env.KGON) || 3);
const { rings, sections } = D;
const R = rings[0], n = R.length;
const es = edgesOf(R);
const m = sections[0].length;

/** The outline of one mitred end, corner by corner, in the shared plane. */
function outline(i, which) {
  const j = (i + 1) % n, prev = (i - 1 + n) % n;
  const F = frameOf(es[i]);
  // The plane this end is cut on, and a pair of axes in it.
  const other = which === 'out' ? frameOf(es[j]).t : frameOf(es[prev]).t;
  const nrm = which === 'out' ? unit(sub(F.t, other)) : unit(sub(other, F.t));
  const through = which === 'out' ? es[i].b : es[i].a;
  const b1 = unit(sub(F.t, mul(nrm, dot(F.t, nrm)))), b2 = cross(nrm, b1);
  return sections[i].map(([a, b]) => {
    const base = add(add(es[i].a, mul(F.u, a)), mul(F.v, b));
    const t = dot(sub(through, base), nrm) / dot(F.t, nrm);
    const p = add(base, mul(F.t, t));
    return [dot(sub(p, through), b1), dot(sub(p, through), b2)];
  });
}

/** Which corner of the arriving end lands on which corner of the receiving one. */
function pairing(i) {
  const A = outline(i, 'out'), B = outline((i + 1) % n, 'in');
  return A.map((p, j) => {
    let best = { k: -1, d: Infinity };
    B.forEach((q, k) => {
      const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d < best.d) best = { k, d };
    });
    return { from: j, to: best.k, off: best.d };
  });
}

/**
 * The blanks are printed twice: three long and three short. Arm 2 is arm 0
 * turned by the symmetry, so it is the same piece of paper — but the code
 * labels its cross-section corners in the order the transport produces them,
 * which can be rolled round by a face. This finds that roll, so the answer can
 * be given in the labels actually printed on the blank.
 */
function rollOf(i) {
  const ref = patternFor(rings, i % 2, sections);
  const here = patternFor(rings, i, sections);
  const key = (p, s) => {
    const y0 = p.start[s % m][1];
    return Array.from({ length: m }, (_, j) => {
      const q = (j + s) % m;
      return `${(p.start[q][1] - y0).toFixed(9)},${(p.end[q][1] - y0).toFixed(9)}`;
    }).join('|');
  };
  const want = key(ref, 0);
  for (let r = 0; r < m; r++) if (key(here, 0) === key(ref, r)) return r;
  return null;
}

const label = (i) => (i % 2 === 0 ? 'long' : 'short');
const rolls = Array.from({ length: n }, (_, i) => rollOf(i));
console.log(`cross-section corners per arm: ${m}; blank labels roll by ${rolls.join(', ')} on arms 0..${n - 1}`);
if (rolls.some((r) => r === null)) console.log('WARNING: an arm is not the same blank as its partner');

console.log('\nWHICH POINT MEETS WHICH');
// Only two joints are distinct; the other four repeat them, since each ring
// has three-fold symmetry and every long arm is the same piece of paper.
for (const i of [0, 1]) {
  const j = (i + 1) % n;
  const u = unitFor(rings, 0, i, sections);
  const t = tongueFor(rings, u, sections);
  console.log(`\n  ${label(i)} arm's tongue end into the ${label(j)} arm's plain end ` +
              `(the ${(180 - (() => { const a = sub(es[i].b, es[i].a), b = sub(es[j].b, es[j].a);
                 return Math.acos(dot(a, b) / (len(a) * len(b))) * 180 / Math.PI; })()).toFixed(1)}-degree joint)`);
  for (const p of pairing(i)) {
    const fromLabel = (p.from + rolls[i]) % m;
    const toLabel = (p.to + rolls[j]) % m;
    console.log(`    ${label(i)} Q${fromLabel}  meets  ${label(j)} P${toLabel}` +
                `   (apart by ${(p.off * 1000).toExponential(1)} thousandths of a model unit)`);
  }
  const face = (t.face + rolls[i]) % m;
  const map = {};
  for (const q of pairing(i)) map[(q.from + rolls[i]) % m] = (q.to + rolls[j]) % m;
  console.log(`    tongue is on the face between Q${face} and Q${(face + 1) % m}; folded in, it lies ` +
              `flat against the inside of the ${label(j)} arm's face between P${map[face]} and P${map[(face + 1) % m]}`);
}

import { writeFileSync } from 'node:fs';
const out = [0, 1].map((i) => {
  const j = (i + 1) % n;
  const u = unitFor(rings, 0, i, sections);
  const t = tongueFor(rings, u, sections);
  const map = {};
  for (const q of pairing(i)) map[(q.from + rolls[i]) % m] = (q.to + rolls[j]) % m;
  const a = sub(es[i].b, es[i].a), b = sub(es[j].b, es[j].a);
  return {
    into: label(i) + ' into ' + label(j),
    from: label(i), to: label(j),
    angle: +(180 - Math.acos(dot(a, b) / (len(a) * len(b))) * 180 / Math.PI).toFixed(1),
    pairs: Object.entries(map).map(([q, p]) => ({ q: +q, p: +p })),
    tongueFace: [(t.face + rolls[i]) % m, (t.face + 1 + rolls[i]) % m],
    against: [map[(t.face + rolls[i]) % m], map[(t.face + 1 + rolls[i]) % m]],
  };
});
writeFileSync(new URL('./joints.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log('\nwrote joints.json');

// How the design was found. Reruns the whole search and writes design.json
// (ring + cross-section) and search.json (what the page quotes about it).
//
//     node search.mjs          about an hour
//
// 0. Start from the roomiest 6-corner ring known (link-export, max_clearance).
//    Its mitre twist is -18.5 deg per two corners, so no tube closes on it.
//    Walk it to twist 0, keeping the strands as far apart as possible. Where
//    that walk lands is a mirror-symmetric ring (measured, not imposed).
// 1. On that ring, compare cross-section shapes by the largest that fits.
// 2. Ring (mirror-symmetric family, 5 numbers) and triangle (5 numbers)
//    together, basin-hopping Nelder-Mead.
// 3. Polish with the objective that matters for paper: smallest face per size
//    of the finished model, keeping a gap of 1.25% of that size between rings.
//
// LINK GUARD. Every ring tried stays within 0.45 x the strand gap of the stage's
// starting ring, corner by corner. All points of the link move by at most that
// along the straight path between them, so two strands can close by at most
// 0.9 x the gap: nothing passes through anything, and the link cannot change.
// It is re-identified with knotlib after every stage anyway.
import { readFileSync, writeFileSync } from 'node:fs';
import { arcOf, ringsOf, framesOf, armSolid, sat, twist, mitres, sub, add, mul, dot, len, unit, cross, reflect } from './geometry.mjs';
import { segDist, fromArc } from '../lib/polygon.mjs';
import { checkSymmetry } from '../lib/tetra.mjs';
import { allLinking } from '../lib/linking.mjs';
import { idOf, REFERENCE, sublinks } from '../lib/identify.mjs';

const LINK = JSON.parse(readFileSync(new URL('../link-export/four-borromean-link.json', import.meta.url), 'utf8'));
const log = (...a) => console.log(...a);

// --- small tools ---------------------------------------------------------------
function nelderMead(f, x0, step, { iters = 400, tol = 1e-7 } = {}) {
  const n = x0.length;
  let S = [x0.slice()];
  for (let i = 0; i < n; i++) { const x = x0.slice(); x[i] += step[i] ?? step; S.push(x); }
  let F = S.map(f);
  for (let k = 0; k < iters; k++) {
    const idx = F.map((v, i) => i).sort((a, b) => F[a] - F[b]);
    S = idx.map((i) => S[i]); F = idx.map((i) => F[i]);
    if (Math.abs(F[n] - F[0]) < tol) break;
    const c = Array(n).fill(0); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += S[i][j] / n;
    const at = (t) => c.map((v, j) => v + t * (S[n][j] - v));
    const xr = at(-1), fr = f(xr);
    if (fr < F[0]) { const xe = at(-2), fe = f(xe); if (fe < fr) { S[n] = xe; F[n] = fe; } else { S[n] = xr; F[n] = fr; } }
    else if (fr < F[n - 1]) { S[n] = xr; F[n] = fr; }
    else { const xc = at(fr < F[n] ? -0.5 : 0.5), fc = f(xc);
      if (fc < Math.min(fr, F[n])) { S[n] = xc; F[n] = fc; }
      else { for (let i = 1; i <= n; i++) { S[i] = S[i].map((v, j) => S[0][j] + 0.5 * (v - S[0][j])); F[i] = f(S[i]); } } }
  }
  const b = F.indexOf(Math.min(...F));
  return { x: S[b], f: F[b] };
}
const lcg = (seed) => { let r = (seed * 2654435761) % 4294967296 || 1; return () => (r = (1664525 * r + 1013904223) % 4294967296) / 4294967296; };
const radius = (arc) => Math.max(...arc.map(len));
const norm = (arc) => { const r = radius(arc); return arc.map((p) => p.map((v) => v / r)); };
const R3 = ([x, y, z]) => [z, x, y];
const ringA = (arc) => { const b = arc.map(R3); return [...arc, ...b, ...b.map(R3)]; };
function strandDists(arc) {        // ring A against ring B (all ring pairs alike under T), and ring A against itself
  const R = ringsOf(arc), A = R[0], B = R[1], n = 6, out = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) out.push(segDist(A[i], A[(i + 1) % n], B[j], B[(j + 1) % n]));
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; out.push(segDist(A[i], A[(i + 1) % n], A[j], A[(j + 1) % n])); }
  return out;
}
const gap = (arc) => Math.min(...strandDists(arc));
function verifyLink(arc) {
  const c = fromArc(arc); checkSymmetry(c);
  const lk = allLinking(c).lk.every((x) => x.value === 0);
  const subs = sublinks(c).map((s) => { const a = idOf(s.curves, 192); return a.ok ? a : idOf(s.curves, 768); });
  const ok = lk && subs.every((s) => s.ok && s.print === REFERENCE.borromean);
  if (!ok) throw new Error('link changed — this should be impossible under the guard');
  return subs.map((s) => s.n).join('/');
}
const mirrorError = (ring) => { const { M } = mitres(ring);
  return Math.max(...ring.map((c, i) => Math.max(...ring.map((p) => Math.min(...ring.map((q) => len(sub(add(c, reflect(sub(p, c), M[i])), q)))))))); };

// --- stage 0: walk to zero twist --------------------------------------------------
function zeroTwist() {
  const unflat = (x) => [x.slice(0, 3), x.slice(3, 6)];
  const tw = (x) => twist(ringA(unflat(x)));
  const wrap = (d) => ((d + 540) % 360) - 180;
  const gapOf = (x) => Math.min(...strandDists(unflat(x))) / radius(unflat(x));
  const soft = (x, beta) => { const d = strandDists(unflat(x)), r = radius(unflat(x)), m = Math.min(...d); return (m - Math.log(d.reduce((s, v) => s + Math.exp(-beta * (v - m)), 0)) / beta) / r; };
  const grad = (fn, x, h = 1e-6) => x.map((_, i) => { const a = x.slice(), b = x.slice(); a[i] += h; b[i] -= h; return (fn(a) - fn(b)) / (2 * h); });
  const project = (x, target) => { for (let k = 0; k < 40; k++) { const r = wrap(tw(x) - target); if (Math.abs(r) < 1e-11) return x; const g = grad(tw, x); const gg = g.reduce((s, v) => s + v * v, 0); x = x.map((v, i) => v - r * g[i] / gg); } return x; };
  const moved = (a, b) => Math.max(len(sub(a.slice(0, 3), b.slice(0, 3))), len(sub(a.slice(3), b.slice(3))));
  const normx = (x) => { const r = radius(unflat(x)); return x.map((v) => v / r); };
  let x = normx(LINK.shapes.max_clearance.generator.flat());
  const rand = lcg(7);
  for (let k = 0; k < 20; k++) { const d = x.map(() => rand() - 0.5); const dn = Math.hypot(...d); x = normx(x.map((v, i) => v + d[i] / dn * 0.4 * Math.min(...strandDists(unflat(x))))); }
  const t0 = tw(x), nT = Math.max(1, Math.ceil(Math.abs(wrap(-t0)) / 0.25));
  log(`stage 0: max_clearance ring has twist ${twist(ringA(norm(LINK.shapes.max_clearance.generator))).toFixed(3)} deg; walking to 0`);
  let beta = 200;
  for (let s = 1; s <= nT + 600; s++) {
    const target = s <= nT ? t0 + wrap(-t0) * s / nT : 0;
    const y = normx(project(x, target));
    if (moved(y, x) > 0.45 * Math.min(...strandDists(unflat(x)))) throw new Error('constraint step too large');
    x = y;
    for (let it = 0; it < 6; it++) {
      const gs = grad((z) => soft(z, beta), x), gt = grad(tw, x), tt = gt.reduce((a, v) => a + v * v, 0), st = gs.reduce((a, v, i) => a + v * gt[i], 0);
      const d = gs.map((v, i) => v - st / tt * gt[i]); const dn = Math.hypot(...d); if (dn < 1e-12) break;
      let step = Math.min(0.4 * Math.min(...strandDists(unflat(x))), 0.02), ok = false; const f0 = soft(x, beta);
      while (step > 1e-7) { const z = normx(project(x.map((v, i) => v + d[i] / dn * step), target)); if (moved(z, x) < 0.45 * Math.min(...strandDists(unflat(x))) && soft(z, beta) > f0) { x = z; ok = true; break; } step /= 2; }
      if (!ok) break;
    }
    if (s > nT && s % 100 === 0) beta = Math.min(beta * 1.6, 20000);
  }
  const arc = unflat(x);
  return { arc, gap: gapOf(x), twist: tw(x), mirrorError: mirrorError(ringA(arc)), link: verifyLink(arc) };
}

// --- cross-sections ---------------------------------------------------------------
const U2 = ([x, y, z]) => [x, -y, -z];
function context(arc) { const ring = ringsOf(arc)[0]; return { arc, F: framesOf(ring).F }; }
function worst(ctx, sec) {
  const A = ctx.F.map((f) => armSolid(f, sec)), B = A.map((S) => ({ verts: S.verts.map(U2), normals: S.normals.map(U2), dirs: S.dirs.map(U2) }));
  let w = Infinity; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) w = Math.min(w, sat(A[i], B[j]));
  for (let i = 0; i < 6; i++) for (let j = i + 2; j < 6; j++) { if (i === 0 && j === 5) continue; w = Math.min(w, sat(A[i], A[j])); }
  return { w, minLen: Math.min(...A.map((S) => S.minLength)), A };
}
const sides = (t) => t.map((p, j) => Math.hypot(t[(j + 1) % t.length][0] - p[0], t[(j + 1) % t.length][1] - p[1]));
const triOf = ([a0, a1, a2, q1, q2]) => { const ang = [a0, a0 + Math.abs(a1), a0 + Math.abs(a1) + Math.abs(a2)], rad = [1, Math.exp(q1), Math.exp(q2)]; return ang.map((a, j) => [rad[j] * Math.cos(a), rad[j] * Math.sin(a)]); };
const validTri = (p) => { const a1 = Math.abs(p[1]), a2 = Math.abs(p[2]), a3 = 2 * Math.PI - a1 - a2; return a1 > 0.2 && a2 > 0.2 && a3 > 0.2 && a1 < Math.PI && a2 < Math.PI && a3 < Math.PI; };
// largest scale (about the centre line) at which the shape fits; `need(sec)` is the gap it must keep
function maxScale(ctx, shape, need) {
  let lo = 0, hi = 0.3;
  for (let k = 0; k < 30; k++) { const s = (lo + hi) / 2, sec = shape.map(([a, b]) => [a * s, b * s]); const r = worst(ctx, sec); if (r.w >= need(sec) && r.minLen > 0.3) lo = s; else hi = s; }
  return lo;
}
const physR = (ctx, sec) => Math.max(...ctx.F.flatMap((f) => armSolid(f, sec).verts).map(len));

function compareSections(arc) {
  const ctx = context(arc), out = [];
  const ngon = (k, th) => Array.from({ length: k }, (_, j) => [Math.cos(th + j * 2 * Math.PI / k), Math.sin(th + j * 2 * Math.PI / k)]);
  const rect = (a, th) => [[1, a], [-1, a], [-1, -a], [1, -a]].map(([x, y]) => [x * Math.cos(th) - y * Math.sin(th), x * Math.sin(th) + y * Math.cos(th)]);
  for (const [name, make, period] of [['equilateral triangle', (t) => ngon(3, t), 120], ['square', (t) => ngon(4, t), 90], ['rectangle 2:1', (t) => rect(0.5, t), 180], ['rectangle 3:1', (t) => rect(1 / 3, t), 180]]) {
    let best = { s: 0 };
    for (let d = 0; d < period; d += 3) { const sh = make(d * Math.PI / 180), s = maxScale(ctx, sh, () => 0); if (s > best.s) best = { s, d, sh }; }
    for (let d = best.d - 3; d <= best.d + 3; d += 0.25) { const sh = make(d * Math.PI / 180), s = maxScale(ctx, sh, () => 0); if (s > best.s) best = { s, d, sh }; }
    out.push({ name, faces: sides(best.sh).map((x) => x * best.s) });
    log(`  ${name}: faces ${out.at(-1).faces.map((x) => x.toFixed(4)).join(', ')}`);
  }
  return out;
}

// --- ring + triangle -----------------------------------------------------------------
const AXIS = unit([1, 1, 1]), E1 = unit([1, -1, 0]), E2 = cross(AXIS, E1);
function paramsOf([p, q]) {
  const r3q = R3(q), pp = sub(p, mul(AXIS, dot(p, AXIS)));
  const beta = Math.atan2(dot(pp, E2), dot(pp, E1)), w = add(mul(E1, Math.cos(beta)), mul(E2, Math.sin(beta)));
  return [beta, dot(p, w), dot(p, AXIS), dot(r3q, w), dot(r3q, AXIS)];
}
function bestTriangle(ctx, need, starts) {
  let best = null;
  for (const p0 of starts) {
    const res = nelderMead((p) => { if (!validTri(p)) return 1; const t = triOf(p); return -maxScale(ctx, t, need) * Math.min(...sides(t)); }, p0, [0.3, 0.3, 0.3, 0.2, 0.2], { iters: 300 });
    if (!best || res.f < best.f) best = res;
  }
  return best.x;
}
/** Basin hopping over ring + triangle. `score(ctx, t)` gives the objective and the section it was measured at. */
function hop(start, triParams, { score, hops, seed }) {
  const arc0 = norm(start), g0 = gap(arc0), rand = lcg(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
  let best = { f: 0 };
  const f = (z) => {
    const tp = z.slice(5); if (!validTri(tp)) return 1;
    const arc = norm(arcOf(z.slice(0, 5)));
    if (Math.max(len(sub(arc[0], arc0[0])), len(sub(arc[1], arc0[1]))) > 0.45 * g0) return 1;
    const { v, sec } = score(context(arc), triOf(tp));
    if (v > best.f) best = { f: v, z: z.slice(), arc, sec };
    return -v;
  };
  f([...paramsOf(arc0), ...triParams]);
  for (let h = 0; h < hops; h++) {
    const from = h === 0 ? best.z : best.z.map((v, i) => v + gauss() * (i < 5 ? 0.006 : 0.05));
    nelderMead(f, from, [0.01, 0.008, 0.008, 0.008, 0.008, 0.08, 0.08, 0.08, 0.06, 0.06], { iters: 500, tol: 1e-10 });
    log(`  hop ${h}: ${best.f.toFixed(5)}`);
  }
  return best;
}

// --- run -------------------------------------------------------------------------------
const z0 = zeroTwist();
log(`  zero-twist ring: twist ${z0.twist.toExponential(1)}, strand gap ${z0.gap.toFixed(4)} of the radius, mirror-symmetric to ${z0.mirrorError.toExponential(1)}, link ${z0.link}`);
log('stage 1: largest cross-section of each shape on it (arms just touching)');
const table = compareSections(norm(z0.arc));

log('stage 2: ring and triangle together, gap 0.015 of the centre-line radius');
const ctx0 = context(norm(z0.arc));
const starts = []; for (let a = 0; a < 6.28; a += 0.5) starts.push([a, 2.094, 2.094, 0, 0]);
const byCentre = (ctx, t) => { const s = maxScale(ctx, t, () => 0.015); return { v: s * Math.min(...sides(t)), sec: t.map(([a, b]) => [a * s, b * s]) }; };
const s2 = hop(z0.arc, bestTriangle(ctx0, () => 0.015, starts), { score: byCentre, hops: 40, seed: 2 });
log(`  link ${verifyLink(s2.arc)}`);

log('stage 3: polish for the paper — smallest face per model radius, gap 1.25% of that radius');
const byModel = (ctx, t) => { const s = maxScale(ctx, t, (sec) => 0.0125 * physR(ctx, sec)); const sec = t.map(([a, b]) => [a * s, b * s]); return { v: s * Math.min(...sides(t)) / physR(ctx, sec), sec }; };
const s3 = hop(s2.arc, s2.z.slice(5), { score: byModel, hops: 24, seed: 5 });
log(`  link ${verifyLink(s3.arc)}`);

// --- write -------------------------------------------------------------------------------
const design = JSON.parse(readFileSync(new URL('./design.json', import.meta.url), 'utf8'));
const ctx3 = context(s3.arc), R = physR(ctx3, s3.sec);
Object.assign(design, { arc: s3.arc, section: s3.sec, marginOfRadius: 0.0125, margin: 0.0125 * R, physicalRadius: R });
writeFileSync(new URL('./design.json', import.meta.url), JSON.stringify(design, null, 1) + '\n');
const angles = s3.sec.map((p, j) => { const a = sub([...s3.sec[(j + 2) % 3], 0], [...p, 0]), b = sub([...s3.sec[(j + 1) % 3], 0], [...p, 0]); return Math.acos(dot(a, b) / (len(a) * len(b))) * 180 / Math.PI; });
const near = Math.min(...s3.sec.map((p) => Math.hypot(p[0], p[1])));
writeFileSync(new URL('./search.json', import.meta.url), JSON.stringify({
  zeroTwist: { arc: z0.arc, gap: z0.gap, twist: z0.twist, mirrorError: z0.mirrorError, sublinks: z0.link },
  sectionTable: table,
  stage2: { arc: s2.arc, section: s2.sec, objective: s2.f },
  final: { arc: s3.arc, section: s3.sec, objective: s3.f, angles, centreLineToCorner: near, centreLineToCornerMm: near * design.mmPerUnit },
}, null, 1) + '\n');
log('wrote design.json and search.json');

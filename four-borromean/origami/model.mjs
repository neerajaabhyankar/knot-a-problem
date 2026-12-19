// Everything about the finished model, built from design.json: the four rings,
// all 24 arms as solids, the two flat patterns, and where every tab ends up.
//
// Arm i of a ring runs from corner i to corner i+1 and carries its tabs at its
// END, where they go into arm i+1. Ring A's arms are computed; rings B, C, D
// are the same solids carried by the half-turns, so nothing about them can
// differ from ring A except where it is.
import { readFileSync } from 'node:fs';
import { ringsOf, framesOf, armSolid, moved, TO_RING, sub, add, mul, dot, cross, len, unit } from './geometry.mjs';
import { netOf } from './net.mjs';

export const DESIGN = JSON.parse(readFileSync(new URL('./design.json', import.meta.url), 'utf8'));

/** A flat convex polygon in space, in the shape the separating-axis test wants. */
export function flatPiece(pts) {
  const n = unit(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
  const dirs = pts.map((p, i) => unit(sub(pts[(i + 1) % pts.length], p)));
  return { verts: pts, normals: [n], dirs: [...dirs, n], faces: [pts], edges: pts.map((p, i) => [p, pts[(i + 1) % pts.length]]) };
}

export function build(design = DESIGN) {
  const { arc, section, tab } = design;
  const rings = ringsOf(arc);
  const { F, closure } = framesOf(rings[0]);
  const n = F.length;
  const netsA = F.map((f) => netOf(f, section, { tabs: 'end', ...tab }));
  const solidsA = F.map((f) => armSolid(f, section));
  const arms = [];
  for (let r = 0; r < 4; r++) {
    const g = TO_RING[r];
    for (let i = 0; i < n; i++) {
      const net = netsA[i];
      const tabs3d = net.tabs.map((t) => t.poly.map((p) => g(net.foldTab(t, p))));
      arms.push({
        id: r * n + i, ring: r, i, type: i % 2 === 0 ? 'R' : 'L',
        frame: { a: g(F[i].a), b: g(F[i].b), t: g(F[i].t), u: g(F[i].u), v: g(F[i].v), mStart: g(F[i].mStart), mEnd: g(F[i].mEnd), L: F[i].L },
        solid: moved(solidsA[i], g),
        tabs: tabs3d.map(flatPiece),
        net, prev: r * n + (i + n - 1) % n, next: r * n + (i + 1) % n,
      });
    }
  }
  return { design, rings, arms, closure, nets: { R: netsA[0], L: netsA[1] } };
}

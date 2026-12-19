// The link itself, written out for anyone (or anything) else to work from.
//
//     node export.mjs
//
// Two shapes of the same link, each with its geometry, the checks that were
// run on it, and what is known to be wrong with it. Everything here is
// computed on this run; nothing is copied in by hand.
import { readFileSync, writeFileSync } from 'node:fs';
import { fromArc, edgeClearance, selfEdgeClearance } from '../lib/polygon.mjs';
import { checkSymmetry } from '../lib/tetra.mjs';
import { idOf, REFERENCE, sublinks } from '../lib/identify.mjs';
import { allLinking } from '../lib/linking.mjs';

const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const add = (a, b) => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
const mul = (a, s) => [a[0]*s, a[1]*s, a[2]*s];
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => mul(a, 1 / len(a));
const deg = (r) => r * 180 / Math.PI;
const r6 = (x) => +x.toFixed(6);

const PALETTE = ['#d2784b', '#78d24b', '#4bd2d2', '#d24bd2'];

function describe(arc) {
  const curves = fromArc(arc);
  const rings = curves.map((c) => c.points);
  const n = rings[0].length;

  let symmetry = 'exact, |T| = 12';
  try { checkSymmetry(curves); } catch (e) { symmetry = `FAILED: ${e.message}`; }

  const lk = allLinking(curves);
  const subs = sublinks(curves).map((s) => {
    const first = idOf(s.curves, 192);
    return first.ok ? first : idOf(s.curves, 768);
  });

  const clearance = Math.min(edgeClearance(curves), selfEdgeClearance(curves));
  const size = Math.max(...rings.flat().map(len));
  const edges = rings[0].map((p, i) => len(sub(rings[0][(i + 1) % n], p)));
  const turns = rings[0].map((p, i) => {
    const a = sub(p, rings[0][(i - 1 + n) % n]), b = sub(rings[0][(i + 1) % n], p);
    return deg(Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (len(a) * len(b))))));
  });
  const elbows = turns.map((t) => 180 - t);

  return {
    rings: rings.map((pts) => pts.map((p) => p.map(r6))),
    generator: arc.map((p) => p.map(r6)),
    corners_per_ring: n,
    circumradius: r6(size),
    centre_line_clearance: r6(clearance),
    clearance_over_circumradius: r6(clearance / size),
    edge_lengths: edges.map(r6),
    turn_at_each_corner_deg: turns.map((x) => +x.toFixed(4)),
    angle_between_arms_deg: elbows.map((x) => +x.toFixed(4)),
    checks: {
      tetrahedral_symmetry: symmetry,
      pairwise_linking_numbers: lk.lk.map((x) => x.value),
      pairwise_linking_slop: lk.slop,
      three_ring_sublinks: subs.map((x) => (x.ok ? x.n : null)),
      every_sublink_is_borromean: subs.every((x) => x.ok && x.print === REFERENCE.borromean),
    },
  };
}

const sceneFor = (shape, name, note) => ({
  format: 'knot-a-problem/scene',
  version: 1,
  saved: new Date().toISOString(),
  by: 'four-borromean/link-export/export.mjs',
  note,
  curves: shape.rings.map((points, i) => ({
    name: `${name} — ring ${'ABCD'[i]}`,
    color: PALETTE[i], radius: 0.06, closed: true, straight: true, points,
  })),
});

const crossings = JSON.parse(readFileSync(new URL('../tweak-knotlib/fewest-crossings.json', import.meta.url), 'utf8'));
const roomiest = JSON.parse(readFileSync(new URL('../tweak-knotlib/best-gap.json', import.meta.url), 'utf8'));
const matched = JSON.parse(readFileSync(new URL('../paper-model-matched-twist/matched.json', import.meta.url), 'utf8'));

const out = {
  what: 'A 4-component link with tetrahedral symmetry: no two rings are linked, and every three of them form the Borromean rings.',
  conventions: {
    coordinates: 'right-handed, arbitrary units; the tetrahedron the symmetry belongs to has vertices (1,1,1), (1,-1,-1), (-1,1,-1), (-1,-1,1)',
    rings: 'each ring is a closed polygon: listed corners joined in order, last back to first',
    symmetry: 'ring A is invariant under the 3-fold rotation (x,y,z) -> (z,x,y); rings B, C, D are its images under the three half-turns about the coordinate axes',
    generator: 'the two corners the whole link is built from; the other four of ring A are their images under the 3-fold rotation',
  },
  shapes: {},
};

// 1. The roomiest six-corner shape found by the searches.
const bySearch = crossings['6'].gap >= (roomiest['6'] ? roomiest['6'].gap : 0) ? crossings['6'] : roomiest['6'];
out.shapes.max_clearance = {
  title: 'widest gap between strands, six corners per ring',
  origin: 'hill-climbing searches in four-borromean/tweak-knotlib (fewest-crossings.mjs and best-gap.mjs), best shape found rather than a proven maximum',
  used_for: 'the diagrams and the editor scenes; it is the shape to use if you want the strands as far apart as possible',
  known_problems: 'none known',
  ...describe(bySearch.arc),
};

// 2. The shape the paper model was built on.
out.shapes.origami_matched = {
  title: 'six corners, shaped so that the cross-section comes back to itself after two corners',
  origin: 'four-borromean/paper-model-matched-twist/matched.mjs: the ring was moved until the cross-section, carried round the ring by reflections in the joint planes, returns to itself after two corners (a 120-degree turn, so an equilateral-triangle tube fits)',
  used_for: 'the paper model',
  known_problems: [
    'THE CLOSURE ARGUMENT THAT PICKED THIS SHAPE IS WRONG. It reflected in the plane whose normal is t_i - t_j (which maps one arm\'s direction of travel onto the next\'s). The plane a mitre joint actually lies on is the one bisecting the elbow between the two arm BODIES, normal t_i + t_j. With the plane used here, two arms that share a corner overlap by about 0.145 in these units (11.3 mm on a 181 mm model); with the correct plane they meet at 0.000.',
    'So this shape has no advantage over the other one until the search is redone on the correct plane. It is included only because the paper model as published was built on it.',
  ],
  ...describe(matched['3'].arc),
};

writeFileSync(new URL('./four-borromean-link.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
for (const [key, shape] of Object.entries(out.shapes)) {
  const name = key === 'max_clearance' ? 'four-borromean (widest gap)' : 'four-borromean (origami)';
  writeFileSync(new URL(`./${key.replace('_', '-')}.knot.json`, import.meta.url),
                JSON.stringify(sceneFor(shape, name, shape.title), null, 1) + '\n');
}

for (const [key, s] of Object.entries(out.shapes)) {
  console.log(`${key}: clearance ${s.centre_line_clearance} (${s.clearance_over_circumradius} of its size), ` +
              `edges ${s.edge_lengths.slice(0, 2).join(' / ')}, elbows ${s.angle_between_arms_deg.slice(0, 2).join(' / ')} deg`);
  console.log(`  symmetry ${s.checks.tetrahedral_symmetry}; linking ${s.checks.pairwise_linking_numbers.join(',')}; ` +
              `sublinks ${s.checks.three_ring_sublinks.join('/')} crossings; Borromean ${s.checks.every_sublink_is_borromean}`);
}
console.log('\nwrote four-borromean-link.json, max-clearance.knot.json, origami-matched.knot.json');

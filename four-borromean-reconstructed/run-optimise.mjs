import { thinArc, polygonConfig, edgeClearance, selfEdgeClearance, edgeStats } from './polygon.mjs';
import { config, checkSymmetry } from './geometry.mjs';
import { optimise } from './optimize.mjs';
import { idOf, REFERENCE, sublinks } from './lib.mjs';
import { allLinking } from './linking.mjs';
import { writeFileSync } from 'node:fs';

const check = (curves) => {
  checkSymmetry(curves);
  const got = sublinks(curves).map((s) => idOf(s.curves, 96));
  return {
    ns: got.map((x) => (x.ok ? x.n : '-')).join('/'),
    all: got.every((x) => x.ok && x.print === REFERENCE.borromean),
    lk: allLinking(curves).lk.every((x) => x.value === 0),
  };
};

const OUT = {};
for (const [m, offset] of [[3,1],[4,3],[5,0],[6,1],[8,0]]) {
  const start = thinArc(m, offset);
  const before = polygonConfig(m, offset);
  const b = { gap: Math.min(edgeClearance(before), selfEdgeClearance(before)) };
  const res = optimise(start, { steps: 6000 });
  const after = config(res.arc);
  const v = check(after);
  console.log(`${String(3*m).padStart(3)} corners/ring:  gap ${b.gap.toFixed(4)} -> ${res.gap.toFixed(4)}` +
    `  (x${(res.gap/b.gap).toFixed(1)})   accepted ${res.accepted}   sublinks ${v.ns}  ` +
    `${v.all && v.lk ? 'ALL FOUR BORROMEAN' : 'BROKEN'}   edges ${edgeStats(after).min.toFixed(3)}-${edgeStats(after).max.toFixed(3)}`);
  if (v.all && v.lk) OUT[3*m] = res.arc.map((p) => p.map((x) => Math.round(x*1e4)/1e4));
}
writeFileSync('polygons.json', JSON.stringify(OUT, null, 1));
console.log('\nwrote polygons.json with corner counts:', Object.keys(OUT).join(', '));

// How few corners can each ring have and still be the right link?
import { polygonConfig, edgeClearance, selfEdgeClearance, edgeStats } from './polygon.mjs';
import { checkSymmetry } from './geometry.mjs';
import { idOf, reduce, REFERENCE, sublinks } from './lib.mjs';

console.log('corners  offset  gap(ring-ring)  gap(self)  edge len min/max  sublinks        verdict');
for (let m = 2; m <= 16; m++) {
  for (let offset = 0; offset < Math.min(48/m, 6); offset++) {
    const curves = polygonConfig(m, offset);
    checkSymmetry(curves);
    const gap = edgeClearance(curves), self = selfEdgeClearance(curves);
    const es = edgeStats(curves);
    let verdict = '-', kinds = '';
    if (gap < 0.01 || self < 0.01) { verdict = 'rings touch'; }
    else {
      const got = sublinks(curves).map((s) => idOf(s.curves, 96));
      const ok = got.map((x) => x.ok && x.print === REFERENCE.borromean);
      kinds = got.map((x) => (x.ok ? x.n : '-')).join('/');
      verdict = ok.every(Boolean) ? 'ALL FOUR BORROMEAN' : ok.some(Boolean) ? 'partial (symmetry bug!)' : 'wrong link';
    }
    console.log(
      String(3*m).padStart(7) + String(offset).padStart(8) +
      gap.toFixed(4).padStart(16) + self.toFixed(4).padStart(11) +
      `   ${es.min.toFixed(3)}/${es.max.toFixed(3)}`.padEnd(18) +
      kinds.padEnd(16) + verdict);
  }
}

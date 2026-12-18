// Unit tests for reading U marks back across simplification. No browser needed.
//
// What is worth proving: the crossing you held U over really does end up in the
// dive, whatever rate the pen sampled at — and the dive does not spread so far
// that it swallows the next crossing along (strand-design.md, "Holding U").
//
// The regression this guards is subtle. Simplification keeps a subset of the
// raw samples, so the old rule — does this surviving control point carry a mark
// — kept roughly one mark in seven. That left a dive one segment wide, sitting
// wherever the survivor happened to be, which at some sampling rates is beside
// the crossing rather than on it. Drawn as a Hopf link, those rates came out as
// a 2-component unlink instead.

import { dedupe, simplifyStroke, underFlags } from '../src/simplify.js';

let failures = 0;
function check(ok, label, detail = '') {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}

const CX = 400, CY = 400, R = 120;
const rad = (d) => (d * Math.PI) / 180;
const at = (d) => [CX + R * Math.cos(rad(d)), CY + R * Math.sin(rad(d))];
/** Where a point sits round the sweep, in degrees. */
const ang = (p) => {
  const a = (Math.atan2(p[1] - CY, p[0] - CX) * 180) / Math.PI;
  return a < 0 ? a + 360 : a;
};

/** A circular sweep sampled every `step` degrees, as the pen would deliver it. */
const sweep = (step) => Array.from({ length: Math.floor(356 / step) + 1 }, (_, i) => at(i * step));

/**
 * Sweep a circle with U held between two angles and report the arc that dives,
 * in degrees. `rule` picks how the marks are read back.
 */
function dive(step, [from, to], rule = underFlags) {
  const raw = dedupe(sweep(step), 2);
  const marked = new Set(raw.filter((p) => ang(p) >= from && ang(p) <= to));
  const stroke = simplifyStroke(raw, 6, 4);
  const flags = rule(raw, stroke, marked);

  // A flag at i means the segment ending at i dives — the same reading
  // liftStroke gives it.
  const spans = [];
  for (let i = 1; i < stroke.length; i++) if (flags[i]) spans.push([ang(stroke[i - 1]), ang(stroke[i])]);
  return {
    arc: spans.length ? [Math.min(...spans.map((s) => s[0])), Math.max(...spans.map((s) => s[1]))] : null,
    flagged: flags.filter(Boolean).length,
    points: stroke.length,
    marked: marked.size,
  };
}

/** The rule this replaced: a control point dives only if it was itself marked. */
const byIdentity = (raw, stroke, marked) => stroke.map((p) => marked.has(p));

const covers = (d, deg) => Boolean(d.arc) && d.arc[0] <= deg && d.arc[1] >= deg;

// Two circles of this size, 150px apart, cross at 129° and 231° round the
// second one — the Hopf link that first showed this up. Hold U over the first.
const HOLD = [116, 142], NEAR = 129, FAR = 231;

// --- the crossing you aimed at always dives ----------------------------------

for (const step of [2, 4, 10, 20, 30]) {
  const d = dive(step, HOLD);
  check(
    covers(d, NEAR),
    `a 26° hold covers the crossing when the pen samples every ${step}°`,
    `${d.marked} marked samples, ${d.points} control points, dive ${d.arc ? `${d.arc[0].toFixed(0)}–${d.arc[1].toFixed(0)}°` : 'none'}`,
  );
}

// And the old rule did not — which is the whole point of the change.
check(
  [10, 30].some((step) => !covers(dive(step, HOLD, byIdentity), NEAR)),
  'where reading the marks off the surviving points alone would have missed it',
  [2, 4, 10, 20, 30]
    .map((s) => `${s}°:${covers(dive(s, HOLD, byIdentity), NEAR) ? 'hit' : 'MISS'}`)
    .join(' '),
);

// --- without swallowing the rest of the stroke -------------------------------

for (const step of [2, 4, 10, 20, 30]) {
  const d = dive(step, HOLD);
  check(!covers(d, FAR), `and leaves the far crossing alone at ${step}°`, `dive ends at ${d.arc[1].toFixed(0)}°`);
}

const one = dive(4, HOLD);
check(
  one.flagged < one.points / 2,
  'so most of the stroke still passes over',
  `${one.flagged} of ${one.points} points dive`,
);

// --- the ends of the range ----------------------------------------------------

const all = dive(4, [0, 360]);
check(all.flagged === all.points - 1, 'holding U throughout marks every segment');
check(dive(4, [400, 401]).arc === null, 'and never pressing it marks nothing');

// --- degenerate input ---------------------------------------------------------

check(underFlags([], [], new Set()).length === 0, 'an empty stroke gives no flags');
const two = [[0, 0], [100, 0]];
check(
  underFlags(two, two, new Set([two[1]])).join() === 'false,true',
  'and a mark raises the segment ending at it',
);

console.log(failures ? `\n${failures} failing check(s)` : '\nall checks passed');
process.exit(failures ? 1 : 0);

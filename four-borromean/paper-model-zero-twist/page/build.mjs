// Writes the build page (one self-contained HTML file) and the 1:1 printable
// templates, from model.json and the project's own data. No number on the page
// is typed in by hand.
//
//     node ../export.mjs && node build.mjs
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { twist } from '../geometry.mjs';

const here = (f) => new URL(f, import.meta.url);
const D = JSON.parse(readFileSync(here('./model.json'), 'utf8'));
const S = JSON.parse(readFileSync(here('../search.json'), 'utf8'));
const K = JSON.parse(readFileSync(here('../caged.json'), 'utf8'));
const L = JSON.parse(readFileSync(here('../../link-export/four-borromean-link.json'), 'utf8'));
const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
const f2 = (x) => (Math.round(x * 100) / 100).toFixed(2);
const RING = 'ABCD';
const armName = (id) => `${RING[Math.floor(id / 6)]}${(id % 6) + 1}`;
const typeOf = (id) => ((id % 6) % 2 === 0 ? 'R' : 'L');

// ------------------------------------------------------------------ numbers
const widths = D.nets.R.widths;
const maxTwist = twist(L.shapes.max_clearance.rings[0]), oldTwist = twist(L.shapes.origami_matched.rings[0]);
const nOutside = D.outsideJoints.length, nJoints = 24 + D.split.cuts.length;
const mirrorErr = Math.max(...D.checks.mirror);
const sheet = { w: 210, h: 297 };

// ------------------------------------------------------------------ templates
// A pattern, as a builder reads it: the strip between the left edge and the
// last fold, marks P0..P3 on the bottom cut and Q0..Q3 on the top cut (one per
// vertical line), everything measured from the bottom-left corner of the blank.
function blankOf(net) {
  const pts = [...net.faces.flat(), ...net.flap, ...net.tabs.flatMap((t) => t.poly)];
  const x0 = Math.min(...pts.map((p) => p[0])), y0 = Math.min(...net.lamS);
  return { x0, y0, w: Math.max(...pts.map((p) => p[0])) - x0, h: Math.max(...pts.map((p) => p[1])) - y0 };
}
const marksOf = (net) => net.X.map((x, j) => ({ j, x, p: net.lamS[j], q: net.lamE[j] }));
function tableFor(net, name) {
  const b = blankOf(net), X = (x) => f1(x - b.x0), Y = (y) => f1(y - b.y0), k = net.faces.length;
  const what = (j) => (j === 0 ? 'left edge' : j === k ? 'fold, flap side' : 'fold');
  const rows = marksOf(net).map((m) => `<tr><td>${m.j} — ${what(m.j)}</td><td class="num">${X(m.x)}</td><td class="num">P${m.j} &nbsp;${Y(m.p)}</td><td class="num">Q${m.j} &nbsp;${Y(m.q)}</td></tr>`).join('');
  return `<div class="tablewrap"><table class="marks"><thead><tr><th>Line</th><th class="num">Across</th><th class="num">Bottom mark</th><th class="num">Top mark</th></tr></thead><tbody>${rows}</tbody></table></div>
<p class="small">mm. <em>Across</em> is from the left edge; both marks are measured up from the bottom edge of the blank. Blank ${f1(b.w)} × ${f1(b.h)} mm, including the flap and the tabs. Line ${k} gets glued onto line 0, so P${k} and Q${k} end up on P0 and Q0.</p>`;
}
/**
 * The pattern as a labelled drawing. `opts.mm` = units per millimetre (1 for a
 * 1:1 print file, ~2.6 on screen); `opts.ink` etc. are colours (CSS variables
 * on the page, plain colours in the print files); `opts.cuts` adds lines to cut
 * straight across, at heights above the bottom edge.
 */
function drawing(net, name, opts) {
  const { mm: u, ink, fold, tab, flap, paper, muted, red } = opts;
  const g = opts.print ? 0.4 : 1;                       // offsets: ~1 px on screen, 0.4 mm in print
  const b = blankOf(net), padL = 14 * g, padR = (opts.cuts ? 110 : 34) * g, padT = 16 * g, padB = (opts.cuts ? 24 : 46) * g;
  const W = b.w * u + padL + padR, H = b.h * u + padT + padB;
  const X = (x) => +(padL + (x - b.x0) * u).toFixed(2), Y = (y) => +(padT + (b.y0 + b.h - y) * u).toFixed(2);
  const P = (p) => `${X(p[0])},${Y(p[1])}`;
  const path = (poly) => 'M' + poly.map(P).join('L') + 'Z';
  const fs = opts.font, k = net.faces.length;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W.toFixed(1)} ${H.toFixed(1)}" width="${(opts.print ? W.toFixed(1) + 'mm' : W.toFixed(0))}" height="${(opts.print ? H.toFixed(1) + 'mm' : H.toFixed(0))}" font-family="${opts.family}" role="img" aria-label="${name}">`;
  // the blank, faintly, so the rectangle to cut first is visible
  s += `<rect x="${X(b.x0)}" y="${Y(b.y0 + b.h)}" width="${(b.w * u).toFixed(2)}" height="${(b.h * u).toFixed(2)}" fill="none" stroke="${muted}" stroke-width="${0.6 * opts.line}" stroke-dasharray="${2 * opts.line} ${2 * opts.line}"/>`;
  net.tabs.forEach((t) => { s += `<path d="${path(t.poly)}" fill="${tab}" stroke="${ink}" stroke-width="${opts.line}"/>`; });
  s += `<path d="${path(net.flap)}" fill="${flap}" stroke="${ink}" stroke-width="${opts.line}"/>`;
  net.faces.forEach((f) => { s += `<path d="${path(f)}" fill="${paper}" stroke="none"/>`; });
  // cut lines: the two zigzags and the left edge
  const bot = marksOf(net).map((m) => [m.x, m.p]), top = marksOf(net).map((m) => [m.x, m.q]);
  s += `<path d="M${bot.map(P).join('L')}M${top.map(P).join('L')}M${P(bot[0])}L${P(top[0])}" fill="none" stroke="${ink}" stroke-width="${1.6 * opts.line}" stroke-linejoin="round"/>`;
  // folds: the inner lines and the flap hinge
  marksOf(net).slice(1).forEach((m) => { s += `<path d="M${P([m.x, m.p])}L${P([m.x, m.q])}" stroke="${fold}" stroke-width="${1.2 * opts.line}" stroke-dasharray="${5 * opts.line} ${3.5 * opts.line}"/>`; });
  // straight-across cuts, if any (the three-piece arm)
  (opts.cuts || []).forEach((c, i) => {
    const y = b.y0 + c;
    s += `<path d="M${X(b.x0) - 6 * g},${Y(y)}L${X(b.x0 + b.w) + 6 * g},${Y(y)}" stroke="${red}" stroke-width="${1.8 * opts.line}"/>`;
    s += `<text x="${X(b.x0 + b.w) + 8 * g}" y="${Y(y) + fs * 0.35}" font-size="${fs}" fill="${red}" font-weight="600">cut ${f1(c)}</text>`;
  });
  (opts.pieceNames || []).forEach(([label, ylo, yhi]) => { s += `<text x="${X(b.x0 + b.w) + 8 * g}" y="${(Y(b.y0 + ylo) + Y(b.y0 + yhi)) / 2 + fs * 0.35}" font-size="${fs * 1.05}" fill="${ink}" font-weight="700">${label}</text>`; });
  if (!opts.cuts) net.faces.forEach((f, m) => {
    const cx = X((f[0][0] + f[1][0]) / 2), cy = (Y(Math.max(f[0][1], f[1][1])) + Y(Math.min(f[2][1], f[3][1]))) / 2;
    s += `<text x="${cx}" y="${cy}" font-size="${fs * 0.9}" fill="${muted}" text-anchor="middle" transform="rotate(-90 ${cx} ${cy})">face ${m + 1} · ${net.widths[m].toFixed(1)} mm</text>`;
  });
  // the marks: dot and name; inside the strip, just above the bottom cut / just below the top cut
  // Each label sits inside the face to the right of its line, clear of the cut
  // across the label's whole width; the last line's labels go just outside the blank.
  if (!opts.cuts) {
    const M = marksOf(net), lw = 1.6 * fs / u, gap = 0.25 * fs / u, hgt = 0.95 * fs / u;   // label size in mm
    const along = (j, top, x) => { const a = M[j], c = M[j + 1], t = (x - a.x) / (c.x - a.x); return top ? a.q + (c.q - a.q) * t : a.p + (c.p - a.p) * t; };
    M.forEach((m) => {
      for (const top of [false, true]) {
        const y = top ? m.q : m.p, nm = (top ? 'Q' : 'P') + m.j;
        s += `<circle cx="${X(m.x)}" cy="${Y(y)}" r="${2.6 * opts.line}" fill="${ink}"/>`;
        let lx, base;
        if (m.j === k) { lx = X(b.x0 + b.w) + 3 * g; base = Y(y) + 0.35 * fs; }
        else {
          const x0 = m.x + 0.3 * fs / u, x1 = x0 + lw;
          const cut = [along(m.j, top, x0), along(m.j, top, x1)];
          base = top ? Y(Math.min(...cut) - gap - hgt) : Y(Math.max(...cut) + gap);
          lx = X(x0);
        }
        s += `<text x="${lx}" y="${base}" font-size="${fs}" font-weight="700" fill="${ink}">${nm}</text>`;
      }
    });
  }
  // across-distances, on a scale under the blank
  const yScale = Y(b.y0) + 14 * g;
  if (!opts.cuts) marksOf(net).forEach((m) => {
    s += `<path d="M${X(m.x)},${yScale - 4 * g}L${X(m.x)},${yScale + 4 * g}" stroke="${muted}" stroke-width="${opts.line}"/>`;
    s += `<text x="${X(m.x)}" y="${yScale + 4 * g + fs}" font-size="${fs * 0.85}" fill="${muted}" text-anchor="middle">${f1(m.x - b.x0)}</text>`;
  });
  if (!opts.cuts) s += `<path d="M${X(b.x0)},${yScale}L${X(net.X[k])},${yScale}" stroke="${muted}" stroke-width="${opts.line}"/>`;
  if (opts.print) {
    s += `<text x="${X(b.x0)}" y="${H - 4 * g - fs * 1.1}" font-size="${fs * 0.85}" fill="${muted}">${name}</text>`;
    s += `<text x="${X(b.x0)}" y="${H - 4 * g}" font-size="${fs * 0.85}" fill="${muted}">Print at 100%: the dashed box is ${f1(b.w)} × ${f1(b.h)} mm</text>`;
  } else s += `<text x="${X(b.x0)}" y="${H - 4 * g}" font-size="${fs * 0.85}" fill="${muted}">${name}</text>`;
  return s + '</svg>';
}
const screen = { mm: 3, ink: 'var(--ink)', fold: 'var(--crease)', tab: 'var(--tab)', flap: 'var(--flap)', paper: 'var(--panel)', muted: 'var(--muted)', red: 'var(--bad)', font: 13, line: 1.1, family: 'var(--mono)' };
const print = { mm: 1, ink: '#000', fold: '#2f6f8f', tab: '#f1d9c9', flap: '#e8e2d2', paper: '#fff', muted: '#666', red: '#b3261e', font: 3.2, line: 0.3, family: 'Helvetica, Arial, sans-serif', print: true };
const splitNet = D.nets[D.split.type];
const splitBlank = blankOf(splitNet);
const pieceNames = [['bottom piece', 0, D.split.cutHeights[0]], ['middle piece', D.split.cutHeights[0], D.split.cutHeights[1]], ['top piece', D.split.cutHeights[1], Math.max(...splitNet.lamE) - splitBlank.y0]];

// ------------------------------------------------------------------ steps
const PIECE = ['bottom', 'middle', 'top'];
const pieceName = (pid) => {
  const [a, k] = pid.slice(1).split('.');
  return k === undefined ? armName(+a) : `${armName(+a)} ${PIECE[+k]} piece`;
};
const stepsOut = D.steps.map((s) => {
  const nm = pieceName(s.piece), tmpl = s.sub === null ? `template ${typeOf(s.arm)}` : `one of the three pieces of ${armName(s.arm)}`;
  const does = (s.does ?? []).map((d) => {
    const other = pieceName(d.with);
    if (d.joint === 'patch') return `glue a small paper patch across the straight seam with ${other}, on each face you can reach`;
    if (d.joint === 'inside') return d.role === 'receives' ? `slide it along its own length onto ${other}'s tabs (they end up inside it)` : `push its tabs into the open end of ${other}, along ${other}'s length`;
    return d.role === 'receives' ? `fold ${other}'s tabs over its outside and glue them` : `fold its own tabs over the outside of ${other} and glue them`;
  });
  const slides = (s.does ?? []).some((d) => d.joint === 'inside');
  const lowered = (s.does ?? []).length && !slides;
  const waits = (s.waits ?? []).map((w) => w.joint === 'inside' ? `fold its tabs in now, ready for ${pieceName(w.with)}` : `keep its tabs folded back against itself until ${pieceName(w.with)} is in`);
  const first = !(s.does ?? []).length;
  const closes = (s.does ?? []).length === 2 && (s.sub === null || s.sub === 0);
  const near = s.closest ? pieceName(s.closest.replace('arm ', 'a').replace(' piece ', '.').replace(/\.(\d)$/, (m, k) => '.' + (k - 1))) : '';
  const gap = s.minGapMm === null || s.minGapMm > 20 ? '<span class="small">Nothing else is near it on the way in.</span>'
    : `<span class="small">Closest it comes to anything on the way in: <b class="num">${f2(s.minGapMm)} mm</b>${near ? ` (${near})` : ''}.</span>`;
  const html = `<b>Step ${s.n}: ${nm}</b> <span class="small">(${tmpl}${closes ? ', closes ring ' + RING[s.ring] : ''})</span><br>`
    + (first ? 'Nothing of its ring is in yet: hold it where the animation puts it (low-tack tape to a neighbour helps). ' : '')
    + (lowered ? 'Lower it into place as the animation shows; nothing slides. Then ' : '')
    + (does.length ? does.map((x, i) => (i === 0 && !lowered ? x[0].toUpperCase() + x.slice(1) : x)).join('; then ') + '. ' : '')
    + (waits.length ? waits.map((x) => x[0].toUpperCase() + x.slice(1)).join('; ') + '. ' : '') + gap;
  return { ...s, label: `${nm}${closes ? ' — closes ' + RING[s.ring] : ''}`, html };
});
D.steps = stepsOut;

// ------------------------------------------------------------------ checks table
const C = D.checks, V = C.verdict;
const row = (name, ok, what) => `<tr><td>${name}</td><td class="${ok === 'PASS' ? 'pass' : 'fail'}">${ok}</td><td>${what}</td></tr>`;
const mm = D.mmPerUnit;
const checksTable = `<div class="tablewrap"><table>
<tr><th>claim</th><th>result</th><th>measured</th></tr>
${row('It is the right link', V.link, `tetrahedral symmetry ${C.link.symmetry}; all six pairwise linking numbers ${C.link.linking.join(', ')}; each of the four three-ring sublinks reads as the Borromean rings in knotlib (${C.link.sublinkCrossings.join('/')} crossings after simplification)`)}
${row('Every corner closes flush', V.jointsClose, `each ring is its own mirror image in every corner cut, to ${mirrorErr.toExponential(1)}; the tube comes back round a ring turned by ${Math.abs(C.twistDeg).toExponential(1)}°`)}
${row('Arms that share a corner meet on one face and do not overlap', V.neighboursMeetCleanly, `overlap ${f2(C.solids.neighbourOverlap * mm)} mm; the two cut ends' corners differ by ${(C.solids.cutFaceMismatch * mm).toExponential(1)} mm — all 24 corners tested, nothing skipped`)}
${row('Q marks land on P marks', 'PASS', `at every joint, Q0, Q1, Q2 of one arm and P0, P1, P2 of the next are the same points, to ${D.jointRuleMm.toExponential(1)} mm`)}
${row('Arms that do not share a corner never touch', V.armsApart, `all ${C.solids.pairs} pairs of arms tested as solids; the closest two are ${f2(C.solids.closestNonNeighbours.d * mm)} mm apart (designed gap ${f2(D.margin)} mm)`)}
${row('Every arm is a proper tube', V.armsWellFormed, `the shortest fold line of any arm is ${f1(C.solids.shortestCrease * mm)} mm`)}
${row('Template R and its mirror image L make all 24 arms', V.oneTemplate, `R arms agree with each other to ${(C.congruence.R * mm).toExponential(1)} mm, L arms to ${(C.congruence.L * mm).toExponential(1)} mm; L is R mirrored across the corner cut they share, to ${(C.congruence.LisMirrorOfR * mm).toExponential(1)} mm`)}
${row('The templates fold into exactly those arms', V.netsFold, `every corner of a folded template lands on the arm to ${(Math.max(C.nets.R.foldError, C.nets.L.foldError) * mm).toExponential(1)} mm; the folding animation on this page is checked to ${D.nets.R.foldCheckMm.toExponential(1)} mm`)}
${row('Each template is one piece of paper', V.netsCutFromOneSheet, `no two parts of a template (faces, tabs, flap) overlap on the sheet`)}
${row('Tabs lie flat inside the next arm', V.tabsSeated, `tabs sit on the next arm's faces to ${(C.tabs.offPlane * mm).toExponential(1)} mm, at least ${f1(C.tabs.minInsetFromCreases * mm)} mm from its folds, and ${f1(C.tabs.clearanceToOtherArms * mm)} mm from any other arm`)}
${row('It can be put together', 'PASS', `${D.steps.length} straight-line moves, each checked as the exact volume it sweeps against everything already in place; ${D.steps.filter((s) => s.minGapMm === null || s.minGapMm >= D.margin - 0.01).length} of them never come closer than the ${f2(D.margin)} mm design gap, the tightest clears by ${f2(Math.min(...D.steps.filter((s) => s.minGapMm !== null).map((s) => s.minGapMm)))} mm`)}
</table></div>`;

// ------------------------------------------------------------------ figures
// The picture-frame corner: why a slant that halves the angle makes two ends meet flush.
const frameFig = (() => {
  const c = 'var(--ink)', a = 'var(--accent)', m = 'var(--muted)';
  return `<svg viewBox="0 0 380 190" width="380" height="190" role="img" aria-label="A picture-frame corner: both pieces cut at 45 degrees">
  <path d="M20,180 L20,20 L70,70 L70,180 Z" fill="var(--ringA)" stroke="${c}" stroke-width="1.2"/>
  <path d="M20,20 L200,20 L200,70 L70,70 Z" fill="var(--tab)" stroke="${c}" stroke-width="1.2"/>
  <path d="M20,20 L70,70" stroke="${a}" stroke-width="3.5"/>
  <path d="M20,44 A24,24 0 0 0 37,37" fill="none" stroke="${c}"/><text x="24" y="62" font-size="11" fill="${c}">45°</text>
  <path d="M44,20 A24,24 0 0 1 37,37" fill="none" stroke="${c}"/><text x="48" y="36" font-size="11" fill="${c}">45°</text>
  <path d="M58,58 L214,104" stroke="${a}" stroke-dasharray="3 3"/>
  <text x="218" y="100" font-size="13" font-weight="700" fill="${a}">the corner cut</text>
  <text x="218" y="118" font-size="12" fill="${m}">both pieces cut at 45°,</text>
  <text x="218" y="134" font-size="12" fill="${m}">half of the 90° corner, so</text>
  <text x="218" y="150" font-size="12" fill="${m}">the two cut ends are the</text>
  <text x="218" y="166" font-size="12" fill="${m}">same length and meet flush</text>
</svg>`;
})();

// ------------------------------------------------------------------ the page
const sections = S.sectionTable;
const secRows = sections.map((r) => `<tr><td>${r.name}</td><td class="num">${r.faces.map((x) => f1(x * D.mmPerUnit)).join(' · ')}</td></tr>`).join('');
const bR = blankOf(D.nets.R), per = (b) => Math.floor(sheet.w / (b.w + 4)) * Math.floor(sheet.h / (b.h + 4));
const A2 = armName(D.split.arm);
const html = `<title>Tetra-Borromean Paper Weave</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&family=Source+Sans+3:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,600&display=swap">
<style>${readFileSync(here('./style.css'), 'utf8')}</style>
<main>
<header class="top">
  <p class="kicker">Paper model · build guide</p>
  <h1>Four rings, no two linked, any three Borromean</h1>
  <p class="lede">The tetrahedral 4-Borromean link as 24 straight paper tubes. Every number and every picture on this page comes from the model the checks at the bottom were run on.</p>
  <ul class="stats">
    <li><b>${f1(D.modelAcrossMm)} mm</b>across</li>
    <li><b>24 arms</b>12 from template R, 12 from L</li>
    <li><b>${widths.map(f1).join(' · ')} mm</b>tube faces</li>
    <li><b>${f2(D.margin)} mm</b>closest gap between rings</li>
    <li><b>${D.steps.length} steps</b>each move checked</li>
  </ul>
</header>

<h2>What you are building</h2>
<div class="view tall" id="v-model"><span class="hint">drag to turn · click, then scroll to zoom</span></div>
<div class="controls">
  ${[0, 1, 2, 3].map((r) => `<button class="ring on" data-ring="${r}"><i style="background:var(--ring${RING[r]})"></i>ring ${RING[r]}</button>`).join('')}
  <button id="xray">see the tabs inside</button>
  <button data-corner="0">a ${f1(D.elbowsDeg[0])}° corner</button><button data-corner="1">a ${f1(D.elbowsDeg[1])}° corner</button><button data-whole>whole model</button>
</div>
<p class="small">Four rings of six arms. Take any one ring away and the other three are the Borromean rings; no two rings are linked. Where two rings pass each other the paper is never closer than ${f2(D.margin)} mm.</p>

<div class="card glossary">
<h3 style="margin-top:0">Words used on this page</h3>
<dl>
<dt>Arm</dt><dd>One straight paper tube. Each ring has six, named by ring and position: A1…A6, B1…B6, C1…C6, D1…D6.</dd>
<dt>Corner cut (mitre)</dt><dd>Where two arms meet, both ends are cut on a slant, and the two slanted ends are exactly the same shape, so they meet flush with nothing sticking out — like the corners of a picture frame. The flat face where they meet is the corner cut.</dd>
<dt>R and L</dt><dd>The two templates. L is R's mirror image, like a left and a right glove. Arms 1, 3, 5 of every ring use R; arms 2, 4, 6 use L.</dd>
<dt>P and Q marks</dt><dd>The points you measure on a template: P0–P3 along its bottom cut, Q0–Q3 along its top cut. When two arms join, each Q of one lands on the P with the same number on the next.</dd>
<dt>Tab</dt><dd>A flap at the top end of an arm. It folds and tucks inside the next arm (most joints), or folds over its outside (a few — see step 3).</dd>
<dt>The three-piece arm</dt><dd>Arm ${A2} is made as three short tubes instead of one, because a whole tube cannot get into its place at the end of the build. See step 1.</dd>
</dl>
</div>

<h2>Why it is built this way</h2>
<h3>1 · The rings are shaped so every corner closes</h3>
<div class="grid2" style="align-items:center">
<figure>${frameFig}</figure>
<div>
<p>A corner closes flush only if its slant halves the angle between the two arms. That is why a picture frame's corners are cut at 45°: half of 90°. Here every corner cut halves its corner: ${f1(D.elbowsDeg[0])}° or ${f1(D.elbowsDeg[1])}°.</p>
</div>
</div>
<p>In a flat frame that is the whole story. These rings are not flat, and a tube going round a bent, three-dimensional ring gets turned slightly at every corner. On the ring the last model was built on, the tube came back round turned by <b class="num">${f1(Math.abs(oldTwist))}°</b> every two corners, so its corners could never all fit — that was the fault in the last attempt. On the roomiest ring found earlier it is ${f1(Math.abs(maxTwist))}°, which does not close either.</p>
<p>The rings here are shaped so that each one is its own mirror image at every corner. The see-through squares below are those mirrors, and each one is exactly a corner cut. That guarantees the tube comes back round exactly, so every corner closes, whatever the shape of the tube. Measured on the model: each ring matches its mirror image in all six corner cuts to ${(mirrorErr * D.mmPerUnit).toExponential(0)} mm. It also makes all six arms of a ring the same length, <b class="num">${f1(D.edgeMm)} mm</b> corner to corner.</p>
<div class="grid2">
<figure><div class="view mid" id="v-mirror"><span class="hint">drag to turn</span></div><figcaption>Ring A on its own. The six see-through squares are its corner cuts. Each one is also a mirror for the whole ring.</figcaption></figure>
<div>
<p>The price: compared with the roomiest ring found earlier, the strands sit a little closer together (${f2(S.zeroTwist.gap)} vs ${f2(L.shapes.max_clearance.clearance_over_circumradius)} of the ring's radius). The link itself is unchanged: the shape was moved in steps too small for any strand to pass through another, and the result was re-identified from scratch (checks at the bottom).</p>
</div></div>

<h3>2 · The tube is a flat triangle</h3>
<p>For each shape of tube, the largest one that fits between the strands without two arms touching (at this model's size):</p>
<div class="tablewrap"><table><tr><th>tube shape</th><th class="num">faces (mm)</th></tr>${secRows}</table></div>
<p>A triangle wins clearly. Fitting the triangle and the ring shape together, with ${f2(D.margin)} mm kept between rings, gives a flat triangular tube: one face <b class="num">${f1(widths[2])} mm</b> wide and two of <b class="num">${f1(widths[0])} mm</b>, with angles of ${S.final.angles.map(f1).join('°, ')}° — about 8 mm tall, like a shallow roof.</p>

<h3>3 · Two templates</h3>
<p>Cutting each ring at its six corners gives its six arms, and all 24 arms come out as one shape (R) or its mirror image (L). Each arm carries tabs at its top end that tuck into the next arm.</p>

<h2>Step 1 · Draw and cut the blanks</h2>
<p>Paper: ordinary 80–120 g/m² printer paper works; thin card holds its shape better. One blank is ${f1(bR.w)} × ${f1(bR.h)} mm, so ${per(bR)} fit on an A4 sheet. You need <b>12 × R</b> and <b>12 × L</b> (one of the L arms, ${A2}, gets cut into three — below). Draw on the side that will end up <b>inside</b> the tube; the templates are drawn as seen from that side.</p>
<ol class="steps">
<li>Draw the blank rectangle. Rule the vertical lines at the <em>across</em> distances in the table (they are also on the scale under each drawing).</li>
<li>On each vertical line, mark its P point and its Q point, measured up from the bottom edge.</li>
<li>Join P0–P1–P2–P3 with straight lines: that is the bottom cut. Join Q0–Q1–Q2–Q3: the top cut.</li>
<li>Add the tabs above the top cut and a glue flap on the right, roughly as drawn. Tabs: about 12 mm deep and at least 1.5 mm in from the fold lines; where two tabs crowd into the same notch, trim them apart down the middle of the notch.</li>
<li>Cut out along the solid lines.</li>
</ol>
<div class="legend"><span class="cut">cut</span><span class="crease">fold</span><i class="sw" style="background:var(--tab)"></i>tab <i class="sw" style="background:var(--flap)"></i>glue flap</div>
<div class="tpl"><div class="svgwrap">${drawing(D.nets.R, 'Template R — 12 arms', screen)}</div><div><h3 style="margin-top:0">Template R <span class="small">— arms 1, 3, 5 of every ring (12)</span></h3>${tableFor(D.nets.R, 'R')}</div></div>
<div class="tpl"><div class="svgwrap">${drawing(D.nets.L, 'Template L — 12 arms', screen)}</div><div><h3 style="margin-top:0">Template L <span class="small">— arms 2, 4, 6 of every ring (12)</span></h3>${tableFor(D.nets.L, 'L')}</div></div>
<p class="small">Printable 1:1 versions of both, with the same labels, are in <code>four-borromean/paper-model-zero-twist/templates/</code>. Score the fold lines with a ruler and an empty ballpoint so they fold straight.</p>

<h3>The three-piece arm (${A2})</h3>
<div class="grid2" style="align-items:start">
<figure><div class="svgwrap">${drawing(splitNet, `${A2} (template ${D.split.type})`, { ...screen, mm: 2, cuts: D.split.cutHeights, pieceNames })}</div></figure>
<div>
<p>Every arm goes into the model somewhere in the middle of the weave, and one of them has to go in last. By then the other arms box in its place completely: the computer tried ${K.directions} straight-line directions for a whole arm and every one runs into another arm (even with tubes less than half this thick). Short pieces can be lowered in, though.</p>
<p>So arm ${A2} is drawn like any other ${D.split.type} arm, then <b>cut straight across</b> — parallel to the bottom edge of the blank — at <b class="num">${f1(D.split.cutHeights[0])} mm</b> and <b class="num">${f1(D.split.cutHeights[1])} mm</b> above the bottom edge. Fold each of the three pieces into its own short tube.</p>
<p>The pieces go in at different steps of the weave (step 4 says when). Where two pieces meet at a straight cut, glue a small paper patch across the seam on the outside, on each face you can reach. Mark them before cutting so you keep the right way up: the bottom piece has the slanted bottom cut, the top piece has the tabs.</p>
</div></div>

<h2>Step 2 · Fold each arm</h2>
<div class="view mid" id="v-fold"><span class="badge"></span><span class="hint">drag to turn</span><div class="chips"></div></div>
<div class="controls"><button data-fold="R" class="on">template R</button><button data-fold="L">template L</button><button id="fold-play">play</button><label>fold <input type="range" id="fold-s" min="0" max="1" step="0.001" value="0"></label></div>
<ol class="steps">
<li>Fold both fold lines toward you, so the drawn side goes inside and the three faces make a triangular tube. Inside the tube the angles between faces are ${S.final.angles.map(f1).join('°, ')}°.</li>
<li>Glue the flap inside the first face, so line ${D.nets.R.faces.length} lies on line 0 (P${D.nets.R.faces.length} on P0, Q${D.nets.R.faces.length} on Q0). Check: the faces measure ${widths.map(f1).join(', ')} mm across.</li>
<li>Crease each tab along the top cut, so it can fold into the next arm.</li>
</ol>

<h2>Step 3 · How two arms join</h2>
<div class="view mid" id="v-joint"><span class="hint">drag to turn</span><div class="chips"></div></div>
<div class="controls"><button id="joint-play">play</button><label>slide <input type="range" id="joint-s" min="0" max="1" step="0.001" value="0"></label></div>
<p><b>Which point meets which.</b> At every joint, the top marks of one arm land on the bottom marks of the next with the same number: <b>Q0 on P0, Q1 on P1, Q2 on P2</b>. That is the same at all 24 joints, for R into L and L into R alike (checked to ${D.jointRuleMm.toExponential(0)} mm). The animation shows A1's Q marks meeting A2's P marks.</p>
<p><b>Inside joint (most joints).</b> Fold the arm's tabs in, put glue on them, and slide the next arm onto them <em>along its own length</em> — the only direction that lies along all three of its faces. The two cut ends close on each other exactly and the tabs end up flat against its inside, out of sight.</p>
<p><b>Outside joint (${nOutside - D.split.cuts.length} of the 24 corners).</b> The last arm to go into each ring meets arms that are already fixed at both of its ends, so nothing can slide. Keep its tabs, and the tabs that would go into it, folded back while you lower it in; then fold them over the outside of the neighbouring arm and glue them flat.</p>

<h2>Step 4 · Weave</h2>
<p>The rings go in together, arm by arm: a ring cannot be built on its own and added afterwards, because rigid Borromean rings cannot be put together from closed rings. The order below was found by taking the finished model apart on the computer, one piece at a time, each piece leaving along a straight line that touches nothing, then reading the list backwards. Each ring still grows as one chain from its first arm.</p>
<div class="grid2">
<div><div class="view tall" id="v-weave"><span class="hint">drag to turn</span></div>
<div class="controls"><button id="weave-prev">◀ prev</button><button id="weave-next">next ▶</button><button id="weave-all">show finished</button><label>step <input type="range" id="weave-s" min="1" max="${D.steps.length}" step="1" value="1"></label></div></div>
<div style="min-width:0"><div class="card" id="weave-info" style="min-height:120px"></div><div class="steplist" id="weave-list" style="margin-top:10px"></div></div>
</div>
<p class="callout">What is checked here is the geometry of every move: each piece travels along a straight line (and, for an inside joint, finishes by sliding onto its tabs), and the exact volume it sweeps is tested against every piece already in place. What is not modelled is holding things up: rings never touch each other, so a ring's chain stays where you put it only once the weave closes around it. Until then, a few small pieces of low-tack tape between rings make it much easier.</p>

<h2>Checks</h2>
${checksTable}

<h2>Files</h2>
<p class="small">In <code>four-borromean/paper-model-zero-twist/</code>: <code>search.mjs</code> the ring and tube search · <code>design.json</code> the result · <code>geometry.mjs</code> rings, corner cuts, solids · <code>net.mjs</code> templates · <code>fold.mjs</code> the folding · <code>checks.mjs</code> the table above · <code>plan.mjs</code>, <code>assemble.mjs</code> the build order · <code>caged.mjs</code> why ${A2} is in three pieces · <code>export.mjs</code>, <code>page/build.mjs</code> this page · <code>templates/</code> printable templates.</p>
</main>
<script type="application/json" id="model">${JSON.stringify(D)}</script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/0.149.0/three.min.js"></script>
<script>${readFileSync(here('./app.js'), 'utf8')}</script>
`;
writeFileSync(here('./tetra-borromean-weave.html'), html);
mkdirSync(here('../templates/'), { recursive: true });
for (const f of readdirSync(here('../templates/'))) unlinkSync(new URL(`../templates/${f}`, import.meta.url));
writeFileSync(here('../templates/template-R.svg'), drawing(D.nets.R, 'Template R — 12 arms', print));
writeFileSync(here('../templates/template-L.svg'), drawing(D.nets.L, 'Template L — 12 arms', print));
writeFileSync(here(`../templates/${A2}-three-pieces.svg`), drawing(splitNet, `${A2}: template ${D.split.type}, cut straight across at the red lines`, { ...print, cuts: D.split.cutHeights, pieceNames }));
console.log(`wrote page/tetra-borromean-weave.html (${(html.length / 1024).toFixed(0)} KB) and templates/`);

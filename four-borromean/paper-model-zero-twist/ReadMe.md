# A paper model of the tetrahedral 4-Borromean link

Four rings of six straight paper tubes, woven so that no two rings are linked
and any three are the Borromean rings. Every tube corner is a true mitre.
The build page (`page/tetra-borromean-weave.html`, published as an artifact)
shows the model, the templates, the folding, the joints and every assembly move.

> **Two models, not one.** `../paper-model-matched-twist/` is a second, independent design
> for the same link. The two close the mitre differently: this one walks the
> ring to zero mitre twist, so any cross-section closes and all 24 arms are one
> solid or its mirror image; that one keeps a triangular cross-section that maps
> to itself under the ring's own 120° twist, and pays for it with two arm
> lengths and two patterns. Neither supersedes the other. This folder is the one
> the published page is built from.

```sh
node search.mjs            # ~1 h: finds the ring shape and cross-section; writes design.json, search.json
node checks.mjs            # every geometric claim, measured; writes checks.json
node caged.mjs             # ~5 min: why one arm goes in as pieces; writes caged.json
node assemble.mjs          # ~6 min: the build order, every move checked; writes assembly.json
node export.mjs            # page data, in mm; writes page/model.json
node page/build.mjs        # the page and the 1:1 printable templates (templates/*.svg)
```

## The three decisions

**1. The rings are mirror-symmetric hexagons.** Two tubes meet on the plane
bisecting the angle between their bodies (normal `t_in + t_out`); reflecting
one tube in it lands it on the other, so the cut ends coincide only if each
arm's cross-section is the previous one's reflection. Carried round a ring,
that comes back turned by the ring's mitre twist. The roomiest 6-corner ring
known (`../link-export`, `max_clearance`) has a twist of −18.5° every two
corners, so no tube of fixed cross-section closes on it. Walking that ring to
twist 0 while keeping the strands apart lands, by itself, on a ring that is its
own mirror image through every corner (to 3e-14). For such a ring the mirror
plane through a corner *is* the mitre plane there, so **any** cross-section
closes, all six edges are equal, and all 24 arms are one solid or its mirror
image. Cost: the strands are closer (gap 0.092 vs 0.117 of the radius).

**2. The cross-section is a triangle, off-centre.** On the zero-twist ring the
largest equilateral triangle that fits beats a square and 2:1 / 3:1 rectangles
(`search.json`). Ring and triangle were then optimised together, judged by the
smallest face per radius of the finished model with a gap of 1.25% of that
radius between rings. Result: faces 15.3 / 15.3 / 26.3 mm at 120 mm per unit,
angles 31° / 31° / 118°, the centre line inside the tube near one corner.

> An earlier objective (smallest face per radius of the *centre lines*) kept
> "improving" for six stages while the real model got no better: the tubes were
> drifting off the centre lines and the elbows sharpening, so the paper grew
> faster than the faces. Measured physically, the gain stopped after one stage.
> `search.mjs` uses the physical objective for its final stage for that reason.

**3. The arms: one template (R) and its mirror image (L).** R arms are the 1st,
3rd, 5th of each ring, L the 2nd, 4th, 6th. Each carries tabs at its far end.
A template is drawn from eight marks: P0..P3 on the bottom cut and Q0..Q3 on
the top cut, one per vertical line. At every joint, Q_j of one arm and P_j of
the next are the same point (checked to 4e-14 mm), so joining needs no rule
beyond "same number meets same number".
On the flat pattern a tab is the mirror image, across its cut line, of the end
of its own face — that is all a mitre tab is. Where the zigzag cut dips into a
crease the free paper is shared along the bisector so the pattern stays one
piece.

## Assembly

No whole arm can be put into the otherwise finished model along a straight
line: 0 of 4000 directions, still 0 with tubes at 40% thickness. Each arm is
caged by the rings it weaves through and held at both ends by its neighbours'
mitres (`caged.mjs`: 0 of 4000 directions, for either kind of arm, still 0 with
tubes at 40% thickness). And rigid closed rings cannot be assembled into
Borromean rings at all. So the rings go in together, arm by arm, and one arm
(A2) goes in as three pieces: an ordinary L pattern cut square across twice,
the straight seams joined afterwards with paper patches on the outside.

The order is found backwards (`plan.mjs`): take the finished model apart one
piece at a time, each along a straight line whose swept volume — the piece
plus the segment, which is convex, so the test is exact — clears everything
still there; reverse the list. Joints are tabs folded inside the next arm,
which only lets go along that arm's own axis; where that blocks every move the
joint becomes an *outside* joint (tabs folded over the neighbour after both are
in). It comes out as a simple rule: **the last piece into each ring is joined
from outside at both ends** — 7 corners, plus the two patched straight seams of
the three-piece arm. The planner prefers moves with at least 1 mm to spare, never splits a
ring's chain, and finishes a ring once started where it can.

Result: 26 steps; 24 of the moves never come closer to anything than the
1.82 mm design gap, the other two clear by 0.68 and 0.84 mm.

## What is checked, and what is not

Checked on every run (`checks.mjs`): symmetry, linking numbers and every
three-ring sublink with knotlib; each ring mirror-symmetric in every mitre
plane; neighbouring arms share their cut face exactly and do not overlap (all
24 corners, nothing skipped); all 276 pairs of arm solids at least the design
gap apart; R and L congruent / mirror images; the flat patterns fold back onto
the solids; tabs lie flat inside the next arm, clear of their creases and of
every other arm. `export.mjs` also runs the page's hinged folding to the end and
requires it to land on the solid.

Not modelled: holding pieces up while the weave is incomplete (rings never
touch, so a ring's chain stays put only once the weave closes round it); the
swing of an outside tab as it is folded over; paper thickness beyond the 1.82 mm
gap; how accurately anyone folds.

## Files

`search.mjs` the search · `design.json` its result plus the build settings ·
`search.json` what the page quotes about the search · `caged.mjs` why A2 is in
three pieces · `geometry.mjs` rings,
mitre frames, arm solids, separating-axis test · `net.mjs` flat patterns and
tabs · `fold.mjs` the hinged folding · `model.mjs` all 24 arms · `checks.mjs`
the checks · `plan.mjs` the take-apart planner · `assemble.mjs` the build order ·
`export.mjs`, `page/` the build page · `templates/` 1:1 SVGs.

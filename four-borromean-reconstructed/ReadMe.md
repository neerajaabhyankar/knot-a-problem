# The link, rebuilt so its symmetry is structural — superseded

An early rebuild of the tetrahedral 4-component link in which the symmetry is
*constructed* rather than numerically fitted: one ring is designed invariant
under its own axis stabiliser and the other three are generated from it, so the
symmetry is exact at every parameter value instead of being optimised towards.

**Subsumed by `four-borromean/`, and deleted in the commit after this one.**
Five files — `lib.mjs`, `linking.mjs`, `polygon.mjs`, `search-polygon.mjs`,
`polygons.json` — have same-named, longer descendants there. The other two
were renamed on the way:

| here | there |
|---|---|
| `geometry.mjs` (105 lines) | `tetra.mjs` (143 lines) |
| `optimize.mjs` (44 lines) | `optimise-polygon.mjs` (75 lines), same guarantee, stated more carefully |

Comparing exported names, only three exist here and nowhere in
`four-borromean/`: `R3` (a three-line coordinate cycle), `NAMES` (the ring
labels `A`–`D`), and `selfClearance`, the vertex-sampled predecessor of
`selfEdgeClearance` — and vertex sampling is the wrong measure for long
straight edges, which is why it was replaced.

Nothing in the repository imports this directory.

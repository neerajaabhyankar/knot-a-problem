# The link, exported

`four-borromean-link.json` — both shapes of the same 4-component link, with
their geometry, the checks run on them, and what is known to be wrong with
them. Written by `node export.mjs`; every number in it is computed on that run.

The link: four rings with tetrahedral symmetry, **no two of them linked**, and
**every three of them the Borromean rings**.

| shape | clearance / size | use |
|---|---|---|
| `max_clearance` | 0.1174 | strands as far apart as possible; nothing known wrong with it |
| `origami_matched` | 0.0835 | what the paper model was built on; **the argument that chose it is wrong — see `known_problems` in the file** |

`max-clearance.knot.json` and `origami-matched.knot.json` are the same two
shapes in the editor's scene format: open
https://www.withoutlossofgenerality.com/knot-and-link-editor/ and import.

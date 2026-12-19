# Tetrahedrally symmetric Borromean-triple link — revised draft

## Files
- `main.tex`: revised, four-page paper (bibliography embedded, no BibTeX needed)
- `main.pdf`: compiled paper
- `figures/*.pdf`: vector figures, created from the supplied integer coordinates
- `link.json`: the 24 vertices used for every geometric link figure
- `verify.py`: independent exact-arithmetic check of the symmetry-generating coordinate rules, disjointness, 18-crossing projection, and Reidemeister move certificate
- `build_figures.py`: regenerates the figures (requires NumPy and Matplotlib)
- `refs.bib`: optional BibTeX versions of the three cited sources
- `EDITORIAL_NOTES.md`: brief explanation of changes and verification limits

## Reproduce
From this directory:

```bash
python verify.py
pdflatex main.tex
pdflatex main.tex
```

Optional figure regeneration:

```bash
python build_figures.py
```

The final six-crossing Gauss words are recorded in the manuscript and verified in the script. The illustrations use gaps at under-crossings; all geometry is projected from `link.json`.

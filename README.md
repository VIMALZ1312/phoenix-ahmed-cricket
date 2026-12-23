# Phoenix and Ahmed cricket dashboard

Static site, deployed to GitHub Pages.

## Data
`data/matches.txt` holds the raw per-match records (one line per match, pipe-delimited; format described in `data/build.py`). `data/build.py` rebuilds the dashboard datasets from it. Newer matches are appended on each refresh.

# Refreshing the dashboard (runbook)

Goal: pull new matches from iB Cricket (needs the signed-in Claude desktop browser), rebuild the datasets, push to GitHub (Pages redeploys), and update the Claude dashboard.

1. Browser pane -> https://profile.ib.cricket/matches-played (already signed in; if you see a sign-in page, stop and tell the user).
   Wait ~10 s, build `window.__P2` (see top of `data/pull.js`), paste `data/pull.js`, run `window.__pull(window.__P2)`.
   The newest ~10 matches are loaded; that is enough for a daily run. If the oldest loaded line is newer than the newest stored line, scroll to load more and rerun.
   Save the returned lines to `new_lines.txt`.
2. Open the newest match: take its matchId from the model (`window.__P2.matchIds[0]`) and go to
   `https://profile.ib.cricket/profile/match-details/<matchId>?matchDetailsTabs=3`, wait ~10 s, run `data/latest.js`; save the JSON text to `latest_rows.json`.
3. Clone/pull the repo (VIMALZ1312/phoenix-ahmed-cricket) and run `python3 data/update.py new_lines.txt latest_rows.json` from the repo root.
   It merges the new matches into `data/matches.txt`, rebuilds `data/out/*.json` and rewrites the embedded data in `index.html`.
4. Commit and push to `main` (the Pages workflow publishes https://vimalz1312.github.io/phoenix-ahmed-cricket/).
5. Update the Claude dashboard artifact (slug 46a0ba43-e236-4d9a-a048-0fa141636d72): upload each `data/out/*.json` and `data/latest.json` with upload_asset, point each `datasets/<id>` doc source.url at the new blob (db_write merge, pass ifVersion from db_get), then re-publish `files/index.html` only if the page itself changed.

Notes: never type the user's password; if a sign-in is needed, stop. Timestamps come from the site as-is (the site's list shows them in a slightly different clock than the match card).

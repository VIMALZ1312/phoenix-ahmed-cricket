#!/usr/bin/env python3
"""Merge newly pulled matches, rebuild every dataset, and refresh the standalone page.

Run from the repo root:
    python3 data/update.py new_lines.txt [latest_rows.json]

new_lines.txt   lines from data/pull.js (one per match; duplicates are ignored)
latest_rows.json  optional output of data/latest.js for the newest match -> data/latest.json
"""
import json, os, re, subprocess, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(root)
RAW = 'data/matches.txt'

def key(line):
    f = line.split('|')
    return (f[1], f[0])           # start time + title number

have = {key(l): l for l in open(RAW).read().split('\n') if l}
added = []
if len(sys.argv) > 1:
    for l in open(sys.argv[1]).read().split('\n'):
        l = l.strip()
        if l and l.count('|') == 11:
            k = key(l)
            if k not in have:
                have[k] = l; added.append(l)
            elif have[k] != l:
                have[k] = l            # same match re-pulled with final numbers
lines = [have[k] for k in sorted(have)]
open(RAW, 'w').write('\n'.join(lines) + '\n')
print('matches stored:', len(lines), '| new:', len(added))

os.makedirs('data/out', exist_ok=True)
subprocess.run([sys.executable, 'data/build.py'], check=True)

if len(sys.argv) > 2:
    rows = json.load(open(sys.argv[2]))
    assert rows and rows[0].get('kind') == 'info'
    json.dump(rows, open('data/latest.json', 'w'))
data = {k: json.load(open(f'data/out/{k}.json')) for k in ['stats', 'form', 'top', 'wickets', 'topscores']}
data['latest'] = json.load(open('data/latest.json'))

s = open('index.html').read()
i = s.index('window.__DATA='); e = s.index('\n', i)
s = s[:i] + 'window.__DATA=' + json.dumps(data, separators=(',', ':')) + ';' + s[e:]
# "snapshot up to <date>" line
from datetime import datetime, timedelta
last = (datetime.strptime(max(l.split('|')[1] for l in lines), '%Y-%m-%d %H:%M') - timedelta(hours=5)).strftime('%Y-%m-%d')   # site clock -> New York, same as build.py
m = re.search(r'snapshot of the matches up to [^.]*\.', s)
if m:
    from datetime import datetime
    d = datetime.strptime(last, '%Y-%m-%d')
    s = s.replace(m.group(0), 'snapshot of the matches up to %d %s %d.' % (d.day, d.strftime('%b'), d.year))
open('index.html', 'w').write(s)
print('index.html refreshed; latest match start', last)

#!/usr/bin/env python3
"""Add farm fields (family, farm job, family food) to creatures in src/data.js. Read-only inputs from the staged game data."""
import json
U = '/mnt/user-data/uploads/summon_game/data/'
fam = json.load(open(U + 'families.json'))
t1 = {c['id']: c for c in json.load(open(U + 'lines_tier1.json'))}
p = '/home/claude/proto/src/data.js'
s = open(p).read(); data = json.loads(s[s.index('{'):s.rindex('}') + 1])
n = 0
for k, c in data['creatures'].items():
    src = t1.get(k)
    if src and src.get('family') in fam:
        f = fam[src['family']]; c['family'] = src['family']; c['job'] = f['job']; c['food'] = f['food']; c['category'] = f['category']; n += 1
open(p, 'w').write('export const DATA = ' + json.dumps(data, separators=(',', ':')) + ';\n')
print('family fields added to', n, 'creatures')

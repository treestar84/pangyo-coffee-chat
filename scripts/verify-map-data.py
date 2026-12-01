#!/usr/bin/env python3
"""Verify public download checksums and the consistency of the web mesh table."""
from pathlib import Path
import gzip,hashlib,json,re
d=Path(__file__).resolve().parents[1]/'public/city/map-data'
manifest=json.loads((d/'manifest.json').read_bytes())
with gzip.open(d/'osm-projected-base.json.gz','rt') as f:
 source=json.load(f)
assert len(source['features'])==14630 and len(source['points'])==3220
assert source['origin_utm']==manifest['origin_utm']
with gzip.open(d/'display-buildings.json.gz','rt') as f:
 buildings=json.load(f)['buildings']
assert len({x['id'] for x in buildings})==6818
for row in manifest['data']+manifest['runtimeMeshFiles']:
 p=d/row['file']
 with p.open('rb') as f: assert hashlib.file_digest(f,'sha256').hexdigest()==row['sha256'],p.name
 if 'bytes' in row: assert p.stat().st_size==row['bytes'],p.name
 if 'vertices' in row:
  nBytes=0
  with gzip.open(p,'rb') as f:
   while block:=f.read(1<<20):nBytes+=len(block)
  assert nBytes==row['vertices']*32+row['indices']*4,p.name
groups={}
for row in manifest['data']:
 name=row['file']; match=re.fullmatch(r'objects-(.+)-\d+\.jsonl\.gz',name)
 if match:
  with gzip.open(d/name,'rb') as f: groups[match.group(1)]=groups.get(match.group(1),0)+sum(1 for _ in f)
assert groups==json.loads((d/'object-export-summary.json').read_bytes())['records'],groups
print('Map hashes, feature counts, object shards and all web mesh byte layouts verified:',groups)

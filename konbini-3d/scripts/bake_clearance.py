"""Derive road clearance from the existing GSI bake. Run with Shapely 2.2.0.
Never overwrite the GSI data. Building indices are stable, including skipped footprints.
"""
from pathlib import Path
import json
from shapely.geometry import LineString,Polygon
from shapely.ops import unary_union

def points(row):
 return [(x/10,z/10) for x,z in zip(row[2::2],row[3::2])]

def parts(g):
 if g.geom_type=='Polygon' and not g.is_empty:
  yield g
 elif hasattr(g,'geoms'):
  for p in g.geoms:yield from parts(p)

def build(data):
 # Width classes are illustrative. Keep a 10 cm tolerance at the painted edge.
 right_of_way=unary_union([LineString(points(r)).buffer(max(1.45,r[0]/20-.1),quad_segs=3)
                           for r in data['r']])
 patch={}
 for i,row in enumerate(data['b']):
  poly=Polygon(points(row)).buffer(0)
  if not right_of_way.intersects(poly):continue
  shape=poly.difference(right_of_way)
  if poly.area-shape.area<.02:continue
  rings=[]
  for part in sorted(parts(shape),key=lambda g:-g.area):
   if part.area<4:continue
   simple=part.simplify(.055,preserve_topology=True)
   assert not simple.interiors,('enclosed street',i)
   ring=[round(c*10) for p in list(simple.exterior.coords)[:-1] for c in p]
   if len(ring)>=6:rings.append(ring)
  patch[str(i)]=rings
 return patch

if __name__=='__main__':
 raw=json.loads(Path('assets/map/mihara_1km.json').read_text('utf8'))
 result=build(raw)
 path=Path('assets/avenue/clearance.json')
 path.write_text(json.dumps(result,separators=(',',':')),'utf8')
 print(len(result),'changed',sum(not v for v in result.values()),'empty',
       sum(len(v)>1 for v in result.values()),'split',path.stat().st_size,'bytes')

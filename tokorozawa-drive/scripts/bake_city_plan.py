"""Bake a game production plan from CODH / GSI public data (see assets/CREDITS.md).
Run from konbini-3d with Python, Shapely 2.2 and the map baker dependencies.
The game needs no network GIS API. No household attributes are retained.
"""
import json, time, hashlib
from collections import defaultdict, Counter
from pathlib import Path
import shapely as sh
from shapely.geometry import Polygon, LineString, box
import bake_mihara_1km as g

SOURCE='https://geoshape.ex.nii.ac.jp/ka/topojson/2020/11/r2ka11208.topojson'
REVISION='fba32a503a9dacc7b4e0c669761b18b6063f856d7d417ce7cf7186a314e76735'
DEST=Path('assets/map/plan')
CITY=box(-2000,-2000,2000,2000)
CORE=box(-500,-500,500,500)
WIDTH={'19.5m以上':15,'13m-19.5m未満':12,'5.5m-13m未満':8,'3m-5.5m未満':5}
SCALE=4  # quarter metres in the play zone

def read(name):
    return json.loads(Path('assets/map',name+'.json').read_text('utf8'))

def polygons(obj):
    if not obj.is_empty:
        if obj.geom_type=='Polygon':
            yield obj
        elif hasattr(obj,'geoms'):
            for sub in obj.geoms:
                yield from polygons(sub)

def fetch(url):
    for n in range(3):
        try:
            return g.fetch_bytes(url)
        except OSError:
            if n==2: raise
            time.sleep(n+1)

def towns():
    raw=fetch(SOURCE)
    assert hashlib.sha256(raw).hexdigest()==REVISION, 'Review revised census geography before rebaking'
    data=json.loads(raw)
    assert 'transform' not in data
    def xy(lon,lat):
        return g.en_to_local((lon-g.LON0)*g.M_PER_LON,(lat-g.LAT0)*g.M_PER_LAT)
    arcs=[[xy(*p) for p in row] for row in data['arcs']]
    def ring(ids):
        line=[]
        for i in ids:
            arc=arcs[i] if i>=0 else arcs[~i][::-1]
            assert not line or line[-1]==arc[0]
            line.extend(arc[1:] if line else arc)
        assert line[0]==line[-1]
        return line
    groups=defaultdict(list)
    for row in data['objects']['town']['geometries']:
        assert row['type']=='Polygon'
        p=row['properties']
        rings=[ring(ids) for ids in row['arcs']]
        groups[p['KEY_CODE'],p['S_NAME']].append(Polygon(rings[0],rings[1:]).buffer(0))
    items=[(code,name,sh.union_all(geos)) for (code,name),geos in sorted(groups.items())]
    assert len(items)==len({c for c,_,_ in items})==165
    return items,data['bbox']

def coords(row,k):
    return [(x/k,z/k) for x,z in zip(row[::2],row[1::2])]

def local_corridors():
    # Match the game junction cleanups in js/road-network.js.
    for source,k in [('mihara_1km',10),('mihara_4km_roads',1)]:
        data=read(source)
        for row in data['r']:
            pts=coords(row[2:],k)
            if k==10:
                if row[2:4]==[550,186]:pts=pts[1:]
                if row[2:4]==[114,185] and row[6:7]==[745]:del pts[2]
                if row[2:4]==[4549,149] and row[4]==5100:pts=[pts[0],(510,15-10*55/129)]
            if len(pts)<2:continue
            # Leave the sidewalk clear on roads for which it is drawn.
            r=row[0]/(2*k)+(.95 if k==1 or not row[1] else 4.55)
            yield LineString(pts).buffer(r,quad_segs=3)
        for row in data['rail']:
            yield LineString(coords(row,k)).buffer(5.6,quad_segs=3)

def surroundings(shape,bbox):
    west,south,east,north=bbox
    a,b=g.latlon_to_tile(north,west,14)
    c,d=g.latlon_to_tile(south,east,14)
    todo=[]
    for x in range(a,c+1):
        for y in range(b,d+1):
            tile=Polygon([g.tile_xy_to_local_z(x,y,i,j,1,14) for i,j in ((0,0),(0,1),(1,1),(1,0))])
            if tile.intersects(shape):todo.append((x,y))
    print('city vector tiles',len(todo),flush=True)
    counts=Counter()
    sh.prepare(shape)
    for x,y in todo:
        url=f'https://cyberjapandata.gsi.go.jp/xyz/optimal_bvmap-v1/14/{x}/{y}.pbf'
        layers=g.decode_mvt(fetch(url))
        time.sleep(.18)
        for key in ('RdCL','RailCL','WA'):
            if key not in layers:continue
            extent,rows=layers[key]
            for gt,parts,props in rows:
                if key=='RdCL' and props.get('vt_rnkwidth') not in WIDTH:continue
                for part in parts:
                    if len(part)<(3 if key=='WA' else 2):continue
                    pts=[g.tile_xy_to_local_z(x,y,i,j,extent,14) for i,j in part]
                    if key=='WA':
                        obj=Polygon(pts).buffer(0)
                    else:
                        line=LineString(pts)
                        if CITY.contains(line):continue
                        if not shape.intersects(line):continue
                        line=line.difference(CITY)
                        radius=5.6 if key=='RailCL' else WIDTH[props['vt_rnkwidth']]/2+.95
                        obj=line.buffer(radius,quad_segs=2)
                    if not obj.is_empty and shape.intersects(obj):
                        counts[key]+=1
                        yield obj
    print('additional corridors and water',dict(counts),flush=True)

def pack(poly,scale):
    return [[round(a*scale) for pt in list(r.coords)[:-1] for a in pt]
            for r in [poly.exterior,*poly.interiors]]

def dump(name,payload):
    raw=json.dumps(payload,ensure_ascii=False,separators=(',',':'))
    path=DEST/(name+'.json')
    path.write_text(raw,'utf8')
    print(name,len(raw.encode('utf8')),flush=True)

def bake():
    items,bbox=towns()
    # Simplify each shared edge once so two towns cannot claim the same strip.
    shared=sh.coverage_simplify(sh.set_precision([x[2] for x in items],1),1.2)
    assert sh.coverage_is_valid(shared)
    items=[(code,name,geom) for (code,name,_),geom in zip(items,shared)]
    shape=sh.union_all(shared)
    print('towns',len(items),'area',round(shape.area/1e6,3),'bbox',bbox,flush=True)
    roads=list(local_corridors())
    # Keep an independent, slightly smaller protected strip. Precision reduction
    # and simplification can otherwise bring a point back onto the carriageway.
    protected=[p.buffer(-.65) for p in roads]
    checks=sh.STRtree(protected)
    routes=[*roads,*surroundings(shape,bbox)]
    index=sh.STRtree(routes)
    # Occupied areas in the existing detailed bake, including the shop and hospital.
    built=sh.STRtree([Polygon(coords(b[2:],10)).buffer(0) for b in read('mihara_1km')['b']]
                     +[box(-6,-5,6,5),box(266,-56,314,-8)])
    def road_conflicts(p):
        return [protected[i] for i in checks.query(p,predicate='intersects')
                if p.intersection(protected[i]).area>1e-7]
    zones=[];near=[];far=[];counts=Counter()
    for ti,(code,name,geom) in enumerate(items):
        ids=sorted(index.query(geom,predicate='intersects'))
        clear=sh.difference(geom,sh.union_all([routes[i] for i in ids]),grid_size=.05)
        # Never let the 4 km clipping edge erase the remote part of a town.
        pieces=[]
        for close,mask in [(True,clear.intersection(CITY)),(False,clear.difference(CITY))]:
            for part in polygons(mask):
                if part.area<180:continue
                # Discard narrow residual strips along split roads.
                if part.area<1500 and part.buffer(-2.25).is_empty:continue
                surface=part.simplify(.5 if close else 1.25,preserve_topology=True)
                precision=SCALE if close else 1
                surface=sh.intersection(surface,geom,grid_size=1/precision)
                for block in polygons(surface):
                    if block.area<180:continue
                    anchor=block.representative_point()
                    present=close and block.intersects(CORE) and len(built.query(block,predicate='intersects'))>0
                    status=0 if present else (1 if close else 2)
                    pieces.append((status,round(anchor.x,1),round(anchor.y,1),block))
        pieces.sort(key=lambda r:(-r[1],r[2],-r[3].area))
        totals=[0,0,0]
        for serial,(state,x,z,block) in enumerate(pieces,1):
            rows=near if state!=2 else far
            rows.append([ti,serial,state,*pack(block,SCALE if state!=2 else 1)])
            totals[state]+=1;counts[state]+=1
        largest=max(polygons(geom),key=lambda x:x.area)
        anchor=sh.maximum_inscribed_circle(largest,tolerance=2).coords[0]
        zones.append([code,name,round(anchor[0]),round(anchor[1]),totals,
                      [pack(p,1) for p in polygons(geom)]])
    assert all(sum(z[4]) for z in zones)
    for page,k in ((near,SCALE),(far,1)):
        polys=[Polygon(coords(r[3],k),[coords(h,k) for h in r[4:]]) for r in page]
        assert all(x.is_valid for x in polys)
        if page is near:
            for i,poly in enumerate(polys):
                if not road_conflicts(poly):continue
                cuts=[protected[j] for j in checks.query(poly,predicate='dwithin',distance=.75)]
                clipped=poly.difference(sh.union_all(cuts).buffer(.45,quad_segs=3))
                fixed=max(polygons(sh.set_precision(clipped,1/k)),key=lambda p:p.area)
                assert fixed.area>120 and fixed.is_valid
                page[i][3:]=pack(fixed,k)
                row=page[i]
                polys[i]=Polygon(coords(row[3],k),[coords(h,k) for h in row[4:]])
        # Rounding a split point on a slanted shared edge can make a sliver.
        # Only inset the cut around such a conflict; keep the block identifier.
        for attempt in range(5):
            tree=sh.STRtree(polys)
            overlaps=0
            for i,poly in enumerate(polys):
                conflicts=[polys[j] for j in tree.query(poly,predicate='intersects')
                           if j<i and poly.intersection(polys[j]).area>1e-7]
                if not conflicts:continue
                overlaps+=1
                clipped=poly.difference(sh.union_all(conflicts).buffer((1.6+attempt)/k,quad_segs=2))
                fixed=max(polygons(sh.set_precision(clipped,1/k)),key=lambda p:p.area)
                assert fixed.area>120 and fixed.is_valid
                rings=pack(fixed,k)
                page[i][3:]=rings
                polys[i]=Polygon(coords(rings[0],k),[coords(h,k) for h in rings[1:]])
            print('overlapping blocks',overlaps)
            if not overlaps:break
        assert overlaps==0
        if page is near:
            assert not any(road_conflicts(p) for p in polys)
    DEST.mkdir(parents=True,exist_ok=True)
    print('blocks',counts,flush=True)
    dump('city',dict(revision=1,scale=SCALE,areas=zones))
    dump('local',near);dump('outer',far)

if __name__=='__main__':bake()

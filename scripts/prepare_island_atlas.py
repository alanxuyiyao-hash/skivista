"""Build the island directory and local relief tiles from the project's resort catalogue."""
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen, Request
import json, math, tempfile, time
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/islands'
CACHE = Path(tempfile.gettempdir()) / 'skivista-terrarium-10'
DIM = 55
ZOOM = 10
OUT.mkdir(parents=True, exist_ok=True)
CACHE.mkdir(parents=True, exist_ok=True)
resorts = json.loads((ROOT/'data/resorts.json').read_text())['resorts']
records = json.loads((ROOT/'data/trails_lifts.json').read_text())
assert len({r['id'] for r in resorts}) == len(resorts)
trails = defaultdict(list)
for tr in records['trails']:
    if tr.get('name'): trails[tr['resort_id']].append([tr['name'], tr.get('difficulty_official')])
tiles = {}
jobs = []
def pix(lons,lats):
    size = 256*2**ZOOM
    return (lons+180)*size/360-.5, (1-np.arcsinh(np.tan(np.radians(lats)))/np.pi)*size/2-.5

def geographic_area(r):
    point=r.get('location') or {}
    lat,lon=point.get('lat'),point.get('lng')
    outdoor=r['type']!='indoor'
    coords=isinstance(lat,(int,float)) and isinstance(lon,(int,float)) and 18<=lat<=54 and 73<=lon<=135
    local_tracks=[]
    file=ROOT/('data/raw/osm_geometry/'+r['id']+'.json')
    osm=[]
    if outdoor and file.exists():
        for el in json.loads(file.read_text()).get('elements',[]):
            tags=el.get('tags',{})
            if el.get('type')=='way' and tags.get('piste:type')=='downhill' and tags.get('area') != 'yes' and len(el.get('geometry',[]))>=2:
                line=np.array([[v['lon'],v['lat']] for v in el['geometry']])
                if np.linalg.norm(line[0]-line[-1])<1e-5: continue
                osm.append(line)
    if osm:
        points=np.concatenate(osm)
        center=np.median(points,axis=0)
        if coords:
            within=[l for l in osm if math.hypot((l.mean(axis=0)[0]-lon)*80000,(l.mean(axis=0)[1]-lat)*111000)<5500]
            if within: osm=within;center=np.median(np.concatenate(osm),axis=0)
        lon,lat=center.tolist(); coords=True
    if not outdoor or not coords: return None,[]
    metersX=111195*math.cos(math.radians(lat)); metersY=111195
    radius=2400
    if osm:
        delta=(np.concatenate(osm)-[lon,lat])*[metersX,metersY]
        radius=float(np.clip(np.percentile(np.abs(delta),95)*1.38,1450,4100))
        for line in osm:
            xy=(line-[lon,lat])*[metersX/radius,-metersY/radius]
            simple=[xy[0]]
            for p in xy[1:-1]:
                if np.linalg.norm(p-simple[-1])>.018:simple.append(p)
            simple.append(xy[-1])
            local_tracks.append([[round(float(x),3),round(float(y),3)] for x,y in simple])
    lonGrid,latGrid=np.meshgrid(np.linspace(lon-radius/metersX,lon+radius/metersX,DIM),np.linspace(lat+radius/metersY,lat-radius/metersY,DIM))
    x,y=pix(lonGrid,latGrid)
    return (x,y,radius),local_tracks

for r in resorts:
    grid,lines=geographic_area(r)
    if grid is not None:
        x,y,_=grid
        for tx in range(int(x.min())//256,int(x.max()+1)//256+1):
            for ty in range(int(y.min())//256,int(y.max()+1)//256+1): tiles[tx,ty]=None
    jobs.append((r,grid,lines))
def load_tile(pair):
    x,y=pair
    f=CACHE/f'{x}-{y}.png'
    old=Path('/private/tmp/sv-terrain-tile-cache')/f'{ZOOM}-{x}-{y}.png'
    if not f.exists() and old.exists(): f=old
    for attempt in range(3):
        try:
            if not f.exists():
                url=f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{ZOOM}/{x}/{y}.png'
                with urlopen(Request(url,headers={'User-Agent':'SkiVista terrain atlas'}),timeout=12) as resp: data=resp.read()
                f.write_bytes(data)
            image=np.asarray(Image.open(f).convert('RGB'),dtype=np.float32)
            return pair,image[:,:,0]*256+image[:,:,1]+image[:,:,2]/256-32768
        except (OSError,ValueError):
            if attempt<2: time.sleep(.4*(attempt+1))
    return pair,None
print('Sampling',sum(grid is not None for _,grid,_ in jobs),'areas from',len(tiles),'tiles',flush=True)
with ThreadPoolExecutor(max_workers=12) as workers:
    for key,tile in workers.map(load_tile,tiles): tiles[key]=tile
index=[];blocks=[]
def sample(x,y):
    a,b=np.floor(x).astype(int),np.floor(y).astype(int)
    h=np.zeros(a.shape)
    for offx,offy,w in [(0,0,(1-(x-a))*(1-(y-b))),(1,0,(x-a)*(1-(y-b))),(0,1,(1-(x-a))*(y-b)),(1,1,(x-a)*(y-b))]:
        xs,ys=a+offx,b+offy
        for tx in np.unique(xs//256):
            for ty in np.unique(ys//256):
                mask=(xs//256==tx)&(ys//256==ty)
                if not mask.any():continue
                source=tiles[tx,ty]
                if source is None:return None
                h[mask]+=w[mask]*source[ys[mask]%256,xs[mask]%256]
    return h
for r,grid,lines in jobs:
    scale=r.get('scale') or {}
    record={'id':r['id'],'name':r['name_official'],'province':r.get('province') or '', 'city':r.get('city') or '', 'aliases':r.get('aliases') or [],'type':r.get('type'),'status':r.get('status'),'runs':scale.get('trails_count'),'drop':scale.get('vertical_m'),'summit':scale.get('summit_elev_m'),'trails':trails[r['id']]}
    if grid is not None:
        x,y,radius=grid;h=sample(x,y)
        if h is not None:
            lo=float(np.min(h));span=max(float(np.max(h))-lo,1)
            record['land']=[len(blocks),round(span),round(radius)]
            blocks.append(np.rint((h-lo)/span*255).astype(np.uint8).tobytes())
            if lines: record['paths']=lines
    index.append(record)
(OUT/'destinations.json').write_text(json.dumps({'dim':DIM,'places':index},ensure_ascii=False,separators=(',',':')))
(OUT/'relief.bin').write_bytes(b''.join(blocks))
print('Built',len(index),'destinations,',len(blocks),'sampled reliefs,',sum('paths'in r for r in index),'with mapped ski clearings',flush=True)

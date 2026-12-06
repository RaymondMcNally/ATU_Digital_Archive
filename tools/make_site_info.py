"""Cut the As Water Arrives town data down to one proposals site, in the borough grid.

Run: python3 tools/make_site_info.py <As-Water-Arrives repo> <site id> <centre x> <centre z> <radius m> <out json> [ground radius m]
e.g. python3 tools/make_site_info.py ../As-Water-Arrives sligo-docks 1665 -2585 300 models/info/sligo-docks.json 400

Borough grid (as the proposals page): x = ITM E - 567100.1, y = m OD, z = -(ITM N - 833788.2).
Keeps: sewers (pipes downstream, manholes, outfalls, weirs), water mains, electricity (lines, substations, distribution
boxes, transformers, poles), buildings with their public fields, NIAH records and planning applications, and the 2 m
ground model for the sea-level slider. Sources and licences are carried in "sources".
"""
import sys, json, math, struct
import numpy as np
from pyproj import Transformer
from shapely.geometry import shape, Polygon, Point, LineString
AWA, SITE, CX, CZ, R, OUT = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5]), sys.argv[6]
RG = float(sys.argv[7]) if len(sys.argv) > 7 else R                # the ground grid can reach further (the sea-level slider)
E0, N0 = 567100.1, 833788.2
to_itm = Transformer.from_crs(4326, 2157, always_xy=True).transform
B = lambda E, N: (round(E - E0, 2), round(-(N - N0), 2))          # ITM -> borough x, z
inside = lambda x, z, m=0: (x - CX) ** 2 + (z - CZ) ** 2 <= (R + m) ** 2
load = lambda f: json.load(open(f'{AWA}/data/{f}'))
# ground model: 2 m grid of the borough square, row = N/2, col = E/2 (int16, cm)
dtm = np.fromfile(f'{AWA}/data/model/dtm2m.bin', dtype='<i2').reshape(2051, 2051)
def ground(x, z):
    i, j = int(round(x / 2)), int(round(-z / 2))
    return float(dtm[min(max(j, 0), 2050), min(max(i, 0), 2050)]) / 100

def clip_line(xy):                      # flat [E, N, E, N, ...] -> list of borough polylines kept inside the circle
    pts = [B(xy[i], xy[i + 1]) for i in range(0, len(xy), 2)]
    out, cur = [], []
    for p in pts:
        if inside(*p, 20): cur.append(p)
        else:
            if len(cur) > 1: out.append(cur)
            cur = []
    if len(cur) > 1: out.append(cur)
    return out

info = {"site": SITE, "centre": [CX, CZ], "radius": R, "sources": {}}
# ---------------------------------------------------------------- sewers
sw = load('sewer.json')
pipes = []
for p in sw['pipes']:
    for line in clip_line(p['c']): pipes.append({"c": [v for q in line for v in q], "f": p.get('f', 0)})
pts = lambda arr: [list(B(*q[:2])) for q in arr if inside(*B(*q[:2]))]
info['sewer'] = {"pipes": pipes, "manholes": pts(sw['manholes']), "outfalls": pts(sw['outfall']), "weirs": pts(sw['weir'])}
info['sources']['sewer'] = sw['source'] + '. ' + sw['note'] + ' A historic record, not a guide to where pipes are today (now Uisce Éireann).'
# ---------------------------------------------------------------- water mains
wm = load('watermains.json')
info['water'] = {"pipes": [{"c": [v for q in line for v in q]} for p in wm['pipes'] for line in clip_line(p['c'])]}
info['sources']['water'] = wm['source'] + '. A historic record, not a guide to where pipes are today (now Uisce Éireann).'
# ---------------------------------------------------------------- electricity
el = load('electric.json')
info['electric'] = {
    "lines": [{"v": l.get('v'), "u": l.get('u', 0), "c": [v for q in line for v in q]} for l in el['lines'] for line in clip_line(l['c'])],
    "subs": [{"name": s.get('name'), "v": s.get('v'), "p": list(B(*s['p']))} for s in el['subs'] if inside(*B(*s['p']))],
    "points": [[k, *B(E, N)] for k, E, N, *_ in el['points'] if inside(*B(E, N))],
    "kinds": el['kinds']}
info['sources']['electric'] = el['source']
# ---------------------------------------------------------------- buildings, with heritage and planning
bl = load('buildings.json')
KEEP = ['fn', 'u', 'z', 'kc', 'kn', 'h', 'h_est', 'fp', 'gr', 'fs', 'fl', 'dw', 'op', 'cf2', 'cf20', 'cf100', 'om', 'oh', 'nr', 'nc', 'nvr', 'nvc', 'uc', 'pz', 'nhr', 'rc']
niah = {int(n['b']): n for n in load('niah.json')['items'] if n.get('b') is not None}
apps = load('planning_water.json')['apps']
app_polys = []
for a in apps:
    try: app_polys.append((a, Polygon([(E, N) for E, N in a['rings'][0]]) if a.get('rings') else Point(*a['p']).buffer(8)))
    except Exception: pass
blds = []
for f in bl['features']:
    g = f['geometry']; polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
    rings = [[to_itm(lon, lat) for lon, lat in poly[0]] for poly in polys]
    c = Polygon(rings[0]).representative_point()
    x, z = B(c.x, c.y)
    if not inside(x, z): continue
    p = f['properties']; rec = {k: p.get(k) for k in KEEP if p.get(k) is not None}
    rec['r'] = [[v for E, N in r for v in B(E, N)] for r in rings]
    n = niah.get(f['id'])
    if n: rec['niah'] = {k: n.get(k) for k in ('reg', 'name', 'orig', 'use', 'from', 'to', 'rating', 'desc', 'url')}
    shp = Polygon(rings[0]).buffer(0)
    pl = [a for a, poly in app_polys if poly.intersects(shp)]
    if pl: rec['plan'] = [{k: a.get(k) for k in ('app', 'y', 'cat', 'o', 'd', 'url')} for a in sorted(pl, key=lambda a: -a['y'])[:8]]
    blds.append(rec)
info['buildings'] = blds
info['sources']['buildings'] = ('Building footprints and heights: Tailte Éireann (OSi) footprints with heights from the OPW lidar, via As Water Arrives / Sligo God\'s Eye; '
    'uses and addresses: GeoDirectory; water reach: morphological reconstruction on the 2 m ground model (an illustration, not a flood forecast); '
    'OPW coastal and river flood maps (CC BY 4.0); NIAH, buildingsofireland.ie (CC BY 4.0); Sligo County Council planning applications (CC BY 4.0).')
# ---------------------------------------------------------------- ground model for the sea-level slider (2 m, int16 cm, rows north to south)
x0, x1 = int((CX - RG) // 2), int((CX + RG) // 2) + 1
n0, n1 = int((-(CZ) - RG) // 2), int((-(CZ) + RG) // 2) + 1       # N - N0 = -z
sub = np.flipud(dtm[n0:n1, x0:x1])                                # row 0 = north
info['ground'] = {"file": SITE + '_ground.bin', "x0": x0 * 2, "z0": -(n1 - 1) * 2, "cell": 2, "w": int(sub.shape[1]), "h": int(sub.shape[0]),
                  "note": "int16 little-endian, centimetres OD, rows north to south starting at (x0, z0); cells are 2 m apart"}
sub.astype('<i2').tofile(OUT.rsplit('/', 1)[0] + '/' + info['ground']['file'])
for k in ('sewer', 'water'):
    for p in info[k]['pipes']:
        c = p['c']; p['y'] = [round(ground(c[i], c[i + 1]), 2) for i in range(0, len(c), 2)]
for l in info['electric']['lines']:
    c = l['c']; l['y'] = [round(ground(c[i], c[i + 1]), 2) for i in range(0, len(c), 2)]
for key in ('manholes', 'outfalls', 'weirs'): info['sewer'][key] = [[x, round(ground(x, z), 2), z] for x, z in info['sewer'][key]]
info['electric']['points'] = [[k, x, round(ground(x, z), 2), z] for k, x, z in info['electric']['points']]
for s in info['electric']['subs']: s['p'] = [s['p'][0], round(ground(*s['p']), 2), s['p'][1]]
json.dump(info, open(OUT, 'w'), separators=(',', ':'))
print(OUT, {k: (len(v['pipes']) if isinstance(v, dict) and 'pipes' in v else len(v) if isinstance(v, list) else '') for k, v in info.items() if k in ('sewer', 'water', 'buildings')},
      'electric lines', len(info['electric']['lines']), 'points', len(info['electric']['points']), 'subs', len(info['electric']['subs']),
      'niah', sum('niah' in b for b in blds), 'with planning', sum('plan' in b for b in blds))

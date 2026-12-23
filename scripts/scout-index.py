"""Build a private read-only regional map and place index. No contact, mailing, MLS or CRM fields.
Needs pmtiles, osmium and requests. Pass a region.pmtiles, matching .osm.pbf and NEW output path.
Only run manually. A failure leaves an unpublished partial build for diagnosis.
"""
import argparse
import datetime
import html
import json
from pathlib import Path
import re
import sqlite3
import time
import unicodedata
import osmium
import requests
from pmtiles.reader import Reader, MmapSource, all_tiles

NOTICE = 'https://ecity.springfieldmo.gov/website-use-policy'
SGF = 'https://services1.arcgis.com/aOss8CrQf3pARS5q/arcgis/rest/services/Address_Points/FeatureServer/0'
NIXA = 'https://gis.nixa.com:6443/arcgis/rest/services/Planning/Lots_Addresses/MapServer/0'
COUNTIES = 'https://gis.mo.gov/arcgis/rest/services/BaseMap/county_boundary/FeatureServer/0/query'
BOUNDS = (-94.65, 36.48, -91.50, 38.50)
# Request the complete boundaries of Scout's 30 original counties. The new
# street extent also intersects adjacent counties with no coverage summaries.
COUNTY_QUERY = (-94.65, 36.48, -91.9, 38.05)
http = requests.Session()
http.headers['User-Agent'] = 'RussRealtyScout/1.0 local-map-index (russrealty417.com)'
def read(url, params=None):
    for attempt in range(3):
        try:
            res = http.get(url, params=params, timeout=38)
            if res.status_code == 429:
                raise RuntimeError("Rate limit reached. Stop this build and try later.")
            res.raise_for_status()
            if params is None:
                return res.content.decode('utf-8')
            result = res.json()
            if 'error' in result:
                raise RuntimeError(result['error'])
            return result
        except requests.RequestException:
            if attempt == 2:
                raise
            time.sleep(2**(attempt+1))

def city_notice():
    # Preserve the City's required notice verbatim, with HTML links converted to plain text.
    data = ' '.join(html.unescape(re.sub(r'<[^>]*>', '', read(NOTICE))).split())
    text = re.search(r'This site provides data that has been modified.*?at one.s own risk\.', data)
    if not text or not 220 < len(text[0]) < 750 or 'springfieldmo.gov' not in text[0]:
        raise RuntimeError('Review the Springfield open data terms before importing.')
    return text[0]

def clean(s):
    return ' '.join(str(s or '').split())[:134]
def norm(s):
    return ' '.join(re.findall(r'[a-z0-9]+', unicodedata.normalize('NFKD', s.lower())))
def insert(db, source, label, x, y, rank):
    label = clean(label)
    key = norm(label)
    if len(key) < 2 or not BOUNDS[0] <= x <= BOUNDS[2] or not BOUNDS[1] <= y <= BOUNDS[3]:
        return
    db.execute('INSERT OR IGNORE INTO place VALUES(?,?,?,?,?,?)',
               (source, key, label, round(x,6), round(y,6), rank))

def city_points(db, src, url, limit):
    fields = 'OBJECTID,FullAdd' if src=='Springfield' else 'OBJECTID,FULL_ADDRE,POSTAL_COM,ZIP'
    expected=read(url+'/query', dict(f='json', where='1=1',returnCountOnly='true'))['count']
    assert 0 < expected <= 250000
    last=seen=0
    # Keyset pages prevent changes in row order from omitting or duplicating other streets.
    while seen <= expected+limit:
        time.sleep(0.42)
        data = read(url+'/query', dict(f='json',where=f'OBJECTID>{last}',orderByFields='OBJECTID ASC',
            returnGeometry='true',outFields=fields,outSR=4326,resultRecordCount=limit,geometryPrecision=6))
        rows=data['features']
        if not rows: break
        for row in rows:
            props = row['attributes']
            oid=props['OBJECTID']
            if oid <= last: raise RuntimeError('Unexpected address order')
            last=oid
            seen+=1
            geo=row.get('geometry') or {}
            if not geo.get('x') or not geo.get('y'): continue
            if src=='Springfield':
                label = clean(props.get('FullAdd'))
            else:
                road = clean(props.get('FULL_ADDRE')).title()
                if not road: continue
                city = clean(props.get('POSTAL_COM')).title()
                label = road + (', '+city if city else '') + ' MO ' + clean(props.get('ZIP'))
            if label and re.search(r'\d',label):
                insert(db, src, label, geo['x'],geo['y'],1)
        if seen % 10000 < limit:
            print(src, seen, flush=True)
            db.commit()
        if not data.get('exceededTransferLimit') and len(rows)<limit: break
    if seen != expected: raise RuntimeError(f'Address coverage changed, review {src}: {seen}/{expected}')
    db.commit()
    print(src, seen, 'records checked',flush=True)

def osm(db,path):
    places = {'town','city','village','hamlet'}
    filt = osmium.filter.KeyFilter('place','addr:housenumber','highway')
    for obj in osmium.FileProcessor(str(path)).with_locations().with_filter(filt):
        tags=obj.tags
        if obj.is_relation():continue
        place=tags.get('place'); name=tags.get('name')
        if place in places and name and obj.is_node():
            label=clean(name)+', MO'
            rank=0
        elif tags.get('addr:street') and tags.get('addr:housenumber'):
            label=tags['addr:housenumber']+' '+tags['addr:street'] + (', '+tags['addr:city'] if tags.get('addr:city') else '')+' MO'
            rank=2
        elif obj.is_way() and name and tags.get('highway') in ('residential','primary','secondary','tertiary','unclassified','trunk'):
            label=clean(name)
            rank=3
        else: continue
        if obj.is_node():
            if not obj.location.valid():continue
            x,y=obj.location.lon,obj.location.lat
        else:
            coords=[(n.lon,n.lat) for n in obj.nodes if n.location.valid()]
            if not coords:continue
            if rank==3:
                x,y=coords[len(coords)//2]
            else:
                x,y=[sum(v)/len(coords) for v in zip(*coords)]
        insert(db,'OpenStreetMap',label,x,y,rank)
    db.commit()

def local_bounds(db, data):
    """Attach county boundaries and an index of known address points only."""
    if data.get('exceededTransferLimit') or len(data['features']) != 30:
        raise RuntimeError("Missing Missouri counties")
    db.execute('CREATE TABLE county(name TEXT PRIMARY KEY, shape TEXT)')
    for row in data['features']:
        name = row['properties']['COUNTYNAME']
        shape = row['geometry']
        if not re.fullmatch(r'[A-Za-z .-]{2,40}', name) or shape['type'] not in ('Polygon','MultiPolygon'):
            raise RuntimeError("Unexpected county record")
        db.execute("INSERT INTO county VALUES (?,?)", (name, json.dumps(shape,separators=(',',':'))))
    db.execute("CREATE INDEX address_x ON place(x,y) WHERE rank IN (1,2)")
    db.commit()

def main(args):
    if args.out.exists(): raise SystemExit('Choose a new, empty path for the index.')
    previous = (sqlite3.connect(args.from_index.resolve().as_uri() + '?mode=ro', uri=True)
                if args.from_index else None)
    notice = (previous.execute("SELECT v FROM info WHERE k='springfield'").fetchone()[0]
              if previous else city_notice())
    with args.tiles.open('rb') as stream:
        source=MmapSource(stream)
        meta=Reader(source).metadata()
        assert Reader(source).header()['tile_compression'].name=='GZIP'
        db=sqlite3.connect(args.out)
        db.executescript('''
            CREATE TABLE tile(z INTEGER,x INTEGER,y INTEGER,body BLOB,PRIMARY KEY(z,x,y)) WITHOUT ROWID;
            CREATE TABLE info(k TEXT PRIMARY KEY,v TEXT);
            CREATE TABLE place(source TEXT,k TEXT,label TEXT,x REAL,y REAL,rank INTEGER);
            CREATE UNIQUE INDEX places ON place(source,k,round(x,4),round(y,4));
        ''')
        db.executemany('INSERT INTO info VALUES (?,?)', [
            ('springfield',notice),('indexDate',datetime.date.today().isoformat()),
            ('streets',meta['planetiler:osm:osmosisreplicationtime'][:10])])
        db.executemany('INSERT INTO tile VALUES (?,?,?,?)',
                       ((*xyz,blob) for xyz,blob in all_tiles(source)))
        db.commit()
    print('Tiles',db.execute('SELECT count(*) FROM tile').fetchone(),flush=True)
    if previous:
        # Reuse these two city imports with their own attribution. Changing the
        # street tiles shouldn't silently replace the approved county list.
        db.executemany('INSERT INTO place VALUES(?,?,?,?,?,?)', previous.execute(
            "SELECT * FROM place WHERE rank=1 AND source IN ('Nixa','Springfield')"))
        if db.execute('SELECT count(DISTINCT source) FROM place').fetchone()[0] != 2:
            raise ValueError('Missing city coverage')
    else:
        city_points(db,'Nixa',NIXA,1000)
        city_points(db,'Springfield',SGF,2000)
    osm(db,args.osm)
    if previous:
        data = {'features': [{'properties': {'COUNTYNAME': n}, 'geometry': json.loads(g)}
                             for n, g in previous.execute('SELECT name, shape FROM county')]}
        previous.close()
    else:
        data = read(COUNTIES, dict(f='geojson',where='1=1',outFields='COUNTYNAME',
        returnGeometry='true',outSR=4326,geometryType='esriGeometryEnvelope',
        geometry=','.join(map(str,COUNTY_QUERY)),inSR=4326,spatialRel='esriSpatialRelIntersects',geometryPrecision=6))
    local_bounds(db, data)
    db.executescript("""
        CREATE VIRTUAL TABLE search USING fts5(k,content='place',content_rowid='rowid',prefix='2 3');
        INSERT INTO search(search) VALUES('rebuild');
        INSERT INTO search(search) VALUES('optimize');
    """)
    db.commit()
    print(db.execute('select source, count(*) from place group by source').fetchall())
    assert db.execute('pragma quick_check').fetchone()==('ok',)
    db.close()

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--from-index', type=Path, help='Reuse validated city points, county shapes and attribution')
    for field in ('tiles','osm','out'): parser.add_argument(field,type=Path)
    main(parser.parse_args())

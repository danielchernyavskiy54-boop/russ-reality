"""Refresh the site's small public data snapshot from agency sources."""
import csv
import json
import os
import re
import sys
import tempfile
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from zoneinfo import ZoneInfo
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

NOW = datetime.now(ZoneInfo("America/Chicago"))
TODAY = NOW.date().isoformat()
URLS = {
    "fhfa": "https://www.fhfa.gov/hpi/download/quarterly_datasets/hpi_at_metro.csv",
    "census": "https://www2.census.gov/programs-surveys/acs/summary_file/2024/table-based-SF/data/5YRData/acsdt5y2024-b25077.dat",
    "hud": "https://data.hud.gov/Housing_Counselor/search?AgencyName=&City=Springfield&State=MO",
    "fed": "https://www.federalreserve.gov/feeds/press_monetary.xml",
    "cfpb": "https://www.consumerfinance.gov/about-us/newsroom/feed/",
}

def trend(data):
    series = {}
    for row in csv.reader(data.splitlines()):
        if len(row) < 5 or row[:2] != ['Springfield, MO', '44180'] or row[4] == '-':
            continue
        year, q, index = int(row[2]), int(row[3]), float(row[4])
        if year <= NOW.year and 1 <= q <= 4 and 0 < index < 10000:
            series[year * 4 + q - 1] = index
    end = max(series)
    points = [series[i] for i in range(end-4,end+1)]
    return {"year":end//4,"quarter":end%4+1,"points":points,
            "annual": round((points[-1]/points[0]-1)*100,1)}

def counselor(data):
    offices = []
    for item in json.loads(data):
        if item['city'].lower() != 'springfield' or item['statecd'] != 'MO':
            continue
        phone = re.sub(r'\D','',item.get('phone1') or '')
        if len(phone)==10 and item.get('nme'):
            offices.append({'name':item['nme'].strip().title()[:110],
                            'phone':f'{phone[:3]}-{phone[3:6]}-{phone[6:]}'})
    if not offices:
        raise ValueError("HUD returned no Springfield offices")
    return {'offices':offices}

def read_news(key,data):
    host = urlsplit(URLS[key]).hostname
    match = r'FOMC statement' if key=='fed' else r'mortgage|home loan|homebuy|housing|appraisal'
    for item in ET.fromstring(data).findall('channel/item'):
        title = ' '.join(item.findtext('title','').split())
        link = item.findtext('link','').strip()
        if not re.search(match,title,re.I) or not link.startswith('https://'+host+'/'):
            continue
        date = parsedate_to_datetime(item.findtext('pubDate')).date()
        if date<=NOW.date():
            return {'title':title[:220], 'date':date.isoformat(), 'url':link}
    raise ValueError("No matching announcement")

def download(key):
    url = URLS[key]
    req = Request(url,headers={'User-Agent':'Mozilla/5.0 (compatible; RussRealtyPreview/1.0)'})
    with urlopen(req,timeout=24) as response:
        if key=='census':
            # ACS B25077. Stop at Springfield city, Missouri.
            for raw in response:
                if raw.startswith(b'1600000US2970000|'):
                    _,value,margin = raw.decode().strip().split('|')
                    if 0 < int(value) < 10_000_000 and 0 < int(margin) < int(value):
                        return {'median':int(value),'margin':int(margin),'period':'2020–2024'}
            raise ValueError("Missing Census estimate")
        data = response.read(12_000_000).decode('utf-8-sig')
        if key=='fhfa':
            return trend(data)
        if key=='hud':
            return counselor(data)
        return read_news(key,data)

def refresh(path):
    snapshot=json.loads(path.read_text()) if path.is_file() else {}
    failed=[]
    with ThreadPoolExecutor(4) as pool:
        jobs={}
        for key,url in URLS.items():
            current=snapshot.get(key,{})
            age=(NOW.date()-datetime.fromisoformat(current.get('checked','2000-01-01')).date()).days
            if current.get('source')!=url or age >= {'census':90,'fhfa':7,'hud':7}.get(key,1):
                jobs[key]=pool.submit(download,key)
        for key,job in jobs.items():
            try:
                update=job.result()
                snapshot[key]={'source':URLS[key],'checked':TODAY,**update}
            except Exception as e:
                failed.append(key)
                print(key, str(e),file=sys.stderr)
    if not set(URLS).issubset(snapshot):
        raise SystemExit("Incomplete initial snapshot")
    if jobs:
        with tempfile.NamedTemporaryFile(mode='w',dir=path.parent,delete=False) as f:
            json.dump(snapshot,f,ensure_ascii=False,indent=2,allow_nan=False)
            f.write('\n')
        os.replace(f.name,path)
    print('Updated',sorted(set(jobs)-set(failed)), 'Retained',failed)
    if failed:
        raise SystemExit(1)

if __name__=='__main__':
    refresh(Path(sys.argv[1]).resolve())

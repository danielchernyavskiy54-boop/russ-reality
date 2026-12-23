"""Refresh the site's small public data snapshot from agency sources."""
import argparse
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
from html import unescape
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

NOW = datetime.now(ZoneInfo("America/Chicago"))
TODAY = NOW.date().isoformat()
URLS = {
    "pmms": "https://www.freddiemac.com/pmms",
    "fhfa": "https://www.fhfa.gov/hpi/download/quarterly_datasets/hpi_at_metro.csv",
    "census": "https://www2.census.gov/programs-surveys/acs/summary_file/2024/table-based-SF/data/5YRData/acsdt5y2024-b25077.dat",
    "hud": "https://data.hud.gov/Housing_Counselor/search?AgencyName=&City=Springfield&State=MO",
    "fed": "https://www.federalreserve.gov/feeds/press_monetary.xml",
    "cfpb": "https://www.consumerfinance.gov/about-us/newsroom/feed/",
}

def mortgage_rates(data, today):
    """Only accept the dated pair in the weekly PMMS summary, never news or APR text."""
    text = " ".join(unescape(re.sub(r"<[^>]+>", " ", data)).split())
    match = re.search(
        r"U\.S\. weekly mortgage rate averages as of (\d{1,2}/\d{1,2}/\d{4}) "
        r"30-year Fixed-Rate Mortgage (\d{1,2}\.\d{1,3})% "
        r"15-year Fixed-Rate Mortgage (\d{1,2}\.\d{1,3})%",
        text, re.I,
    )
    if not match:
        raise ValueError("Missing weekly 30- and 15-year survey rates")
    published = datetime.strptime(match[1], "%m/%d/%Y").date()
    thirty, fifteen = float(match[2]), float(match[3])
    if not 0 <= (today - published).days <= 10 or not all(0 < rate < 30 for rate in (thirty, fifteen)):
        raise ValueError("Unexpected PMMS survey date or rate")
    return {"date": published.isoformat(), "thirty": thirty, "fifteen": fifteen}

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
        if key=='pmms':
            return mortgage_rates(data, NOW.date())
        if key=='fhfa':
            return trend(data)
        if key=='hud':
            return counselor(data)
        return read_news(key,data)

def save_snapshot(path, snapshot):
    with tempfile.NamedTemporaryFile(mode='w',dir=path.parent,delete=False) as f:
        json.dump(snapshot,f,ensure_ascii=False,indent=2,allow_nan=False)
        f.write('\n')
    os.replace(f.name,path)

def refresh(path, rates_only=False, review_market=None):
    snapshot=json.loads(path.read_text()) if path.is_file() else {}
    failed=[]
    with ThreadPoolExecutor(4) as pool:
        jobs={}
        for key,url in URLS.items():
            if rates_only and key != 'pmms':
                continue
            current=snapshot.get(key,{})
            age=(NOW.date()-datetime.fromisoformat(current.get('checked','2000-01-01')).date()).days
            if rates_only or current.get('source')!=url or age >= {'census':90,'fhfa':7,'hud':7}.get(key,1):
                jobs[key]=pool.submit(download,key)
        for key,job in jobs.items():
            try:
                update=job.result()
                if key == 'pmms' and update['date'] < snapshot.get(key, {}).get('date', ''):
                    raise ValueError('PMMS returned an older survey')
                snapshot[key]={'source':URLS[key],'checked':TODAY,**update}
            except Exception as e:
                failed.append(key)
                print(key, str(e),file=sys.stderr)
    if not (set(URLS) - {'pmms'}).issubset(snapshot):
        raise SystemExit("Incomplete initial snapshot")
    if set(jobs) - set(failed):
        save_snapshot(path, snapshot)
    # Only the public benchmark is shared with a configured private preview.
    # Never replace a newer report being tested or any of the other datasets.
    if review_market and review_market.is_file() and 'pmms' in snapshot:
        preview = json.loads(review_market.read_text())
        prior = preview.get('pmms', {})
        report = snapshot['pmms']
        if prior != report and prior.get('date', '') <= report['date']:
            preview['pmms'] = report
            save_snapshot(review_market, preview)
    print('Updated',sorted(set(jobs)-set(failed)), 'Retained',failed)
    if failed:
        raise SystemExit(1)

if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('market', type=Path)
    parser.add_argument('--rates-only', action='store_true', help='Force a rate check and skip the other sources')
    parser.add_argument('--review-market', type=Path, help='Also update just PMMS on the private preview')
    args = parser.parse_args()
    refresh(args.market.resolve(), args.rates_only, args.review_market.resolve() if args.review_market else None)

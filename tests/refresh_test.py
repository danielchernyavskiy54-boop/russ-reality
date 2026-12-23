"""Exercise the weekly mortgage snapshot without any live requests."""
import json
import tempfile
import unittest
from contextlib import redirect_stderr
from datetime import date
from io import StringIO
from pathlib import Path
from unittest.mock import patch

from scripts import refresh

DAY = date(2026, 12, 17)
HTML = """
  Ignore unrelated news and APR values of 9.95%.
  <h3>U.S. weekly mortgage rate averages as of 12/17/2026</h3>
  <div>30-year Fixed-Rate Mortgage</div><strong>7.15%</strong>
  <div>15-year Fixed-Rate Mortgage</div><strong>6.55%</strong>
"""
PAIR = {'date': '2026-12-17', 'thirty': 7.15, 'fifteen': 6.55}


class RateRefresh(unittest.TestCase):
    def test_reads_a_single_dated_pair(self):
        self.assertEqual(refresh.mortgage_rates(HTML, DAY), PAIR)
        for bad in ['7.15%', '6.55%', '30-year', '15-year', '12/17/2026']:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                refresh.mortgage_rates(HTML.replace(bad, ''), DAY)
        for bad in ['0.00%', '31.00%', '-2.00%', '7.15% APR']:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                refresh.mortgage_rates(HTML.replace('7.15%', bad), DAY)

    def test_rejects_future_or_stale_publications(self):
        for today in (date(2026, 12, 16), date(2026, 12, 28)):
            with self.subTest(day=today), self.assertRaises(ValueError):
                refresh.mortgage_rates(HTML, today)

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.market = Path(tmp.name) / 'public.json'
        self.preview = Path(tmp.name) / 'review.json'
        self.base = {key: {'source': url, 'checked': refresh.TODAY}
                     for key, url in refresh.URLS.items() if key != 'pmms'}
        self.market.write_text(json.dumps(self.base))
        self.preview.write_text(json.dumps({'test': True}))

    def test_normal_refresh_adds_first_report_and_obeys_daily_interval(self):
        with patch.object(refresh, 'download', return_value=PAIR) as request:
            refresh.refresh(self.market, review_market=self.preview)
            refresh.refresh(self.market, review_market=self.preview)
            request.assert_called_once_with('pmms')
        data = json.loads(self.market.read_text())
        report = data.pop('pmms')
        self.assertEqual(data, self.base)
        self.assertEqual(report, dict(PAIR, checked=refresh.TODAY, source=refresh.URLS['pmms']))
        self.assertEqual(json.loads(self.preview.read_text()), {'test': True, 'pmms': report})

    def test_previous_report_survives_failures_and_outdated_responses(self):
        original = dict(self.base, pmms=dict(PAIR, checked=refresh.TODAY, source=refresh.URLS['pmms']))
        self.market.write_text(json.dumps(original))
        for result in (TimeoutError(), ValueError('missing data'), dict(PAIR, date='2026-12-10')):
            with self.subTest(result=result), patch.object(refresh, 'download', side_effect=[result]), \
                    redirect_stderr(StringIO()), self.assertRaises(SystemExit):
                refresh.refresh(self.market, rates_only=True)
            self.assertEqual(json.loads(self.market.read_text()), original)

    def test_manual_refresh_only_fetches_pmms_and_keeps_newer_review_data(self):
        later = {'pmms': dict(PAIR, date='2026-12-24')}
        self.preview.write_text(json.dumps(later))
        with patch.object(refresh, 'download', return_value=PAIR) as request:
            refresh.refresh(self.market, rates_only=True, review_market=self.preview)
            request.assert_called_once_with('pmms')
        self.assertEqual(json.loads(self.preview.read_text()), later)
        self.assertEqual(json.loads(self.market.read_text())['pmms']['date'], PAIR['date'])

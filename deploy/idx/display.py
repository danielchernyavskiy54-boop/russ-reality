"""Prepare an inactive display configuration from the reviewed MLS Grid IDX rules.

Use pdftotext -layout on the official September 17, 2026 PDF. Re-review the
source and the extraction if it changes. Never write secrets into a web build.
"""
import argparse
import json
from pathlib import Path
import os
import re


def disclosures(text):
    lines = text.split('\n')

    def paragraph(start, end, first, last):
        value = ' '.join(' '.join(lines[start-1:end]).split()).strip('“”')
        if not value.startswith(first) or not value.endswith(last):
            raise ValueError('Review the new rules before updating the display')
        return value

    notice = paragraph(307, 311, 'Based on information', 'the information.')
    report = paragraph(389, 395, 'The Digital Millennium', ')].')
    details = paragraph(403, 413, 'The DMCA requires', 'your complaint.')
    notice = notice.replace('_____ (date and time MLS GRID Data was obtained)', '{obtainedAt}')
    report = re.sub(r'\[Insert e-mail address [^]]+\]', '{contactEmail}', report)
    if notice.count('{obtainedAt}') != 1 or report.count('{contactEmail}') != 1:
        raise ValueError('Unrecognized notice placeholders')
    return dict(asOfNotice=notice, dmcaParagraphs=[report, details])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ['rules', 'database', 'streets', 'root', 'output']:
        parser.add_argument('--'+name, type=Path, required=True)
    parser.add_argument('--email', required=True)
    parser.add_argument('--refresh-on-search', action='store_true')
    args = parser.parse_args()
    if not re.fullmatch(r'[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+', args.email):
        parser.error('Provide the designated copyright contact address')
    if args.output.parent.resolve() != (args.root / 'private').resolve() and any(
        p in ('current', 'dist', 'releases', 'public') for p in args.output.resolve().parts
    ):
        parser.error('Write the candidate outside web directories')
    content = disclosures(args.rules.read_text())
    if args.output.name == 'idx-site.json' or args.output.exists():
        parser.error('Write to a new private candidate file and review it before activation')
    if args.refresh_on_search:
        pointer = Path.home() / '.config/russ-idx-stage/storage-dir'
        if (Path(pointer.read_text().strip()) / 'idx.sqlite').resolve(strict=True) != args.database.resolve(strict=True):
            parser.error('The private writer must use the displayed database')
    content.update(enabled=True, refreshOnSearch=args.refresh_on_search,
                   database=str(args.database.resolve(strict=True)),
                   streets=str(args.streets.resolve(strict=True)),
                   publicRoot=str(args.root.absolute() / 'current'),
                   displayingBroker='The Agency Real Estate',
                   gridLogo='/assets/idx-grid.png', officialIcon='/assets/idx-somo.png',
                   dmcaContact=args.email)
    with open(args.output, 'x', encoding='utf-8', opener=lambda p, f: os.open(p, f, 0o600)) as out:
        json.dump(content, out, ensure_ascii=False)


if __name__ == '__main__':
    main()

#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${RUSS_ROOT:?Choose a dedicated release directory}"
test -s dist/index.html
test -s dist/assets/ozarks.webp
test -s dist/plan/index.html
test -s dist/buy/index.html
test -s dist/saved/index.html
test -s dist/sell/index.html
test -s dist/valuation/index.html
test -s dist/contact/index.html
test -s dist/financing/index.html
test -s dist/funding/index.html
test -s dist/insights/index.html
test -s dist/market.json
test -s dist/admin/index.html
test -s dist/privacy/index.html
test -s dist/terms/index.html
test -z "$(find dist -type l -print -quit)"
node scripts/check-index.mjs
umask 077
mkdir -p "$RUSS_ROOT/releases"
release=$(mktemp -d "$RUSS_ROOT/releases/$(date -u +%Y%m%dT%H%M%SZ)-XXXX")
cp -R dist/. "$release/"
# Preserve more recent data from the scheduled refresh when publishing a new build.
if test -s "$RUSS_ROOT/current/market.json"; then
  python3 - "$RUSS_ROOT/current/market.json" "$release/market.json" <<'PY'
from pathlib import Path
import json, sys
previous, path = map(Path, sys.argv[1:])
old, new = json.loads(previous.read_text()), json.loads(path.read_text())
for key, item in new.items():
    prior = old.get(key, {})
    if prior.get('source') == item['source'] and prior['checked'] > item['checked'] and prior.keys() == item.keys():
        new[key] = prior
path.write_text(json.dumps(new, ensure_ascii=False, indent=2) + '\n')
PY
fi
cd "$RUSS_ROOT"
if test -L current; then
  ln -sfn "$(readlink current)" previous
fi
ln -s "$release" ".current-$$"
mv -Tf ".current-$$" current
printf 'Serving %s\n' "$release"

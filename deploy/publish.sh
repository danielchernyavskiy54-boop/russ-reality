#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${RUSS_ROOT:?Choose a dedicated release directory}"
test -s dist/index.html
test -s dist/assets/ozarks.webp
test -s dist/plan/index.html
test -s dist/financing/index.html
test -z "$(find dist -type l -print -quit)"
umask 077
mkdir -p "$RUSS_ROOT/releases"
release=$(mktemp -d "$RUSS_ROOT/releases/$(date -u +%Y%m%dT%H%M%SZ)-XXXX")
cp -R dist/. "$release/"
cd "$RUSS_ROOT"
if test -L current; then
  ln -sfn "$(readlink current)" previous
fi
ln -s "$release" ".current-$$"
mv -Tf ".current-$$" current
printf 'Serving %s\n' "$release"

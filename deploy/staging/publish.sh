#!/usr/bin/env bash
# Builds and swaps only the isolated, read-only review copy.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
root="${STAGING_ROOT:?Choose the staging directory}"
[[ "$root" = /* && -f "$root/review.env" && ! -e "$root/office.sock" && ! -d "$root/private" ]]
node scripts/metadata.mjs --staging
site=.deployment/staging/site
test -z "$(find "$site" -type l -print -quit)"
test -z "$(find "$site" -iname 'office*' -print -quit)"
test ! -e "$site/admin"
test ! -e "$site/sitemap.xml"
grep -q 'Private review' "$site/index.html"
grep -q 'Test the form' "$site/contact/index.html"
if grep -qE '/api/(inquiries|office|preview)' "$site"/assets/*.js; then
  echo 'Refusing to publish a build with office access.' >&2
  exit 1
fi
mkdir -p "$root/releases"
release=$(mktemp -d "$root/releases/$(date -u +%Y%m%dT%H%M%SZ)-XXXX")
cp -R "$site/." "$release/"
cd "$root"
if test -L current; then
  ln -sfn "$(readlink current)" previous
fi
ln -s "$release" ".current-$$"
mv -Tf ".current-$$" current

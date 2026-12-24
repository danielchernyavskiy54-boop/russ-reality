#!/usr/bin/env bash
# Install just the private importer. No network access, credentials, units or schedules.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
: "${RUSS_ROOT:?Set the dedicated release directory}"
test -d "$RUSS_ROOT/office"
test -O "$RUSS_ROOT/office"
test ! -L "$RUSS_ROOT/office"
base="$RUSS_ROOT/office"
if test -e "$base/idx" && ! test -L "$base/idx"; then
  echo 'Expected a managed private writer release.' >&2
  exit 1
fi
bash -n deploy/idx/private-stage.sh
node --check server/idx.mjs
target=$(mktemp -d "$base/idx-release-XXXXXXXX")
install -d -m700 "$target/server" "$target/deploy/idx"
install -m600 server/idx.mjs server/idx-read.mjs server/idx-transport.mjs "$target/server/"
install -m700 deploy/idx/private-stage.sh "$target/deploy/idx/"
install -m600 deploy/idx/verify.mjs "$target/deploy/idx/"
node --input-type=module -e 'await import(process.argv[1])' "$target/server/idx.mjs"
ln -s "$target" "$base/.idx-$$"
mv -Tf "$base/.idx-$$" "$base/idx"
echo 'Installed the standalone IDX writer.'

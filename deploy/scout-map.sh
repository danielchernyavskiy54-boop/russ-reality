#!/usr/bin/env bash
# Install one version of the private regional map. Only the office can request map data.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
test -n "$RUSS_ROOT" && test -n "$1"
input=$(realpath "$1")
runtime=$(command -v node)
[[ $RUSS_ROOT =~ ^/[a-zA-Z0-9_./-]+$ && $runtime =~ ^/[a-zA-Z0-9_./-]+$ ]]
test "$RUSS_ROOT" = "$(systemctl --user show -p WorkingDirectory --value russ-realty-office.service)"
test "$(stat -c '%u:%a' "$RUSS_ROOT/private")" = "$(id -u):700"
test -S "$RUSS_ROOT/office.sock"
test -d "$RUSS_ROOT/office/server/scout-data"
test -s "$input/index.sqlite"
test -s "$input/drive/ozarks.osrm.mldgr"
test -s "$input/fonts/OFL.txt"
test -s "$input/drive/LICENSE.TXT"
# Known Linux x86_64 v26.10.0 binary, verified against the project release.
echo "d3ef33baf5a0d8193db33cef85bf4ca84f4a201debfe1be252e9c077a29b4018  $input/drive/node_osrm.node" | sha256sum --check -
unit=russ-realty-scout-map
units="$HOME/.config/systemd/user"
socket="$RUSS_ROOT/private/scout-map.sock"
test -d "$units"
for path in "$units/$unit.socket" "$units/$unit.service" "$socket"; do
  if test -e "$path" || test -L "$path"; then echo "Existing installation. Use the manual refresh instructions in SCOUT.md." >&2; exit 1; fi
done
dir=$(mktemp -d "$RUSS_ROOT/office/maps-XXXXXXXX")
install -d -m 700 "$dir/drive" "$dir/fonts" "$dir/units"
install -m 600 "$input/index.sqlite" "$dir/"
for layer in addresses.sqlite outlines.sqlite permits.json parcels.sqlite directory.sqlite \
  lots.sqlite streets.sqlite districts.sqlite region.sqlite flood.sqlite records.sqlite locator.sqlite; do
  if test -s "$input/$layer"; then install -m 600 "$input/$layer" "$dir/"; fi
done
install -m 600 "$input"/fonts/{0-255,256-511,8192-8447}.pbf "$dir/fonts/"
install -m 600 "$input"/drive/ozarks.osrm.* "$input/drive/node_osrm.node" "$dir/drive/"
cat node_modules/maplibre-gl/LICENSE.txt "$input/drive/LICENSE.TXT" "$input/fonts/OFL.txt" \
    node_modules/@turf/bbox-clip/LICENSE node_modules/@turf/boolean-point-in-polygon/LICENSE > "$dir/licenses.txt"
./node_modules/.bin/esbuild server/scout-worker.mjs --bundle --platform=node --target=node24 --format=esm --outfile="$dir/scout-worker.mjs"
"$runtime" --check "$dir/scout-worker.mjs"
"$runtime" --permission --allow-fs-read="$dir" --allow-addons --input-type=module - "$dir" <<'NODE'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
const dir=process.argv[2]
const db=new DatabaseSync(dir+'/index.sqlite',{readOnly:true})
assert.equal(db.prepare('PRAGMA quick_check').get().quick_check,'ok')
assert.ok(db.prepare('SELECT count(*) AS n FROM tile').get().n>10000)
assert.ok(db.prepare('SELECT count(*) AS n FROM place').get().n>100000)
db.close()
const {geography}=await import(dir+'/scout-worker.mjs')
const g=geography(dir)
assert.ok((await g.json({kind:'info'})).springfield.includes('Springfield'))
assert.equal((await g.json({kind:'nearby',point:[-93.29,37.21]})).county,'Greene')
assert.ok((await g.json({kind:'search',text:'Nixa'})).length)
assert.ok((await g.json({kind:'trip',points:[[-93.2974,37.0434],[-93.291,37.208]],loop:false})).miles>4)
g.close()
NODE
cat > "$dir/units/$unit.socket" <<EOF
[Unit]
Description=Russ Scout private map requests
[Socket]
ListenStream=$socket
SocketMode=0600
DirectoryMode=0700
RemoveOnStop=yes
[Install]
WantedBy=sockets.target
EOF
cat > "$dir/units/$unit.service" <<EOF
[Unit]
Description=Russ Scout area maps and directions
Requires=$unit.socket
After=$unit.socket
[Service]
WorkingDirectory=$dir
ExecStart=$runtime --permission --allow-fs-read=$dir --allow-addons $dir/scout-worker.mjs $dir
NoNewPrivileges=true
UMask=0077
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
MemoryMax=1200M
LimitCORE=0
Nice=5
EOF
systemd-analyze --user verify "$dir/units/$unit.socket" "$dir/units/$unit.service"
install -m 600 "$dir/units/$unit.socket" "$dir/units/$unit.service" "$units/"
systemctl --user daemon-reload
systemctl --user enable --now "$unit.socket"
test -S "$socket"
test "$(stat -c '%u:%a' "$socket")" = "$(id -u):600"
echo "Private map socket ready. Map files are in $dir."

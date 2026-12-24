#!/usr/bin/env bash
# Install the office and its alert sender. The independent IDX importer is never started here.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
: "${RUSS_ROOT:?Set the existing release directory}"
[[ $RUSS_ROOT =~ ^/[a-zA-Z0-9_./-]+$ ]]
test -s "$RUSS_ROOT/current/index.html"
test "$(systemctl --user show -p WorkingDirectory --value russ-realty-preview.service)" = "$RUSS_ROOT"
runtime=$(command -v node)
[[ $runtime =~ ^/[a-zA-Z0-9_./-]+$ ]]
"$runtime" --input-type=module -e 'import "node:sqlite"; if (+process.versions.node.split(".")[0] < 24) process.exit(1)'
if test -s "$RUSS_ROOT/private/idx-site.json"; then
  bash deploy/idx/install-writer.sh
fi
# Bundle just the server and its locked dependencies. Never publish it in dist/.
mkdir -p "$RUSS_ROOT"/{office/server,private}
target="$RUSS_ROOT/office/server"
stage=$(mktemp -d "$target/.build-XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
pnpm exec esbuild server/office.mjs server/notify.mjs --bundle --platform=node --target=node24 --format=esm \
  --banner:js="import{createRequire}from'node:module';const require=createRequire(import.meta.url);" --out-extension:.js=.mjs --outdir="$stage"
"$runtime" --input-type=module -e 'await import(process.argv[1])' "$stage/office.mjs"
"$runtime" --input-type=module -e 'await import(process.argv[1])' "$stage/notify.mjs"
install -d -m 700 "$target/scout-data"
install -m 600 server/scout-data/*.jpg "$target/scout-data/"
mv -f "$stage/notify.mjs" "$target/notify.mjs"
mv -f "$stage/office.mjs" "$target/office.mjs"
units="$HOME/.config/systemd/user"
mkdir -p "$units"
cat > "$units/russ-realty-office.service" <<EOF
[Unit]
Description=Russ office (private socket)
StartLimitIntervalSec=0
[Service]
WorkingDirectory=$RUSS_ROOT
ExecStart=$runtime $RUSS_ROOT/office/server/office.mjs
NoNewPrivileges=true
UMask=0077
RestrictAddressFamilies=AF_UNIX
Restart=on-failure
RestartSec=5
MemoryMax=320M
[Install]
WantedBy=default.target
EOF
cat > "$units/russ-realty-alerts.service" <<EOF
[Unit]
Description=Russ office alerts
After=russ-realty-office.service
StartLimitIntervalSec=0
[Service]
WorkingDirectory=$RUSS_ROOT
EnvironmentFile=-$RUSS_ROOT/private/alerts.env
ExecStart=$runtime $RUSS_ROOT/office/server/notify.mjs
NoNewPrivileges=true
UMask=0077
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
Restart=on-failure
RestartSec=5
MemoryMax=128M
[Install]
WantedBy=default.target
EOF
systemctl --user daemon-reload
systemctl --user enable russ-realty-office.service russ-realty-alerts.service
systemctl --user restart russ-realty-office.service
for i in {1..20}; do
  if curl -fs --unix-socket "$RUSS_ROOT/office.sock" http://localhost/api/preview -o /dev/null; then
    systemctl --user restart russ-realty-alerts.service
    printf 'Office available. Initial setup files in %s/private/\n' "$RUSS_ROOT"
    exit 0
  fi
  sleep 0.25
done
echo "Office did not start. Inspect the dedicated user service." >&2
exit 1

#!/usr/bin/env bash
# Install only the preview office. The independent IDX importer is never started here.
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
mkdir -p "$RUSS_ROOT"/{office/server,office/src,private}
install -m 600 server/office.mjs server/store.mjs "$RUSS_ROOT/office/server/"
install -m 600 src/data.ts "$RUSS_ROOT/office/src/"
install -m 600 package.json "$RUSS_ROOT/office/"
units="$HOME/.config/systemd/user"
mkdir -p "$units"
cat > "$units/russ-realty-office.service" <<EOF
[Unit]
Description=Russ office preview (private socket)
StartLimitIntervalSec=0
[Service]
WorkingDirectory=$RUSS_ROOT
ExecStart=$runtime $RUSS_ROOT/office/server/office.mjs
NoNewPrivileges=true
UMask=0077
RestrictAddressFamilies=AF_UNIX
Restart=on-failure
RestartSec=5
MemoryMax=180M
[Install]
WantedBy=default.target
EOF
systemctl --user daemon-reload
systemctl --user enable russ-realty-office.service
systemctl --user restart russ-realty-office.service
for i in {1..20}; do
  if curl -fs --unix-socket "$RUSS_ROOT/office.sock" http://localhost/api/preview -o /dev/null; then
    printf 'Office available. Private sign-in codes in %s/private/\n' "$RUSS_ROOT"
    exit 0
  fi
  sleep 0.25
done
echo "Office did not start. Inspect the dedicated user service." >&2
exit 1

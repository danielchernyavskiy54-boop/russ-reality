#!/usr/bin/env bash
# Optional. A private Unix socket starts a short-lived worker on an explicit photo check.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
: "${RUSS_ROOT:?Set the existing release directory}"
runtime=$(command -v node)
[[ $RUSS_ROOT =~ ^/[a-zA-Z0-9_./-]+$ && $runtime =~ ^/[a-zA-Z0-9_./-]+$ ]]
test "$RUSS_ROOT" = "$(systemctl --user show -p WorkingDirectory --value russ-realty-office.service)"
test "$(stat -c '%u:%a' "$RUSS_ROOT/private")" = "$(id -u):700"
test -S "$RUSS_ROOT/office.sock"
test -d "$RUSS_ROOT/office/server/scout-data"
grep -q 'handle /api/office/scout/review' "$RUSS_ROOT/Caddyfile"
test -S "$XDG_RUNTIME_DIR/russ-realty-scout-gemma.sock" || {
  echo "Install the private model worker with bash deploy/scout-gemma.sh first." >&2
  exit 1
}
"$runtime" "$RUSS_ROOT/office/server/scout-gemma.mjs" --check
units="$HOME/.config/systemd/user"
unit=russ-realty-scout-photo
target="$RUSS_ROOT/office/server"
socket="$RUSS_ROOT/private/scout-photo.sock"
if test -e "$socket" && ! systemctl --user is-active --quiet "$unit.socket"; then
  echo "Stop the manual photo helper before switching to on-demand review." >&2
  exit 1
fi
stage=$(mktemp -d "$target/.photo-XXXXXXXX")
trap 'rm -r -- "$stage"' EXIT
./node_modules/.bin/esbuild scripts/scout-photo.mjs --bundle --platform=node --target=node24 \
  --format=esm --outfile="$stage/scout-photo.mjs"
"$runtime" --check "$stage/scout-photo.mjs"
cat > "$stage/$unit.socket" <<EOF
[Unit]
Description=Russ Scout private photo requests
[Socket]
ListenStream=$socket
SocketMode=0600
DirectoryMode=0700
RemoveOnStop=yes
[Install]
WantedBy=sockets.target
EOF
cat > "$stage/$unit.service" <<EOF
[Unit]
Description=Russ Scout local photo review
Requires=$unit.socket
After=$unit.socket
[Service]
ExecStart=$runtime $target/scout-photo.mjs --socket
NoNewPrivileges=true
UMask=0077
RestrictAddressFamilies=AF_UNIX AF_INET
MemoryMax=160M
LimitCORE=0
EOF
systemd-analyze --user verify "$stage/$unit.socket" "$stage/$unit.service"
mv -T "$stage/scout-photo.mjs" "$target/scout-photo.mjs"
install -m 600 "$stage/$unit.socket" "$stage/$unit.service" "$units/"
systemctl --user daemon-reload
systemctl --user enable --now "$unit.socket"
test -S "$socket"
test "$(stat -c '%u:%a' "$socket")" = "$(id -u):600"
echo "Private photo requests are available. No model is loaded by this installer."

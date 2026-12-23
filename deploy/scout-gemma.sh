#!/usr/bin/env bash
# On-demand, private GPU worker. No model download, chat endpoint or timer.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
: "${RUSS_ROOT:?Set the existing release directory}"
runtime=$(command -v node)
[[ $RUSS_ROOT =~ ^/[a-zA-Z0-9_./-]+$ && $runtime =~ ^/[a-zA-Z0-9_./-]+$ ]]
test "$RUSS_ROOT" = "$(systemctl --user show -p WorkingDirectory --value russ-realty-office.service)"
test "$(stat -c '%u:%a' "$XDG_RUNTIME_DIR")" = "$(id -u):700"
test -x /usr/bin/nvidia-smi
test -x /usr/bin/pgrep
unit=russ-realty-scout-gemma
target="$RUSS_ROOT/office/server"
units="$HOME/.config/systemd/user"
stage=$(mktemp -d "$target/.gemma-XXXXXXXX")
trap 'rm -r -- "$stage"' EXIT
./node_modules/.bin/esbuild scripts/scout-gemma.mjs --bundle --platform=node --target=node24 \
  --format=esm --outfile="$stage/scout-gemma.mjs"
"$runtime" "$stage/scout-gemma.mjs" --check
cat > "$stage/$unit.socket" <<EOF
[Unit]
Description=Russ Scout private model requests
[Socket]
ListenStream=%t/$unit.sock
SocketMode=0600
RemoveOnStop=yes
[Install]
WantedBy=sockets.target
EOF
cat > "$stage/$unit.service" <<EOF
[Unit]
Description=Russ Scout local Gemma
Requires=$unit.socket
After=$unit.socket
[Service]
ExecStart=$runtime $target/scout-gemma.mjs
NoNewPrivileges=true
UMask=0077
RestrictAddressFamilies=AF_UNIX
MemoryMax=22G
MemorySwapMax=0
LimitCORE=0
Nice=5
CacheDirectory=$unit
CacheDirectoryMode=0700
Environment=XDG_CACHE_HOME=%C/$unit
EOF
systemd-analyze --user verify "$stage/$unit.socket" "$stage/$unit.service"
mv -T "$stage/scout-gemma.mjs" "$target/scout-gemma.mjs"
install -m 600 "$stage/$unit.socket" "$stage/$unit.service" "$units/"
systemctl --user daemon-reload
systemctl --user enable --now "$unit.socket"
test -S "$XDG_RUNTIME_DIR/$unit.sock"
test "$(stat -c '%u:%a' "$XDG_RUNTIME_DIR/$unit.sock")" = "$(id -u):600"
echo "Scout model socket ready. The first request loads Gemma."

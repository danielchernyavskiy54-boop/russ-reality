#!/usr/bin/env bash
# Run manually on the office host. The API key never appears in a URL, argv, or log.
set +x
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
runtime=$(command -v node)
root=$(systemctl --user show -p WorkingDirectory --value russ-realty-office.service)
[[ $root =~ ^/[a-zA-Z0-9_./-]+$ && $runtime =~ ^/[a-zA-Z0-9_./-]+$ ]]
[[ -z ${1:-} || ${1:-} == --verify ]]
test -S "$root/office.sock"
test "$(stat -c '%u:%a' "$root/private")" = "$(id -u):700"
target="$root/office/server"
state="$root/private/tracing"
unit=russ-realty-scout-trace
socket="$root/private/scout-trace.sock"
units="$HOME/.config/systemd/user"
test -d "$target"
work=$(mktemp -d "$target/.trace-XXXXXXXX")
trap 'rm -r -- "$work"' EXIT
./node_modules/.bin/esbuild scripts/scout-trace.mjs --bundle --platform=node --target=node24 --format=esm --outfile="$work/scout-trace.mjs"
"$runtime" --check "$work/scout-trace.mjs"
cat > "$work/$unit.socket" <<EOF
[Unit]
Description=Russ Scout private address lookup
[Socket]
ListenStream=$socket
SocketMode=0600
DirectoryMode=0700
RemoveOnStop=yes
[Install]
WantedBy=sockets.target
EOF
cat > "$work/$unit.service" <<EOF
[Unit]
Description=Russ Scout Tracerfy connector
Requires=$unit.socket
After=$unit.socket
[Service]
ExecStart=$runtime $target/scout-trace.mjs
WorkingDirectory=$state
LoadCredentialEncrypted=tracerfy:$state/key.cred
NoNewPrivileges=true
UMask=0077
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
MemoryMax=128M
LimitCORE=0
EOF
systemd-analyze --user verify "$work/$unit.socket" "$work/$unit.service"
if [[ ${1:-} == --verify ]]; then
  echo "Connector built. No key requested and no service installed."
  exit 0
fi
test -t 0 || { echo "Open an interactive terminal to enter the key privately." >&2; exit 1; }
if test -e "$socket" && ! systemctl --user is-active --quiet "$unit.socket"; then
  echo "The socket path is already in use. Check the existing connector." >&2
  exit 1
fi
echo "This enables manually approved prepaid address searches for both office accounts."
echo "Use the authorized office account. Turn off Tracerfy auto top-ups first."
IFS= read -r -s -p "Tracerfy API key (hidden). Leave blank to cancel. " secret
printf '\n'
[[ -n $secret ]] || exit 0
[[ $secret =~ ^[[:graph:]]{1,1024}$ ]] || { echo "Invalid key format." >&2; exit 1; }
printf '%s' "$secret" | systemd-creds encrypt --user --name=tracerfy - "$work/key.cred"
unset secret
install -d -m 700 "$state"
install -m 600 "$work/key.cred" "$state/key.next"
mv -Tf "$state/key.next" "$state/key.cred"
mv -Tf "$work/scout-trace.mjs" "$target/scout-trace.mjs"
install -m 600 "$work/$unit.socket" "$work/$unit.service" "$units/"
systemctl --user daemon-reload
systemctl --user stop "$unit.service"
systemctl --user enable --now "$unit.socket"
test "$(stat -c '%u:%a' "$socket")" = "$(id -u):600"
# Local check only. Listing recent batches never contacts Tracerfy.
curl -fsS --max-time 8 --unix-socket "$socket" -H 'Content-Type: application/json' --data '{"actor":"Danny","input":{"kind":"list"}}' http://localhost/trace |
  "$runtime" -e "if(!JSON.parse(require('fs').readFileSync(0)).connected)process.exit(1)"
echo "Connector available. Reopen Scout. The first approved batch checks pricing and credits."

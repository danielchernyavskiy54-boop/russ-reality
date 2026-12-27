#!/usr/bin/env bash
# Owner-run setup for one Google web client. No OAuth consent or message delivery here.
set +x
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
root=$(systemctl --user show -p WorkingDirectory --value russ-realty-office.service)
runtime=$(command -v node)
[[ $root =~ ^/[a-zA-Z0-9_./-]+$ && $runtime =~ ^/[a-zA-Z0-9_./-]+$ ]]
test -S "$root/office.sock"
test "$(stat -c '%u:%a' "$root/private")" = "$(id -u):700"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
case "$1" in
  calendar) name=calendar; entry=calendar-google; sock=calendar; title='Google Calendar' ;;
  partners) name=partner-mail; entry=partner-gmail; sock=mail; title='Partners Gmail' ;;
  *) exit 2 ;;
esac
shift
unit=russ-realty-$name
state="$root/private/$name"
exe="$root/office/server/$entry.mjs"
units="$HOME/.config/systemd/user"
pnpm exec esbuild "server/$entry.mjs" --bundle --platform=node --target=node24 --format=esm \
  --banner:js="import{createRequire}from'node:module';const require=createRequire(import.meta.url);" \
  --outfile="$work/$entry.mjs"
"$runtime" --input-type=module -e 'await import(process.argv[1])' "$work/$entry.mjs"
cat > "$work/$unit.socket" <<EOF
[Unit]
Description=Private $title socket
[Socket]
ListenStream=$state/$sock.sock
SocketMode=0600
DirectoryMode=0700
RemoveOnStop=yes
[Install]
WantedBy=sockets.target
EOF
cat > "$work/$unit.service" <<EOF
[Unit]
Description=On-demand $title relay
Requires=$unit.socket
After=$unit.socket
[Service]
WorkingDirectory=$state
ExecStart=$runtime $exe
LoadCredentialEncrypted=google:$state/google.cred
NoNewPrivileges=true
UMask=0077
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
MemoryMax=192M
LimitCORE=0
EOF
systemd-analyze --user verify "$work/$unit.socket" "$work/$unit.service"
if [[ "${1:-}" == --verify ]]; then
  echo 'Verified only. No credentials, services or Google data changed.'
  exit 0
fi
[[ "${1:-}" == --install && $# == 2 && -f "$2" ]] || {
  echo 'Use --verify or --install /absolute/path/to/oauth-web-client.json' >&2; exit 1
}
[[ ! -L "$state" ]]
install -d -m 700 "$state"
if test -e "$state/$sock.sock" && ! systemctl --user is-active --quiet "$unit.socket"; then
  echo 'Check the existing private socket before installation.' >&2; exit 1
fi
"$runtime" --input-type=module - "$2" "$state" "$work" "$sock" <<'JS'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {redirect} from './server/google-client.mjs'
const [file,dir,work,sock]=process.argv.slice(2)
const web=JSON.parse(readFileSync(file)).web
if(!/^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(web?.client_id) || !web.client_secret || !web.redirect_uris?.includes(redirect))
  throw Error('Use the Google web client registered for '+redirect)
const path=dir+'/settings.json'
const settings=existsSync(path)? JSON.parse(readFileSync(path)): {accounts:{Danny:'',Russ:''}}
settings.clientId=web.client_id
if(sock==='mail'){settings.allowSending=false;settings.postalAddress??=''}
writeFileSync(work+'/settings.json', JSON.stringify(settings,null,2)+'\n',{mode:0o600})
JS
systemd-creds encrypt --user --name=google "$2" "$work/google.cred"
install -m 600 "$work/google.cred" "$state/google.cred"
install -m 600 "$work/settings.json" "$state/settings.json"
install -m 600 "$work/$entry.mjs" "$exe"
install -m 600 "$work/$unit.service" "$work/$unit.socket" "$units/"
systemctl --user daemon-reload
systemctl --user stop "$unit.service"
systemctl --user enable --now "$unit.socket"
test "$(stat -c '%u:%a' "$state/$sock.sock")" = "$(id -u):600"
if [[ "$sock" == mail ]]; then
  echo "Sending is off. Configure approved addresses in $state/settings.json and reopen Partners."
else
  echo "Set approved accounts in $state/settings.json. Each person connects from the Calendar tab."
fi

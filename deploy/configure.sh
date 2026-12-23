#!/usr/bin/env bash
# Update an existing, dedicated Russ Realty preview service.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
: "${RUSS_ROOT:?Set the existing release directory}"
: "${CADDY_BIN:?Set the path to the host Caddy executable}"
[[ $RUSS_ROOT =~ ^/[a-zA-Z0-9_./-]+$ ]]
test -s "$RUSS_ROOT/current/market.json"
review_arg=
if [[ -n ${STAGING_ROOT:-} ]]; then
  [[ $STAGING_ROOT =~ ^/[a-zA-Z0-9_./-]+$ && -f "$STAGING_ROOT/review.env" && ! -S "$STAGING_ROOT/office.sock" ]]
  review_arg=" --review-market $STAGING_ROOT/current/market.json"
fi
test -f "$RUSS_ROOT/Caddyfile"
test -S "$RUSS_ROOT/office.sock"
test "$(systemctl --user show -p WorkingDirectory --value russ-realty-preview.service)" = "$RUSS_ROOT"
"$CADDY_BIN" validate --config "$PWD/deploy/Caddyfile" --adapter caddyfile
install -m 600 scripts/refresh.py "$RUSS_ROOT/refresh.py"
if ! cmp -s deploy/Caddyfile "$RUSS_ROOT/Caddyfile"; then
  cp -p "$RUSS_ROOT/Caddyfile" "$RUSS_ROOT/Caddyfile.previous"
  install -m 600 deploy/Caddyfile "$RUSS_ROOT/Caddyfile"
  if ! systemctl --user restart russ-realty-preview.service ||
     ! curl -fsS --retry 4 --retry-connrefused --max-time 5 http://127.0.0.1:18791/market.json -o /dev/null; then
    cp -p "$RUSS_ROOT/Caddyfile.previous" "$RUSS_ROOT/Caddyfile"
    systemctl --user restart russ-realty-preview.service
    exit 1
  fi
fi
units="$HOME/.config/systemd/user"
mkdir -p "$units"
cat > "$units/russ-realty-data.service" <<EOF
[Unit]
Description=Refresh public Springfield market and homebuyer information
[Service]
Type=oneshot
WorkingDirectory=$RUSS_ROOT
ExecStart=/usr/bin/python3 refresh.py current/market.json$review_arg
NoNewPrivileges=true
UMask=0077
TimeoutStartSec=120
EOF
cat > "$units/russ-realty-data.timer" <<EOF
[Unit]
Description=Check Russ Realty public data each morning
[Timer]
OnCalendar=*-*-* 07:10:00 America/Chicago
Persistent=true
[Install]
WantedBy=timers.target
EOF
systemctl --user daemon-reload
systemctl --user enable --now russ-realty-data.timer
systemctl --user start russ-realty-data.service
systemctl --user list-timers russ-realty-data.timer --no-pager

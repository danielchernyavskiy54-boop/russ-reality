#!/usr/bin/env bash
# Run one isolated job in the same user scope that encrypted the credential.
# Never accept a raw token, load a .env file or schedule background imports.
set -euo pipefail
umask 077
dir="$(cd -- "$(dirname -- "$0")" && pwd -P)"
credential="$HOME/.config/russ-idx-stage/mls-grid-token.cred"
data="$HOME/.local/share/russ-idx-stage/private"
if [[ $# -gt 1 || ! -f "$credential" || -L "$credential" ]]; then
    echo 'Expected a saved staging credential and at most one operation.' >&2
    exit 1
fi
operation="${1:---preflight}"
args=("$dir/../../server/idx.mjs")
options=()
case "$operation" in
    --preflight) args+=(--preflight) ;;
    --verify) args=("$dir/verify.mjs") ;;
    --initial|--delta|--rebuild)
        if [[ "${SOMO_IDX_APPROVED:-}" != yes ]]; then
            echo 'Confirm the approved import before running a sync.' >&2
            exit 1
        fi
        options+=(--setenv=SOMO_IDX_APPROVED=yes)
        if [[ "$operation" != --delta ]]; then args+=("$operation"); fi ;;
    *) echo 'Unknown staging operation.' >&2; exit 1 ;;
esac

# A fixed unit name prevents overlapping invocations. No token value enters
# the service arguments, output, environment or a plaintext setup file.
exec /usr/bin/systemd-run --user --wait --quiet --collect --pipe \
    --unit=russ-somo-private-once \
    --property=NoNewPrivileges=yes --property=LimitCORE=0 --property=UMask=0077 \
    --property=MemoryMax=512M --property=LoadCredentialEncrypted="mls-grid-token:$credential" \
    --setenv=IDX_PRIVATE_DIR="$data" "${options[@]}" \
    /usr/lib/chatgpt/resources/node "${args[@]}"

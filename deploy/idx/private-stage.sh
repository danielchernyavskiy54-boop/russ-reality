#!/usr/bin/env bash
# Run one isolated job in the same user scope that encrypted the credential.
# Never accept a raw token, load a .env file or schedule background imports.
set -euo pipefail
umask 077
dir="$(cd -- "$(dirname -- "$0")" && pwd -P)"
credential="$HOME/.config/russ-idx-stage/mls-grid-token.cred"
data="$HOME/.local/share/russ-idx-stage/private"
location="$HOME/.config/russ-idx-stage/storage-dir"
if [[ -e "$location" || -L "$location" ]]; then
    if [[ ! -f "$location" || -L "$location" || ! -O "$location" || "$(stat -c %a -- "$location")" != 600 ]]; then
        echo 'Expected an owner-only storage setting.' >&2
        exit 1
    fi
    data="$(<"$location")"
    # A missing data disk must never create a fresh store on the boot disk.
    if [[ "$data" != /* || "$data" == *$'\n'* || ! -s "$data/idx.sqlite" ]]; then
        echo 'Configured staging database unavailable.' >&2
        exit 1
    fi
fi
if [[ ! -f "$credential" || -L "$credential" ]]; then
    echo 'Expected a saved staging credential.' >&2
    exit 1
fi
operation="${1:---preflight}"
if [[ "$operation" == --photos ]]; then
    [[ $# = 2 && "$2" =~ ^[1-9][0-9]{0,4}$ && "$2" -le 40000 ]] || { echo 'Specify a positive photo count up to 40000.' >&2; exit 1; }
elif (( $# > 1 )) && [[ $# != 2 || ! "$2" =~ ^--(listings-only|all-photos|queue-photos)$ || ! "$operation" =~ ^--(initial|delta|rebuild)$ ]]; then
    echo 'Use one photo setting after --initial, --delta or --rebuild.' >&2
    exit 1
fi
args=("$dir/../../server/idx.mjs")
options=()
case "$operation" in
    --preflight) args+=(--preflight) ;;
    --verify) args=("$dir/verify.mjs") ;;
    --initial|--delta|--rebuild|--photos|--fill-details|--finish-photos)
        if [[ "${SOMO_IDX_APPROVED:-}" != yes ]]; then
            echo 'Confirm the approved import before running a sync.' >&2
            exit 1
        fi
        options+=(--setenv=SOMO_IDX_APPROVED=yes)
        if [[ "${SOMO_IDX_DATA_GRACE:-}" == yes ]]; then
            options+=(--setenv=SOMO_IDX_DATA_GRACE=yes)
        fi
        if [[ "${SOMO_IDX_SEPARATE_MEDIA:-}" == yes ]]; then
            options+=(--setenv=SOMO_IDX_SEPARATE_MEDIA=yes)
        fi
        media_host="$HOME/.config/russ-idx-stage/media-host"
        if [[ -e "$media_host" || -L "$media_host" ]]; then
            [[ -f "$media_host" && ! -L "$media_host" && -O "$media_host" && "$(stat -c %a -- "$media_host")" == 600 ]] || exit 1
            host="$(<"$media_host")"
            [[ "$host" =~ ^mlsgrid\.[a-f0-9]{32}\.r2\.cloudflarestorage\.com$ ]] || exit 1
            options+=("--setenv=SOMO_IDX_MEDIA_HOST=$host")
        fi
        if [[ -n "${SOMO_IDX_WINDOW_START:-}" || -n "${SOMO_IDX_WINDOW_END:-}" ]]; then
            options+=("--setenv=SOMO_IDX_WINDOW_START=${SOMO_IDX_WINDOW_START:-}"
                      "--setenv=SOMO_IDX_WINDOW_END=${SOMO_IDX_WINDOW_END:-}")
        fi
        args+=("$@") ;;
    *) echo 'Unknown staging operation.' >&2; exit 1 ;;
esac

# A fixed unit name prevents overlapping invocations. No token value enters
# the service arguments, output, environment or a plaintext setup file.
output=(--wait --pipe)
# A single long transfer must survive the launching terminal. Only aggregate
# batch results reach the journal. No timer, repeated launch or automatic restart.
if [[ "$operation" == --finish-photos ]]; then
    if /usr/bin/systemctl --user is-active --quiet russ-somo-private-once.service; then
        echo "A private transfer is already running."
        exit 0
    fi
    output=(--service-type=exec --property=StandardOutput=journal --property=StandardError=journal)
fi
exec /usr/bin/systemd-run --user --quiet --collect "${output[@]}" \
    --unit=russ-somo-private-once \
    --property=NoNewPrivileges=yes --property=LimitCORE=0 --property=UMask=0077 \
    --property=MemoryMax=512M --property=LoadCredentialEncrypted="mls-grid-token:$credential" \
    --setenv=IDX_PRIVATE_DIR="$data" "${options[@]}" \
    /usr/lib/chatgpt/resources/node "${args[@]}"

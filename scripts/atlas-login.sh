#!/usr/bin/env bash
# Dev-mode shortcut into Atlas. The local Atlas admin key expires, and atlas:key never overwrites an existing key file, so
# getting back in meant finding the data directory and a new file name by hand. This does it in one command, for the local
# demo only, and changes no security policy: it calls the same atlas:key issuer, which refuses outside local mode and caps
# the lifetime at 90 days, and a new key revokes the earlier key for the same person.
#   ./scripts/atlas-login.sh [--ttl-days N] [--data-dir DIR]
# The key goes to the key file (owner-readable only) and to the clipboard. It is never printed.
#   ATLAS_KEY_FILE (default ~/.highered/atlas-admin.key)   ATLAS_CLIPBOARD_CMD (default pbcopy, wl-copy or xclip)
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
KEY_FILE="${ATLAS_KEY_FILE:-$HOME/.highered/atlas-admin.key}"
DATA_DIR="$ROOT_DIR/.data/demo-suite"
TTL_DAYS=90

while [[ $# -gt 0 ]]; do
  case "$1" in
    --ttl-days) TTL_DAYS="${2:?--ttl-days needs a whole number from 1 through 90}"; shift 2 ;;
    --data-dir) DATA_DIR="${2:?--data-dir needs a directory}"; shift 2 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done

if [[ "${NODE_ENV:-}" == "production" ]]; then echo "Refusing to run: this is for the local demo only, and NODE_ENV is production." >&2; exit 1; fi
if [[ ! "${PLATFORM_HOST:-127.0.0.1}" =~ ^(127\.0\.0\.1|localhost|::1)$ ]]; then echo "Refusing to run: this is for the local demo only, and PLATFORM_HOST is not a loopback address." >&2; exit 1; fi
if [[ ! -d "$DATA_DIR" ]]; then echo "No demo data directory at $DATA_DIR. Start the app first (./scripts/start-app.sh) or pass --data-dir." >&2; exit 1; fi

umask 077
BACKUP=""
if [[ -e "$KEY_FILE" ]]; then
  BACKUP="$KEY_FILE.$(date +%Y%m%d%H%M%S).bak"
  mv "$KEY_FILE" "$BACKUP"
  chmod 600 "$BACKUP"
fi

cd "$ROOT_DIR"
if ! OUTPUT="$(npm --silent --workspace @highered/platform-server run atlas:key -- --local-demo --data-dir "$DATA_DIR" --out "$KEY_FILE" --ttl-days "$TTL_DAYS" 2>&1)"; then
  [[ -n "$BACKUP" ]] && mv "$BACKUP" "$KEY_FILE"
  echo "The key was not issued; the earlier key file was put back." >&2
  echo "$OUTPUT" >&2
  exit 1
fi
chmod 600 "$KEY_FILE"

if [[ -n "${ATLAS_CLIPBOARD_CMD:-}" ]]; then CLIP="$ATLAS_CLIPBOARD_CMD"
elif command -v pbcopy >/dev/null 2>&1; then CLIP="pbcopy"
elif command -v wl-copy >/dev/null 2>&1; then CLIP="wl-copy"
elif command -v xclip >/dev/null 2>&1; then CLIP="xclip -selection clipboard"
else CLIP=""; fi

echo "$OUTPUT" | sed -n '1p' | sed 's/ Pr.*//'
[[ -n "$BACKUP" ]] && echo "The earlier key file is kept at $BACKUP."
if [[ -n "$CLIP" ]] && bash -c "$CLIP" < "$KEY_FILE"; then
  echo "The key is on the clipboard. Paste it into the Atlas key dialog. It is also in $KEY_FILE."
else
  echo "No clipboard tool was found. Copy the key from $KEY_FILE."
fi

#!/usr/bin/env bash
# Starts everything the beta needs and prints the one address to open: the login page.
#   ./start.sh            platform API (serves the login page) and the web app
# Settings (environment): PLATFORM_PORT (8787), WEB_PORT (5173), PLATFORM_HOST (127.0.0.1), BETA_WEB=off to start only the API.
# Sign-in is the local stand-in identity provider until you set the PLATFORM_OIDC_* names in .env.local (see .env.example).
# The one front door is the login page at /v1/platform/auth/sign-in on the platform API. The web app opens only after sign-in.
# Utilities, not front doors: npm run platform:migrate (database), npm run pmo (the plan tool), npm test.
# Records each process it starts in .run/beta.pids; ./stop.sh ends exactly those.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUN="$ROOT/.run"
PIDS="$RUN/beta.pids"
HOST="${PLATFORM_HOST:-127.0.0.1}"
PORT="${PLATFORM_PORT:-8787}"
WEB_PORT="${WEB_PORT:-5173}"
LOGIN_PATH="/v1/platform/auth/sign-in"

command -v node >/dev/null || { echo "Node 24 or newer is needed (see .nvmrc)." >&2; exit 1; }
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)' || { echo "Node 24 or newer is needed; this is $(node -v)." >&2; exit 1; }
[[ -d "$ROOT/node_modules" ]] || { echo "Run npm install first." >&2; exit 1; }

mkdir -p "$RUN"

started_at() { ps -p "$1" -o lstart= 2>/dev/null | sed 's/^ *//;s/ *$//'; }

if [[ -s "$PIDS" ]]; then
  while IFS='|' read -r pid name stamp; do
    if [[ -n "$pid" && "$(started_at "$pid")" == "$stamp" ]]; then
      echo "Already running ($name, pid $pid). Run ./stop.sh first." >&2
      exit 1
    fi
  done <"$PIDS"
  rm -f "$PIDS"
fi

# Wait until an address answers with any HTTP status, or give up.
wait_for() {
  node -e '
    const [url, seconds] = process.argv.slice(1)
    const end = Date.now() + Number(seconds) * 1000
    const tryOnce = () => fetch(url, { redirect: "manual" }).then(() => process.exit(0), () => Date.now() > end ? process.exit(1) : setTimeout(tryOnce, 250))
    tryOnce()
  ' "$1" "$2"
}

launch() { # name, log, command...
  local name="$1" log="$2"; shift 2
  nohup "$@" >"$log" 2>&1 &
  local pid=$!
  echo "$pid|$name|$(started_at "$pid")" >>"$PIDS"
  echo "$pid"
}

fail() { # name, log
  echo "$1 did not start. Last lines of $2:" >&2
  tail -n 15 "$2" >&2 || true
  "$ROOT/stop.sh" >/dev/null 2>&1 || true
  exit 1
}

set -a
[[ -f "$ROOT/.env.local" ]] && . "$ROOT/.env.local"
set +a

export PLATFORM_HOST="$HOST" PLATFORM_PORT="$PORT"
export PLATFORM_ORIGINS="${PLATFORM_ORIGINS:-http://$HOST:$WEB_PORT}"
if [[ -z "${PLATFORM_OIDC_ISSUER:-}" && -z "${PLATFORM_OIDC_STUB:-}" ]]; then export PLATFORM_OIDC_STUB=true; fi

launch "platform API" "$RUN/platform.log" node "$ROOT/scripts/serve-platform.mjs" >/dev/null
wait_for "http://$HOST:$PORT$LOGIN_PATH" 60 || fail "The platform API" "$RUN/platform.log"

if [[ "${BETA_WEB:-on}" != "off" ]]; then
  VITE="$(cd "$ROOT/packages/ui-suite" && node -p "require('path').join(require('path').dirname(require.resolve('vite/package.json')), 'bin', 'vite.js')")" || { "$ROOT/stop.sh" >/dev/null 2>&1; exit 1; }
  (cd "$ROOT/packages/ui-suite" && VITE_PLATFORM_API_URL="http://$HOST:$PORT" launch "web app" "$RUN/web.log" node "$VITE" --host "$HOST" --port "$WEB_PORT" --strictPort >/dev/null)
  wait_for "http://$HOST:$WEB_PORT/" 60 || fail "The web app" "$RUN/web.log"
fi

echo
echo "HigherEd is running. Open the login page:"
echo
echo "  http://$HOST:$PORT$LOGIN_PATH"
echo
echo "Stop it with ./stop.sh. Logs are in .run/."

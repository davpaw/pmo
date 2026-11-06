#!/usr/bin/env bash
# Local authentik for role-mapped sign-in (step 3.4.1). Developer machines only.
#   ./local.sh up      create missing secrets in ../../.env.local, start the stack
#   ./local.sh trust   export the local CA to .local/root.crt (use it as NODE_EXTRA_CA_CERTS)
#   ./local.sh env     print the platform settings for this stack
#   ./local.sh down    stop it (add --volumes to delete its data)
# Secrets are generated into the git-ignored .env.local and are never printed. Rotate one by deleting its line,
# running up again, then recreating the stack with ./local.sh down --volumes (authentik stores them at first start).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
envfile="$here/../../.env.local"
compose=(docker compose --env-file "$envfile" -f "$here/docker-compose.yml")

ensure_secret() { # name, bytes
  touch "$envfile"; chmod 600 "$envfile"
  grep -q "^$1=" "$envfile" || printf '%s=%s\n' "$1" "$(openssl rand -hex "$2")" >>"$envfile"
}

case "${1:-}" in
  up)
    for key in AUTHENTIK_SECRET_KEY AUTHENTIK_BOOTSTRAP_PASSWORD AUTHENTIK_BOOTSTRAP_TOKEN AUTHENTIK_PG_PASS AUTHENTIK_SEED_PASSWORD; do ensure_secret "$key" 32; done
    "${compose[@]}" up -d
    echo "authentik is starting at https://localhost:9443 (first start takes a minute); run ./local.sh trust, then ./local.sh env" ;;
  trust)
    mkdir -p "$here/.local"
    "${compose[@]}" cp tls:/data/caddy/pki/authorities/local/root.crt "$here/.local/root.crt"
    echo "export NODE_EXTRA_CA_CERTS=$here/.local/root.crt" ;;
  env)
    cat <<ENV
PLATFORM_OIDC_PROVIDER_PROFILE=oidc
PLATFORM_OIDC_ISSUER=https://localhost:9443/application/o/highered/
PLATFORM_OIDC_AUDIENCE=highered-platform
PLATFORM_OIDC_JWKS_URI=https://localhost:9443/application/o/highered/jwks/
PLATFORM_OIDC_ROLE_MAP_FILE=$here/roles.json
PLATFORM_OIDC_ROLE_CLAIM=groups
ENV
    ;;
  down) shift; "${compose[@]}" down "$@" ;;
  *) echo "usage: local.sh up|trust|env|down" >&2; exit 2 ;;
esac

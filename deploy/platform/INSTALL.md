# Install one institution’s platform

Use a separate deployment and durable store for each college. Commits and merges do not deploy. Obtain explicit approval for each deployment beyond the local machine before starting it.

1. In Setup, record the stable `HIGHERED_INSTITUTION_ID` and exact `HIGHERED_INSTITUTION_NAME`, and have the institution owner verify its separate data directory or database. Verify the provenance of an older unbound store before its first binding. Keep the id aligned with the institution’s policy-catalog configuration.
2. Complete the existing sign-in, database, record-encryption, column-protection, audit-signing and checkpoint setup. Setup stores credential references, never credential values. Supply resolved credentials through the deployment’s secret manager.
3. Check out the reviewed commit. Build locally with `docker build --build-arg SOURCE_REVISION=$(git rev-parse HEAD) -t highered-platform:local .`. Node 24 is pinned by image digest; the image installs locked production dependencies, runs as uid 1000, and excludes dotenv files, worktrees and generated output. To run the isolated production verification locally, use `node deploy/platform/verify-image.mjs`. It requires Docker on a local Unix socket and OpenSSL, and never publishes or deploys an image. CI runs this verification on every PR.
4. Select the reviewed immutable image in `HIGHERED_PLATFORM_IMAGE`. Set the environment below. Validate the example using `docker compose -f deploy/platform/compose.yml config --quiet`; this does not start anything. When using PostgreSQL, apply `npm run platform:migrate` separately against this college’s database before starting the app; startup never migrates automatically. The local image can run the same command by overriding its entrypoint to `node` and invoking `packages/platform-server/scripts/migrate.mjs`, with the database URL injected by name from the secret manager.
5. After deployment approval, start the selected image using the reviewed example or your host’s equivalent. Keep `/data` and `/checkpoints` on separate durable mounts owned by uid 1000. The checkpoint mount must be outside the data directory. For PostgreSQL, `/data` is not the record store; retain the separate checkpoint mount and back up the dedicated database. Terminate TLS in front of the API. The example publishes only to host loopback for that proxy and drops capabilities, forbids privilege escalation and uses a read-only root filesystem.
6. Confirm the image health check and `GET /v1/platform/health` return `ok`, then complete provider, data-load and workflow verification in Setup. Health checks verify API/store integrity; they do not establish that an institution has loaded its data or that a report was delivered.

## Environment and credential ownership

| Setting | Purpose and setup owner |
| --- | --- |
| `HIGHERED_INSTITUTION_ID`, `HIGHERED_INSTITUTION_NAME` | Public identity, recorded by Institution setup. Both are checked against `policy/institution-identity-v1` at every start. They are not credentials. |
| `NODE_ENV=production`, `PLATFORM_HOST=0.0.0.0`, `PLATFORM_PORT=8787` | Production process and container binding; supplied by the image. |
| `PLATFORM_DATA_DIR=/data`, `PLATFORM_AUDIT_CHECKPOINT_FILE=/checkpoints/ledger.checkpoint` | Separate durable file/checkpoint locations. Audit checkpoint setup records the append-only checkpoint ownership and recovery procedure. |
| `HIGHERED_DATABASE_URL` | Optional dedicated PostgreSQL connection. Database setup records its secret reference and migration confirmation. Rotate the database credential at the provider, update its reference, restart and verify access, then revoke the former credential. |
| `PLATFORM_AUDIT_HMAC_KEY` | Required signed-ledger key. Audit setup owns rotation; preserve retired verification material and its dates. Never remove the key to bypass verification. |
| `HIGHERED_RECORD_KEY`, optional `HIGHERED_RECORD_KEYS_RETIRED` | Required active record key and retained decryption keys. Record-encryption setup owns their references and resealing. Activate a new key while retaining the former one until resealing and backup-retention checks permit retiring it. |
| `HIGHERED_COLUMN_KEYS`, `HIGHERED_HASH_PEPPERS` | JSON key maps for the references in the delivered dictionary. Column-protection setup owns their references, migration and rotation. Keep old versions available while protected records/backups require them. |
| `PLATFORM_OIDC_PROVIDER_PROFILE`, `PLATFORM_OIDC_ISSUER`, `PLATFORM_OIDC_AUDIENCE`, `PLATFORM_OIDC_JWKS_URI` | The institution’s reviewed provider configuration; sign-in setup owns it. Startup verifies the provider’s signing-key endpoint over TLS. |
| `PLATFORM_OIDC_ROLE_MAP_JSON` | Environment-only form of the reviewed provider group-to-role map. Configure this or `PLATFORM_OIDC_ROLE_MAP_FILE`, never both. It contains roles, not passwords/tokens. Review mapping changes with the identity owner. |
| `PLATFORM_OIDC_CLIENT_ID`, `PLATFORM_OIDC_REDIRECT_URI`, `PLATFORM_SESSION_SECRET`, optional `PLATFORM_OIDC_CLIENT_SECRET` | Add these for browser sign-in. Sign-in setup owns secret references and rotation. Rotating the session secret signs everyone out; rotate provider secrets at the provider and revoke the previous credential after verification. |
| `PLATFORM_SESSION_IDLE_SECONDS`, `PLATFORM_SESSION_MAX_SECONDS` | Session lifetime settings from sign-in setup; defaults 1800 and 28800. |
| `PLATFORM_ORIGINS` | Approved credentialed browser origins; use the institution’s reviewed HTTPS origins. |

Optional AI, delivery, certificate, LMS and campus integrations retain their existing setup adapters and credential-rotation procedures. Their settings are not required for basic API health. Add only the integrations the institution has approved.

Production refuses development tokens, simulated identity providers and demonstration data. The entrypoint accepts environment configuration and refuses any attempt to load a dotenv file. Never put a real credential in a Dockerfile, compose file, image layer, shell argument or repository.

## Binding, restore and upgrade

The first configured start records this college’s id and display name under a durable store lock. Concurrent starts for different colleges cannot both claim a store. A later mismatched id, name or missing identity setting stops startup before any personal record is resealed. An unconfigured local demo can remain unbound; this is not allowed for production/non-loopback startup.

For a mismatch, restore the original identity settings or select this college’s separate store/verified backup. Do not edit/delete the binding, clear the ledger, drop a database or rotate away a needed key to make startup succeed. A legitimate institution rename requires a reviewed migration rather than changing the marker by hand.

Back up the database/file store, checkpoint history and the retained secret-manager references together. Restore the same college’s data and identity, retain keys needed by its history, and verify health and the audit chain before enabling schedules. Before an upgrade or rollback, verify schema compatibility and restore procedures against a local copy. An upgrade/rollback that starts a nonlocal environment needs its own deployment approval.

# Atlas development runtime ownership

Owner report, 2026-12-13: pasting the administrator key and signing in appeared to restart the server, with Vite reporting a change to `dev-proxy.js`.

## Observed diagnosis and local repair

The frontend listening on port 5200 was running from `/Users/DP/HigherEd/packages/module-atlas`, the shared checkout used by other step branches. The root checkout was on step 8.77.2 when inspected, while the Atlas implementation was merged in PR #1147. Vite imports `dev-proxy.js` from its config, so changing that dependency during a checkout or source update correctly restarts the frontend. The proxy has no file writes and the credential exchange writes authentication metadata through the records store, not application source. No evidence showed login writing the proxy file. The reported filename is a configuration-dependency restart, rather than a reason to ignore that source file in Vite.

The local repair stopped only the identified port-5200 frontend and started it from the retained, isolated Atlas implementation checkout, using its existing local platform on port 8790. It retains canonical localhost and the existing person-bound key/session checks. The private key remains only in its owner-readable local file. No credential value, new role grant, policy change, application-source change or deployment is part of this repair.

Verification: run the existing real Chrome Atlas test with references to the private key file and `http://localhost:5200/`; confirm successful entry, unchanged proxy-file modification time, the same frontend listener and no restart message in its startup log. Key values must never be printed or recorded in this document. The old shared-root server is not restarted by this diagnostic task.

## Corrective launcher requirements

A follow-up step should make the checkout serving `npm run dev:atlas` explicit and prevent silent use of another task's mutable source checkout. Preserve intentional source hot reload and normal Vite configuration restarts. Do not disable watching `dev-proxy.js`, hide real config changes, rewrite private environment files, automatically stash unfinished work or terminate an unidentified process. Reuse existing setup coverage for the localhost entry and configured platform; do not introduce a new credential or default backend bypass.

Acceptance covers a stable-source key exchange without a frontend restart, clear source ownership at startup, intentional config changes still taking effect, and unchanged localhost canonicalization and secure-cookie/admin-session behavior. Any launcher implementation starts only after its plan is merged and uses this requirements file.

## Local verification result

The original key was refused with a tracked `idle-timeout`; this is distinct from a Vite restart. The existing local-only issuer renewed it into a new owner-readable file and revoked earlier Ian registry keys and their derived sessions, retaining all lifetime controls. The real Chrome test passed against `http://localhost:5200/` with the renewed file reference. The frontend listener remained the same process, `dev-proxy.js` kept its pre-login modification time, and the frontend log contained only startup output with no restart message. No key value is included in these results.

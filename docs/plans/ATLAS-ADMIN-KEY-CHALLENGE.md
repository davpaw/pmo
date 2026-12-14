# Atlas: request, authenticate, then open

Owner requirements, 2026-12-13, replacing the two-screen sign-in shown in the supplied screenshots.

## User flow

1. The person requests Atlas by opening its URL or its suite destination.
2. If no valid Atlas administrator session exists, open a login dialog immediately. Do not first render the generic shell, connection-changed banner or “Your account needs you to sign in again” screen.
3. The dialog asks for a secret key in a masked field and has Sign in and Cancel actions. Ian Admin remains the local default account presentation; there is no account roster. The server derives the actual identity and role from the key rather than trusting that label.
4. The server verifies the credential, its validity/revocation and its person's current `institution-admin` role. This preserves Atlas's existing audience rather than expanding administrator authority.
5. A valid key for an authorized administrator establishes a bounded, secure session and opens the originally requested Atlas destination automatically. Wrong, expired or revoked keys and valid keys for another role keep Atlas closed, with an inline error in the same dialog.
6. A valid session established by this challenge can be reused. A passwordless simulated-Ian session alone must not satisfy the Atlas key challenge. Cancellation, offline/unavailable service and policy-integrity failures do not expose Atlas or fall back to a demo identity.

## Credential and session boundary

Use a person-bound platform credential, validated by the server's credential authority, rather than a shared frontend unlock code. Existing local development credential restrictions remain in force; do not enable development tokens outside local mode. Where an environment cannot validate this credential type, setup must state what is missing and access stays closed.

The secret is entered only in the login dialog. Do not request it in chat, put it in a URL, public Vite environment variable, generated contract, repository, logs, telemetry, audit payload, browser local/session storage or error text. Send it only to the configured server over HTTPS or the existing approved loopback development boundary. Clear the field after submission or dismissal. Store only hashes or secret references in configuration/storage, as appropriate to the existing authority.

Do not let an existing cookie authenticate a failed submitted key. Do not accept role, person, account or approval claims supplied by the browser. Rate-limit attempts and keep refusal responses free of credential detail. Session lifetime and revocation must preserve the credential's authority and expiry; a session exchange must not revive a revoked credential or extend its authority indefinitely. Cookies retain Secure, HttpOnly and SameSite protections and local requests stay on Atlas's canonical origin.

Setup-orchestrator and customer-onboarding document credential provisioning for the intended administrator, reference storage, activation prerequisites and rotation/revocation of the key and resulting sessions. Secret values never enter setup plans. Published access policy, dictionary enforcement and existing domain authorization remain required; this work does not repair or weaken policy integrity checks.

## Interface and reuse

Use the shared kernel's challenge/session lifecycle with an Atlas-specific requirement, retaining other modules' existing authentication flows. Remove Atlas's passwordless page/chooser interception from this path. A first unauthenticated request is an authentication challenge, not an expired-session warning. A later expiry can explain that sign-in is needed while preserving the intended destination and nonsensitive UI state; do not retain a secret in a draft cache.

The dialog has an accessible name, labeled password field, keyboard submission, focus management and a clear error announcement. Escape/Cancel closes the dialog without revealing Atlas; retry reopens it. Use existing display/language preferences, translation-ready copy in one place, tokens, logical layout, reduced motion, 320px and 200% text support. No dates, money or other business values are introduced by the credential form (G-036). The dialog is justified by authentication input and access control, not a new domain workflow (G-037).

## Verification

- Real-browser request to standalone Atlas opens the challenge immediately, without the two previous full-page states or the other-account chooser.
- Exercise success and return to the requested Atlas view, bad key, non-admin key, expired/revoked key, policy/service failure, cancellation, retry and expiry.
- Verify a passwordless stub cookie cannot bypass the key challenge, nor can a valid cookie mask a bad submitted key.
- Verify both standalone and suite Atlas entry, localhost/IP canonicalization, secure cookie behavior, keyboard/focus, narrow layout, enlarged text and RTL.
- Verify no secret appears in URLs, storage, saved drafts, rendered errors, logs, audit, generated metadata or build output. Tests create synthetic credentials at runtime and do not print them.
- Run affected Atlas, kernel, platform session/authorization and onboarding tests, builds and PMO validation/scope checks. Record existing repository failures separately.

Implementation must start from this merged plan step. This document contains no credential values and creates no access grant.


### Admin key challenge delivery (8.80.2)

The current entry supersedes the earlier passwordless simulated-Ian flow: requesting Atlas opens a native, labeled secret-key dialog immediately. Ian Admin is a local presentation default, never an identity claim. Only a person-bound credential verified at POST `/v1/platform/atlas/session` can establish an Atlas session; GET on that path rechecks key proof, expiry, revocation, current institution-admin role and policy integrity. Ordinary demo cookies and frontend development tokens cannot silently open Atlas. Missing service, failed policy checks, cancellation and offline state keep the destination closed.

For a running **local demo** with platform session signing and the seeded Ian person, issue a key with `npm --workspace @highered/platform-server run atlas:key -- --local-demo --data-dir <running platform data directory> --out <new private file>`. The issuer writes an owner-only file and a hash-only registry entry, never prints the value, and rotates previous Ian registry credentials and their Atlas sessions. Read the file locally and enter the key only in the dialog. It expires after eight hours by default. Local credentials are refused in production or off-loopback mode. Never use the file issuer against production or a store protected by production encryption.

For an institution, use its configured person-bound bearer authority and platform session signing. The authority must support revocation and bounded credentials; setup keeps only a vault reference. Rotate at the authority, revoke the person through POST `/v1/platform/auth/revoke` with `credential-rotation`, update the reference, and verify both the old key and old Atlas cookie fail. The setup `atlas-access` adapter and customer-onboarding activation checklist require authority, role, signing, healthy policy, transport and rotation verification before activation. The adapter emits configuration for review and performs no activation or grants.

The registry contains only SHA-256 credential hashes, person identifiers, roles, issuance/expiry and revocation metadata; it uses the existing protected records store. It is authentication infrastructure like access-sessions, rather than a domain entity. Existing record-envelope encryption seals the person identifier outside local mode; no dictionary bypass is added to business data paths. The password field is immediately cleared after submission and is excluded from draft storage; no secret enters URL, public environment, browser storage, UI state or audit payload.

## Login recovery after copying the key (owner follow-up)

The owner reports no action and no error at `http://localhost:5200/#/atlas` after pasting a key and pressing Sign in. The server accepts the renewed credential and returns an Atlas admin session; the shared mobile controller marks records stale when the browser becomes visible after switching to the editor to copy the key. Its generic record-mutation guard disables all form buttons and suppresses submit events while `needsRefresh`, `uncertain` or unrelated busy work is set. The authentication challenge is consequently blocked by the condition it must help recover from. Existing automated login used programmatic form submission without a visibility round trip.

Correct the shared guard so the authentication dialog remains usable for recovery. Cancel and retry must work; an online key submit must reach its dedicated existing session endpoint even when record state needs refresh or has an uncertain prior outcome. The challenge's own checking/submitting state still prevents duplicate submissions. Offline submission must remain closed with a visible response; no domain mutation may bypass the existing record/session/connection guards, and authenticating must not silently acknowledge an uncertain domain decision. Keep the secret outside state and all draft/persistence caches.

Verify the actual user sequence in a real browser: hide the Atlas tab, return to it, paste a runtime-generated test key, and click the visible Sign in button using a pointer. Assert the button is usable, the exchange occurs and the requested destination opens. Cover failed-connection recovery, uncertain and unrelated busy states, cancellation/retry, offline refusal and ordinary domain mutations remaining blocked. Exercise a real locally issued key through the same sequence without printing it. This is a focused repair of the existing structured authentication dialog, not a new screen, grant or credential type; existing display/language preferences and role/session/policy protections remain required.

## Owner follow-up — 2026-12-14

The previously renewed local Ian credential expired at 2026-12-14 07:52 UTC (02:52 Eastern). The server correctly returned 401; credential validity must not be extended by accepting an expired key. Routine local issuance created a replacement in a new ignored owner-only file, and trusted native HTTPS verified both a 200 exchange and a subsequent 200 Atlas cookie session. No credential values are recorded here.

The Safari entry is `https://localhost:5201/#/atlas`; HTTP 5200 is not a reliable Safari Secure-cookie entry. The previously approved localhost-only certificate trust remains in place. Keep the existing HTTPS transport follow-up in PR #1159 and its requirements; do not remove Secure or HttpOnly protections.

Finish recovery step 8.80.4 against current main: failed/expired-key responses must stay in the same dialog with an inline error; an accepted key followed by a refused session must explain the cookie/session failure instead of clearing the error and looping. Verify actual paste/pointer submission and a fresh valid-key session, and preserve all domain mutation guards. That operational replacement retained the then-existing eight-hour local validity. The subsequent owner follow-up and step 8.80.6 make newly issued local keys valid for 30 days by default, with a bounded 1–90 day override, while generic bearer tokens and browser sessions keep their existing limits. Existing keys are not automatically extended or rotated. Issuance prints expiry and uses a new private file rather than overwriting existing material.

The same report also exposed a mismatched local backend allowlist: it still allowed only an old test origin. The identified local backend was restarted with its existing data/configuration and explicit additions for `http://localhost:5200` and `https://localhost:5201`; an unrelated origin still returns 403. A fresh nonpersistent macOS WebKit session, without any certificate override, rejected the expired key with a visible error, accepted the replacement, retained its HTTPS cookie and opened Atlas. No credential values or cookie contents are included in this evidence.

Recovery feedback must distinguish an unconfigured address from a rejected key, retain the last rejected-key/session error across an unauthenticated recheck, and focus the inline error so it is discoverable at large text sizes. Do not silently clear these errors into another blank challenge.

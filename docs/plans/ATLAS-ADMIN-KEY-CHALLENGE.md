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

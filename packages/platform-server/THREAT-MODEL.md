# Platform API threat model and security review

Step 7.4.2. Reviewed 2026-12-04 against `main` at the step's base. Scope: everything `packages/platform-server` serves. The
launcher `scripts/serve-platform.mjs` belongs to the repository root, so it was read for how it wires the server but not changed.

What the server holds: student and staff records, consent, proxy authorizations, money-moving proposals, the audit ledger,
and the keys for the model, Query, outbox, notification and LTI services. The attackers considered are: an anonymous
internet client; a signed-in person of any role, including a student, a proxy, an LMS-launched session, and a person
holding two roles at once; a cross-site page in a signed-in person's browser; a compromised or misbehaving upstream (LMS,
model, Query, outbox, notification provider); and someone with read or write access to the data directory.

Each boundary below says what crosses it, how it is defended, and the code and tests that enforce the defence.

## 1. Browser or client to the HTTP binding

Crossing: any request from the network.

- Binds to loopback by default. TLS is terminated in front (`server.js` header comment). HSTS on every response.
- Only `application/json` bodies, except the three LTI form posts (`FORM_PATHS`); forms are parsed with a field cap and no
  repeated or `__proto__` fields. Body limit 64 KB checked on the declared length and while streaming. Request and header
  timeouts 15 s.
- Security headers on every response: `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, CORP
  same-origin, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`. HTML pages the platform builds
  escape every value (`lti-link-pages.js` `escapeHtml`).
- CORS: no `Access-Control-Allow-Origin` unless the origin is listed, preflight refused otherwise, no
  `Access-Control-Allow-Credentials`.
- Only `authorization`, `cookie` and `x-channel` headers reach the API. `x-channel` is checked against `INTERFACE_CHANNELS`,
  and a channel name never grants step-up.
- Route parameters match `[A-Za-z0-9_.-]{1,120}`. Unknown routes are 404 before authentication.
- Errors: domain errors map to fixed codes and messages (`mapError`). Anything else is a generic 500 with a request id,
  and the error goes to `onError`, never to the body.
- Rate limits: per address on every route (120 per minute), per person (300 per minute), per person on writes (60 per
  minute), and failed sign-ins per address (20 per minute). The maps are bounded (`MAX_TRACKED_KEYS`). Behind a proxy, only
  the last `X-Forwarded-For` hop is used, and only with `trustProxy`.
- Tests: `api.test.js` ("HTTP binding: security headers, JSON only, body limit, no CORS by default", "rate limits slow a
  burst…", "limits are per person as well as per address…", "unexpected errors return a generic body…", "tokens expire by
  default, and an unparseable URL is a 400").

CSRF: browser sessions are `__Host-` cookies, `HttpOnly; Secure; SameSite=Lax`. A cross-site page cannot send a JSON body
without a CORS preflight, and the preflight is refused. The one cookie-authenticated form (`/v1/platform/lti/link/confirm`)
carries a per-session form token (`lti-links.js` `beginConfirm`/`complete`, `lti-link-routes.test.js`). Sessions started
inside an LMS frame use `SameSite=None; Partitioned` and rely on the same JSON and preflight rule; see follow-up S-6.

## 2. Identity: who is calling

- **Development tokens** (`auth.js`, `dev-tokens.js`): random 32-byte bearer tokens. Only their SHA-256 is held, and every
  entry is compared in constant time. They expire after 8 hours. They are accepted only in local mode (not production,
  loopback host). Outside local mode `PLATFORM_DEV_TOKENS=true` stops the start, and so does having no provider.
  Tests: `dev-tokens.test.js`, `api.test.js` "expired tokens are refused".
- **OIDC bearer tokens** (`oidc.js`): RS256 or ES256 only. `none` and HMAC are refused, including the public-key-as-secret
  trick. The key is matched by `kid` from the provider's JWKS (size-capped). Issuer, audience, `exp`, `nbf`, `iat` and the
  maximum lifetime are checked. Roles come only from the institution's role map, and a person in no mapped group gets no
  role. Tests: `oidc.test.js`, `idp-profiles.test.js`, `oidc-check.test.js`.
- **Browser sign-in** (`sign-in.js`): authorization code with PKCE S256, one-time state, nonce, and a browser-binding
  cookie. `returnTo` must be a path on this site (`safeReturnTo`). Provider endpoints must be https. Token responses are
  size-capped, and `redirect: 'error'` is set. The session id is HMAC-signed and only its hash is stored. Tokens never reach
  the browser. Tests: `sign-in.test.js`, `sign-in-setup.test.js`.
- **Stand-in provider** (`stub-idp.js`, `simulated-google.js`): mounted only when configured. Refused in production and
  beside real provider settings (`sign-in-setup.js`). Tests: `stub-idp.test.js`, `simulated-google.test.js`.
- **Person matching** (`person-match.js`, `api.js` `resolvePerson`): a provider identity becomes a record only through a
  verified email that matches exactly once, or an LTI link. Otherwise the id is `unmatched:<sub>` and cannot be any
  record's id. Tests: `person-match.test.js`.

## 3. Sessions

`access-sessions.js`: idle timeout, absolute lifetime, person-wide revocation (administrator only, fixed reasons), and the
revocation cutoff all survive a restart. Every request is checked before its route runs (`api.js` `handle`). Tests:
`access-sessions.test.js`.

## 3a. Passkeys (step 3.4.9)

`passkeys.js` and the `/v1/platform/auth/passkey/*` routes (on only when `PLATFORM_PASSKEY_RP_ID` is set). A person signs in
with the device's own face, fingerprint or PIN; the device keeps the biometric and returns a signature, so the platform never
receives, stores or logs a face image, a template or a measurement. Defences:

- Enrollment needs a session the institution's own login (OIDC) created within the recent-login window (default 10 minutes);
  LMS and Atlas sessions and passkey sessions cannot enroll one. The enrolling challenge is bound to that person.
- Challenges are single-use and expire in 5 minutes. Origin, relying-party id and the user-verification flag are checked by
  `@simplewebauthn/server`; the signature counter must not go backwards; attestation is "none" and user verification is required.
- A passkey sign-in refuses a revoked or deprovisioned person (removal on revoke, plus `accessSessions.revokedSince` at sign-in),
  a removed credential, a standard login older than the re-login window (default 30 days), and a person whose provider groups no
  longer map to a role. Roles are the saved provider groups run through today's role map; a group change at the provider takes
  effect at the next standard login. A passkey session carries no step-up time, so actions that need recent MFA still need it.
- The stored record is the credential id, public key, counter, transports, label, times, and the identity it signs in as (person
  id, subject, email, provider group names). A test inspects the record and the ledger. Refusals are audited by reason name only.
- Residual risk: a stolen unlocked device can sign in until the passkey is removed or the person is revoked; the re-login window
  bounds how long a passkey works without the institution's assertion.

Tests: `passkeys.test.js`.


**The front door page (step 3.4.11).** `login-page.js` serves `/v1/platform/auth/sign-in`. Its header allows exactly one script and one
style, both under a per-response nonce, plus `connect-src 'self'` for the passkey routes; `form-action 'none'`, `base-uri 'none'`,
`frame-ancestors 'none'`, and `camera=()`. The page contains no user input except the return address, which is reduced to a local path
(`safeReturnTo`) and escaped. A hostile return address cannot add a script (tested). The college login is a plain link on every state.
The page's `localStorage` hint (`enrolled` or `declined`) can be edited by the person or a script on that origin, and only changes which
button leads; a wrong hint ends in a refused sign-in and the college login. After a college login the server detours to the offer only for
return paths that are not API paths, so LMS linking and the Preferences link are not re-routed.

## 4. Step-up (recent MFA)

`auth-context.js` `hasRecentStepUp`: only a verified provider's `amr` containing `mfa` plus an `auth_time` within 5 minutes
counts. A header, body or channel cannot set it. This is required for `POST /v1/platform/proposals/:id/execute` and for
`/run` from a browser or OIDC session. The gateway write scope is granted only through an approved proposal. Tests:
`proposal-execute.test.js` ("missing, expired or future MFA evidence cannot be forged…"), `proposal-revise-run.test.js`,
`step-up-provider.test.js`. See follow-up S-5 for administrative writes.

## 5. Authorization inside the API

- **Roles to workspace scopes** (`auth.js` `WORKSPACE_ACCESS_BY_ROLE`, `READ_ONLY_ROLES`): least privilege by role. Every
  work-unit route runs the gateway check (`authorizeGatewayMcpRequest`) first.
- **Whose record** (`api.js` `resolveSubject`, `access-scope.js`): a person's own record by default. Another person's
  record needs a cross-subject role. In a protected workspace that role must be one the workspace names, and a caseload
  role must also be assigned to the student. A reason of at least 10 characters is required, and it is logged before the
  read. If the log cannot be written, the read stops. Since this review, **only a role that itself works in the workspace
  can carry that reach** (finding F1). Proxies read only what a standing, student-signed authorization covers
  (`authorization-store.js`). Tests: `access-scope.test.js`, `api.test.js` ("acting for another person…", "workspace scope
  is enforced by role…"), `security-review.test.js` F1.
- **Proposals** (`api.js` `canSeeProposal`, `canReadDetail`, `canDecideProposal`): an invisible proposal is a 404. The
  person a request is about and the person who asked cannot approve it. In a protected workspace, administrators and
  auditors see counts only. Since this review, a caseload role sees and decides there only for assigned students (F4).
  Consent is re-checked at approval, revision and execution. A `baseRevision` makes a stale screen fail instead of
  deciding something it did not show. Tests: `api.test.js`, `approver-inbox.test.js`, `proposal-revise-run.test.js`,
  `security-review.test.js` F4.
- **Profiles** (`person-profile-store.js`): field ownership by writer, evidence required for legal corrections, history
  never shown to others. Since this review, a corrector cannot correct their own legal record (F2), and a refused view is
  not logged as an access (F3). Tests: `person-profile.test.js`, `security-review.test.js` F2 and F3.
- **Ledger and event feeds** (`event-read-access.js`, `ledger-feed.js`): readers get events only about people they may see.
  Protected workspaces become stubs. Withheld entries are counted, not described. Tests: `event-read-access.test.js`,
  `event-workspace-roles.test.js`, `free-text.test.js`.
- **LTI sessions** (`lti-access.js`): a session launched from an LMS reaches only routes that declare an LMS action, and
  only for the course the launch named. Tests: `lti-access.test.js`.
- Administrative routes (`requireRole`) were each checked against their role list. Separation of duties: imports
  (`data-import.js`), policies (`policy-lifecycle.js`), assignments (`assignment-store.js`), retention approval
  (`retention-disposal.js`) and reports (`reports` library). Tests: `data-import.test.js`, `policy-lifecycle.test.js`,
  `api.test.js` "policy changes run through the API…", `retention.test.js`.
- **Authorization matrix** (step 7.4.3): `authorization-matrix.test.js` calls every work unit in the registry as eight kinds
  of caller (unauthenticated, wrong role, own record, another student, no reach, assigned or office reach, authorized proxy,
  nonexistent resource) and compares each answer with the reviewed table in `authorization-matrix-expectations.js`. A unit
  with no row fails by name, so a new unit cannot ship until someone decides who may reach it. Read handlers are stubs, so
  the matrix covers the platform gate, not the extra role limits a domain handler or role policy adds.

## 6. Model gateway, AIRouter and other outbound services (egress and SSRF)

- Every outbound address comes from the environment, never from a request. Each must be https, or http on loopback only,
  with no credentials, query or fragment (`model-gateway` `parseBaseUrl`, `catalog-retrieval.js` `queryAddress`,
  `outbox-destination.js`, `notification-provider.js`, `sign-in.js` `addressOk`). LTI JWKS and token addresses come from
  the registration file. LMS service addresses taken from a launch are kept only when they are on an origin the
  registration already names (`lti-service-addresses.js` `acceptableAddress`).
- Keys are read by the server only. Responses and the ledger never carry them (`ai-route.test.js`, `ai-complete.test.js`,
  `catalog-retrieval.test.js`).
- What leaves is gated on consent held on the server, not what the page claims. `ai/complete` is cut down to the AIRouter
  allowlist, and a protected record refuses the whole request (`minimizeAIRouterRequest`, G-006). Catalog questions are
  masked for identifiers. Audio needs voice consent. The ledger records what class of data was sent, never the text.
- Model output is a suggestion. The chosen service is checked against what the caller's role can reach (G-003).
- Outbox packages and notifications send only named fields, with an idempotency key. Protected workspaces send
  identifiers only. Provider text is never stored (`action-outbox.test.js`, `outbox-destination.test.js`,
  `notifications.test.js`, `notification-provider.test.js`).

## 7. Data directory, records and the audit ledger

- The stores are separate: ledger, records and policy (`file-storage.js`). Keys match `STORAGE_KEY_PATTERN`, so a key cannot
  name a path outside the store. Files are 0600 and directories 0700, and writes are atomic. Tests: `file-storage.test.js`.
- Postgres uses parameterized SQL only (`postgres-storage.js`). Tests: `postgres-storage.test.js`.
- Records are sealed with `HIGHERED_RECORD_KEY`, which is required outside local mode and rotatable
  (`record-encryption.js`, `record-encryption.test.js`).
- The audit ledger is hash-chained (`demo-state` `createAuditLog`) and can be HMAC-signed (`audit-signer.js`). It is
  anchored outside the data directory (`audit-checkpoint.js`), so truncation or rollback is caught at start. A ledger that
  fails verification blocks all writes but stays readable. Personal free text is kept out of the ledger by reference and
  hash, and can be redacted (`free-text.test.js`). An unparseable store stops the start instead of resetting. Tests:
  `audit-integrity.test.js`, `audit-checkpoint.test.js`, `api.test.js` ("tampering with the audit file…", "a store that
  cannot be parsed…", "when the store cannot be written…").

## 8. Imports

Only an administrator or a data steward can stage an import, and the person who staged it cannot publish it. The college's
headers are mapped by the server. A rejected row names the problem, not the value. Row and body caps apply
(`data-import.js`). Tests: `data-import.test.js`, `import-quality.test.js`, `data-import-versions.test.js`.

## 9. LTI 1.3

- Launch (`lti-launch.js`): OIDC login initiation only for a registered issuer, client and deployment. State, nonce and
  browser binding are checked. The id token is verified against the LMS JWKS, and the issuer, audience, deployment,
  version and message type are checked. `target_link_uri` must be on this tool. Refusals record a reason name only, never
  a claim value.
- Roles come from the contract's role table for the named course only (`rolesFor`). LMS administrator and institution
  roles reach nothing.
- Linking (`lti-links.js`): a one-time ticket and code, five tries, a college sign-in matched to a record, and a form
  token. An LMS session can never confirm a link.
- Tool key (`lti-keys.js`): a private key held by reference, and the public JWKS only. The service client signs short-lived
  assertions with a fresh `jti` (`lti-service-client.js`).
- Tests: `lti-launch.test.js`, `lti-access.test.js`, `lti-link-routes.test.js`, `lti-links.test.js`, `lti-keys.test.js`,
  `lti-service-client.test.js`, `simulated-lti-platform.test.js`, `lti-contract.test.js`.

## 10. Services reporting events, and public routes

- `POST /v1/platform/events` needs the `service` role. Platform event types are reserved. Payloads may hold identifiers,
  codes, counts and hashes only, and the server sets the time and actor (`event-payload.js`). Tests: `api.test.js`
  "events: only services write…", "a client cannot dodge the reserved event types…".
- Public routes are `health` (status only), `transcript/verify` (document-only, returns no record content), the JWKS
  routes, and the sign-in and LTI entry points. All are rate-limited per address.

## 11. Secrets and configuration

Secrets live in `.env.local` or the host environment and are read only by the server (G-023). The setup orchestrator records
references, never values (G-031). Session, audit, record and document keys have minimum lengths. The LTI registration file
refuses raw secrets (`lti-registrations.test.js`). Nothing in this package's source holds a credential (scan below).

## Route review and findings

Every route in `api.js` (the platform routes plus the 120 work-unit routes the registry mounts) was checked for
authentication, authorization (role, ownership, IDOR), input validation, CSRF and origin, rate and size limits, error
leakage, path traversal, injection, SSRF and secret handling. Each finding has a regression test in
`src/security-review.test.js`. Each test was confirmed to fail with only its fix reverted.

| Id | Severity | Route(s) | Finding | Fix |
| --- | --- | --- | --- | --- |
| F1 | High | Every work-unit read and propose route (`GET/POST /v1/<workspace>/…`); `GET /v1/platform/profiles/:person` | Roles were pooled. A person holding a student role and any cross-subject staff role (for example a student worker who is a parking manager) passed the gateway with the student role's scope and the cross-subject check with the staff role. They could then read, and file requests against, any student's finances, registration, enrollment, academics and admissions records. | `resolveSubject` passes `crossSubjectAccess` only the roles that themselves hold the workspace scope for the unit's effect. |
| F4 | High | `GET /v1/platform/proposals`, `GET /v1/platform/proposals/:id`, `GET /v1/platform/inbox` (recent), `POST /v1/platform/proposals/:id/approve` and `/reject` | When a request in a protected workspace named no approver role, every holder of that workspace's roles could see it and decide it. That included caseload roles (health staff, support coach, advisor) with no assignment to the student, which exposed who asked for counselling or health appointments. | `restrictedViewer`: a caseload role sees or decides such a request only for an assigned student. Office roles are unchanged. |
| F2 | Medium | `PUT /v1/platform/profiles/:person/legal` | A registrar (or HR) who also has a record of the kind they correct could correct their own legal name. This is a separation-of-duties gap. | Refused with `SEPARATION_OF_DUTIES` when the person is the corrector. |
| F3 | Low | `GET /v1/platform/profiles/:person` | A view refused for its context (for example a transcript view by an advisor) was written to the student's access log as an access, with the reason, before the refusal. | The context and role checks now run before the access is logged. |

No critical findings. Checked and found sound: path traversal (storage keys, route parameters), injection (parameterized
SQL, escaped HTML, no shell), SSRF (environment-configured addresses only, LMS addresses bound to the registration), open
redirect (`safeReturnTo`, `toolTarget`), error leakage, and token handling.

### Follow-ups (not fixed here)

| Id | Severity | Area | Finding | Proposed fix |
| --- | --- | --- | --- | --- |
| S-5 | Medium | Administrative writes | Step-up is required to execute a proposal, but not to approve one, and not for administrative writes: session revocation, LTI links and email trust, private workspaces, import publish, policy publish, retention disposal and legal corrections. A stolen session can make these changes, and each is audited. | A plan step that decides which writes need recent MFA, and adds the step-up prompt in the UI. |
| S-6 | Low | Cookie-authenticated writes | There is no Origin or `Sec-Fetch-Site` check. CSRF defence rests on SameSite, the JSON-only rule and the CORS preflight, and embedded LTI sessions are `SameSite=None`. | Refuse unsafe methods from a cross-site Origin. This needs the launcher (`scripts/serve-platform.mjs`, outside this package) to pass the platform origin. |
| S-7 | Low | Notifications | The roles that route "needs your decision" notices are copied when a person saves their preferences. Someone whose role is removed keeps receiving notices, which carry a request reference and the effect type, until they save again. | Read the current roles from People when sweeping. |
| S-8 | Low | Notifications | The email or SMS destination is not verified. | Confirm the destination with a one-time code. |
| S-9 | Low | Sign-in | Pending sign-ins (2,000) and sessions (10,000) evict the oldest entry when full. Many addresses could push out other people's pending sign-ins. | Use per-address caps on pending sign-ins, and refuse rather than evict live sessions. |
| S-10 | Low | Catalog retrieval | Query results are passed to the browser as Query returns them, and the response body has no size cap. Query is a trusted service. | Allowlist the result fields and cap the body. |
| S-11 | Low | LTI links | An administrator can link an LMS account they control to any record without a second person. LTI sessions reach only LMS-declared routes. | A second approver for links. |
| S-12 | Info | OIDC | ID tokens issued to the browser client are also accepted as API bearer tokens, because the audience includes the client id. This is the documented design. | Revisit if the provider issues access tokens for the API. |
| D-1 | High (dev only) | Repository dev tooling | `npm audit` reports `vite` 8.2.0–8.2.2 and `source-map-js` up to 1.2.1. Both are dev-server and bundler tooling, not in this package's runtime closure. The fix changes `package-lock.json`, which is outside this step. | A dependency step with the lockfile in scope (`npm audit fix`). |
| L-1 | Info | Licences | `@highered/synthetic-data` has no `license` field. Every other workspace package is `UNLICENSED` (private). | Add `"license": "UNLICENSED"` in a step that owns synthetic-data. |

## Scans (2026-12-04)

- **Dependencies:** `npm audit --omit=dev` at the repository root found 0 vulnerabilities, and the platform-server
  workspace found 0. `npm audit` (all) found 2 high: `vite` (launch-editor and dev-server file exposure advisories) and
  `source-map-js` (event-loop DoS from a crafted source map). Both are development tooling only (see D-1).
- **Secrets:** gitleaks is not installed on this machine. `npm run security:scan` (`scripts/security-scan.mjs`) matched
  credential shapes against all 195 text files in the package and found none. Seven made-up connection URLs with passwords
  in tests (five existing, two in the scanner's own test) are excused because those tests prove such URLs are refused,
  redacted or detected; no other kind of match is ever excused. The package's git history was
  searched for private-key blocks and cloud, GitHub, Slack, Stripe and Google key shapes, with 0 hits. The repository's
  Gitleaks job (`.github/workflows/secret-scan.yml`) remains the check of record.
- **Licences:** `scripts/security-scan.mjs` follows the runtime dependency closure through `node_modules`. It found 22
  packages: 14 third-party (12 MIT: `pg` and its drivers, `postgres-*`, `pgpass`, `xtend`; 2 ISC: `pg-int8`, `split2`) and
  8 workspace packages (7 `UNLICENSED`, 1 with no field, see L-1). Nothing is copyleft and nothing is unresolved.
  `src/security-scan.test.js` keeps both scans in `npm test`.

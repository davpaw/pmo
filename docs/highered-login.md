# HigherEd login and passkeys

Standard login is the institution's own: the authorization-code flow with PKCE against the college's identity provider (OIDC;
SAML is federated at the provider). A **passkey** lets a person sign back in with the device's own face, fingerprint or PIN. It
never replaces the standard login: it can only be turned on after one, and it expires into one.

## What the platform keeps

The device keeps the biometric. The browser sends the platform a public key and, at sign-in, a signature. The platform never
receives, stores or logs a face image, a template or a measurement. For each passkey it keeps the credential id, the public key,
the signature counter, the transports, a label, when it was made and last used, and the identity it signs in as (person id,
institution subject, email and the provider group names the role map turns into roles).

## Routes (on when `PLATFORM_PASSKEY_RP_ID` is set)

| Route | Who | What |
| --- | --- | --- |
| `POST /v1/platform/auth/passkey/register/options` | a session made by the standard login within the recent-login window | challenge and WebAuthn options (attestation none, user verification and resident key required) |
| `POST /v1/platform/auth/passkey/register/verify` | the same person | verifies the device's answer and stores the passkey |
| `POST /v1/platform/auth/passkey/login/options` | anyone (rate limited) | challenge for any passkey this site made |
| `POST /v1/platform/auth/passkey/login/verify` | anyone (rate limited) | verifies the signature, then starts the same kind of session as the standard login (`method: passkey`, no step-up) |
| `GET /v1/platform/auth/passkeys` | signed in | this person's passkeys, without key material |
| `POST /v1/platform/auth/passkeys/remove` | signed in | removes one of this person's passkeys |

A refusal carries `error.details.reason`, a short code naming the check that failed: `standard_login_required`,
`recent_login_required`, `too_many`, `challenge`, `response`, `verification`, `unknown_passkey`, `relogin_required`, `revoked`,
`no_mapped_group`, `identity_changed`, `session`. The front end sends the person to the standard login for any of them.

## Settings

| Variable | Meaning | Default |
| --- | --- | --- |
| `PLATFORM_PASSKEY_RP_ID` | the college sign-in domain, such as `login.college.edu`; unset leaves passkeys off | none |
| `PLATFORM_PASSKEY_ORIGINS` | comma-separated https origins on that domain | the sign-in redirect origin |
| `PLATFORM_PASSKEY_RP_NAME` | name the device shows | `HigherEd` |
| `PLATFORM_PASSKEY_RECENT_LOGIN_SECONDS` | how recent the standard login must be to enroll (60 to 3600) | 600 |
| `PLATFORM_PASSKEY_RELOGIN_DAYS` | days before the standard login is needed again (1 to 365) | 30 |

A passkey has no shared secret to rotate. Remove it (the person, or an administrator revoking the person), or change the
relying-party id, which makes every enrolled passkey unusable until people enroll again. Setup coverage is step 3.4.10.

## Revocation

Revoking a person (`POST /v1/platform/auth/revoke`) or an LMS link removes their passkeys, and a passkey sign-in also asks
whether a revocation came after the passkey was made. Roles are the saved provider groups mapped through today's role map, so
a role-map change applies at once; a group change at the provider applies at the next standard login.

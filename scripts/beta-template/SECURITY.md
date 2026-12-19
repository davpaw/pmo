# Security

This software handles student records, so please report problems privately.

## Reporting a vulnerability

Do not open a public issue. Report privately:

- **Once this repository is public:** use GitHub's private vulnerability reporting (the repository's **Security** tab, **Report a vulnerability**).
- **Until then, while it is private:** GitHub offers no private reporting on a private repository, so tell the repository owner directly through
  GitHub (a message to the owner, not an issue or a pull request comment).

Include what you found, how to reproduce it and what it could expose. You will get an acknowledgement, and we will tell you when it is
fixed and credit you if you wish.

## What to expect from the code

- Sign-in is delegated to your identity provider (OpenID Connect). The local stand-in provider is for working offline and is refused in
  production, off loopback and beside real provider settings.
- Development tokens exist for local mode only and are off whenever sign-in is configured.
- Every action that changes a record is written to a hash-chained audit ledger. Outside local mode the ledger must be signed
  (`PLATFORM_AUDIT_HMAC_KEY`) and checkpointed outside the data directory.
- Secrets are never stored by the platform: setup records references and says how each is rotated.
- `packages/platform-server/THREAT-MODEL.md`, where present, lists the threats considered.

## Operating it safely

Put TLS in front of the platform before exposing it. Keep keys in a secret store, rotate them as setup describes, and do not run with
`NODE_ENV` unset on a public host.

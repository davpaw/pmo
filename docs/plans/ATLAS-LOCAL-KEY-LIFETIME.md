# Local Atlas administrator key lifetime

Owner follow-up 2026-12-14: the eight-hour local key expired between development sessions. Make newly issued local Atlas demonstration keys last 30 days by default. This applies only to the explicitly local `atlas:key --local-demo` issuer. Keep generic platform bearer-token defaults and browser session idle/absolute limits unchanged.

Provide an optional integer `--ttl-days` from 1 through 90; reject invalid values before creating a file or changing the registry. Never allow an unbounded key. Print only the output file reference and expiry, never the credential value. Keep owner-only file permissions and hash-only registry storage. Existing current-role checks, local-only/production refusal and rotation/revocation behavior remain mandatory.

Setup and onboarding must explain the difference between credential validity and browser session duration, the bounded local default and override, and renewal/rotation through a new private file. Record secret references only. Do not alter or rotate the currently working user's credential as an automatic implementation side effect: that would invalidate their active session. A later operational replacement needs an explicit decision to sign in again.

Verify default/custom expiry, invalid input without writes, permissions, rotation/revocation and unchanged generic-token/session limits using isolated temporary stores. The dedicated key-entry screen already exists for structured authentication; no new screen or permission is introduced.

# Architecture

## Parts

- **Platform server** (`packages/platform-server`, started by `scripts/serve-platform.mjs`): the one back end. It serves the login page,
  authenticates people (OpenID Connect, optional passkeys), decides roles, enforces access policy, writes the audit ledger and exposes each
  module's reads and actions under `/v1/platform/...`. Data lives in files under `.data/` or in PostgreSQL.
- **Modules** (`packages/<domain>`, one per area such as admissions, enrollment, student-records, finance-operations, dorms, safety): each
  owns its rules and services and publishes entities and actions the platform serves. Modules do not import each other's internals; they
  share contracts in `src/contracts`.
- **Module screens** (`packages/ui-<name>`): the screens for one module, built on the shell and shared components.
- **Web app** (`packages/ui-suite`): composes the module screens behind one shell with role-aware navigation.
- **Shell and shared pieces** (`ui-kernel`, `shared-ui`, `shared-personalization`): layout, components, and preferences (language, locale,
  accessibility) that every screen respects.
- **Setup** (`packages/setup-orchestrator`, `customer-onboarding`): lists everything a deployment must configure and records secret
  references.
- **Planning tool** (`packages/pmo`): the plan, scope and checks for contributors.

## How a request flows

1. A person opens the login page (the one front door) and signs in with the identity provider; the platform sets a session cookie.
2. The web app asks the platform for what the person's roles allow; navigation shows only that.
3. A read or action goes to the platform, which checks the session, role and access policy, calls the module, and records the result in
   the audit ledger.

## Where to extend

Add a module as a new package with its own `package.json`, contracts in `src/contracts`, read and action handlers wired in
`scripts/serve-platform.mjs`, and a screens package. Add its configuration to `setup-orchestrator` in the same change.

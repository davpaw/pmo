# HigherEd

An open-source platform for running a college: admissions, registration, records, aid, finance, housing, safety and the rest, built as
separate **modules** that share one platform server, one sign-in and one shell. You clone it, start it and build on it.

## Quick start

You need Node 24 or newer (`.nvmrc` pins it) and npm. Nothing else is installed globally.

```
git clone <this repository>
cd <the folder>
npm install
./start.sh
```

`./start.sh` starts the platform API and the web app, waits until each answers, and prints one address:

```
http://127.0.0.1:8787/v1/platform/auth/sign-in
```

Open it. That is the login page. Until you connect your own identity provider it signs people in with a local stand-in that has a seed
person for each role, so you can see every module without any account. `./stop.sh` ends exactly the processes `start.sh` began and
nothing else. `npm start` and `npm stop` do the same.

Face unlock (a passkey) can be offered after sign-in; see `docs/highered-login.md`.

## The one front door, and the utilities

There is **one front door**: the login page above, served by the platform. Everything a person uses is reached after signing in.

Utilities have their own commands and are not a second app:

| Command | What it is for |
| --- | --- |
| `npm run platform:migrate` | Create or update the database tables when you use PostgreSQL (`HIGHERED_DATABASE_URL`). Without it the platform keeps its data in files under `.data/`. |
| `npm run pmo -- status` | The planning tool (`packages/pmo`): the plan, steps and checks for this repository. |
| `npm test` | Every test group, then the coverage check. |

## Configuration

Copy `.env.example` to `.env.local` and fill in only what you need. `.env.example` lists names only, never values. Keep keys and tokens in
`.env.local` or your secret store; `.env.local` is never committed. Connecting your identity provider is the `PLATFORM_OIDC_*` group,
described at the top of `scripts/serve-platform.mjs`. The `packages/setup-orchestrator` package lists everything that needs setting up, and
records secret references, never values.

## Layout

| Where | What |
| --- | --- |
| `packages/platform-server` | The platform API: sign-in, sessions, roles, audit ledger, records, the login page. |
| `packages/ui-suite` | The web app that composes the module screens. |
| `packages/ui-kernel`, `packages/shared-ui`, `packages/shared-personalization` | The shell, shared components and preferences (locale, language, accessibility). |
| `packages/ui-<name>` | The screens of one module (registrar, advisor, aid, ...). |
| `packages/<domain>` | One module's rules and services (admissions, enrollment, student-records, finance-operations, ...). |
| `packages/setup-orchestrator`, `packages/customer-onboarding` | Setup and onboarding. |
| `packages/pmo` | The planning tool. |
| `src/contracts` | Contracts shared by modules (roles, policies, events). |
| `scripts` | The server entry point, the test runner and validators. |
| `docs` | Architecture and design notes. |

See `docs/ARCHITECTURE.md` for how the parts fit together.

## Contributing and security

Read `CONTRIBUTING.md` before opening a pull request. Report a vulnerability as `SECURITY.md` describes, not in a public issue.

## Licence

Apache License 2.0; see `LICENSE` and `NOTICE`.

# Contributing

Thank you for helping. A few rules keep the platform safe to run on a college's data.

## Set up

```
npm install
./start.sh     # the login page address is printed
./stop.sh
```

Node 24 or newer is required.

## Make a change

1. Branch from `main`. Never commit to `main` directly.
2. Keep one change to one purpose, and keep it inside the package it belongs to. Import another package only as `@highered/<name>` and
   declare it in your `package.json`; a relative import may not leave its package (except `src/contracts`).
3. Run the tests for what you changed, and the whole group that contains them:
   `node scripts/test-groups.mjs run <group>` (groups are listed by `node scripts/test-groups.mjs list`), or `npm test` for everything.
4. Open a pull request. CI runs every test group, the validators and a secret scan.

## Rules that are checked

- **No secrets in the repository.** Configuration goes in `.env.local` or a secret store; `.env.example` lists names only. Setup records a
  reference to a secret, never its value, and says how to rotate it.
- **Anything new that needs configuration** (keys, tokens, addresses) is added to `packages/setup-orchestrator` in the same change.
- **Deciding who may sign in or what a person may do is never left to a model.** It is decided by rules and recorded in the audit ledger.
- **User-facing text** goes through the data dictionary and the locale and preference system; do not hard-code strings or formats.
- **Changes to screens** need a described or sketched design agreed first, and must work with the shared preferences (language, locale,
  accessibility).
- The plan tool (`npm run pmo -- status`) shows the plan of record in `packages/pmo/data/plan.json`.

## Conduct

Be kind and be specific. Disagree about the work, not the person.

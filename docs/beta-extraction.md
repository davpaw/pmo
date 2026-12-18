# Beta core extraction

This repository is **alpha**. **Beta** is a new repository that holds only the core: the platform, the shell, identity, setup and every
domain module, with one front door, one start script and one stop script. Alpha keeps the design, marketing and demo work and the plan
history. This page explains the manifest that decides what moves (step 7.11.1). The extractor (7.11.2), the start and stop scripts
(7.11.3) and the open-source layout and private repository (7.11.4) build on it.

## The manifest

`docs/beta-core-manifest.json` lists every tracked path once, as one of:

| Class | Meaning |
| --- | --- |
| `core` | Comes into the beta repository. |
| `alpha-only` | Stays in this repository. |
| `removed` | Never published: generated, private or obsolete. |

The most specific entry wins, so `src` is alpha-only and `src/contracts` is core. A core entry can also carry:

- `exclude`: paths inside it that do not come over (for the PMO, the alpha plan history and archives).
- `generated`: the excluded paths the extractor writes fresh (the PMO's `plan.json` and `catalog.generated.json`), so importing them is allowed.

`rewrites` lists core files that reach an alpha-only path today and must change in the extractor or a later step. A rewrite that no longer
has a reason to exist is an error, so the list cannot go stale.

## The check

```
node scripts/validate-beta-manifest.mjs [--pilot] [--json]
```

It exits non-zero when a tracked file has no entry, an entry matches nothing, a package has no entry of its own, or a core file reaches an
alpha-only or removed file (a declared dependency, an `@highered/` import or a relative import) that is not a listed rewrite. It prints the
files it will leave out, the rewrites, and every use of the word *pilot* in core files. `scripts/validate-beta-manifest.test.js` runs it
against the real manifest, so a new package or file in alpha needs an entry in the same change.

## What the owner chose

- Core is the platform, shell, identity and setup plus **every domain module** and its UI package: 72 of the 77 packages.
- Alpha-only: the marketing pages (`index`, `features`, `ai`, `platform`, `policy`, `workflow`, `integration`, `demo`), the root demo app
  (`src`, except `src/contracts`, `src/integrations`, `src/portal-data*` and the dining catalog service that core imports), `ui-prototype`,
  `suite-showcase`, `student-portal`, `student-shell`, `module-launcher`, the alpha plans, audits, reports and prototypes under `docs`,
  the alpha agent prompts and student-lifecycle notes under `.github`, the alpha launcher scripts, and the demo and mockup validators.
- Removed: a tracked `.env` (prohibited by the alpha rules; it must also leave alpha's index), `.run` and `integrity.lock.json`.
- The PMO comes with a new, trimmed `plan.json` that holds only beta steps.
- `synthetic-data` and `simulation` stay core because `platform-server`, `agent-runtime` and every domain service read them.

## What must be rewritten

- `packages/shared-ui` depends on the alpha-only `student-portal` in `package.json` and in `render-safety.test.js` (its list of web surfaces).
  The beta drops the dependency and names only beta packages.
- The root `package.json`, `package-lock.json`, `README.md`, `AGENTS.md`, `.env.example`, `.gitleaksignore` and the CI workflows are
  regenerated or trimmed for beta by the extractor.

## Pilot becomes module

The beta has modules, not pilot modules. The check counts about 1,100 uses of the word in about 140 core files:

| Kind | What changes |
| --- | --- |
| file or folder names | `pilot-roles.js` and its tests (`src/contracts`, `ui-kernel`, `platform-server`), `student-health/src/pilot-data.js`, `pilot-workflow.js` |
| package descriptions and ids | the descriptions of about 26 packages, which start with "Pilot module:" |
| source code and ids | identifiers, constants and comments |
| tests | test names and fixtures |
| copy and dictionary text | text people read |
| docs and config | `src/contracts/module-atlas.generated.json` (about 400 uses), `pmo/data/modules.json`, `project.json` and others |

Run `node scripts/validate-beta-manifest.mjs --pilot` for the file list. Renaming a stored id or a dictionary key can break saved data and
tests, so step 7.11.2 renames with the beta test suite running in the output.

## Findings to act on in alpha

- A `.env` file is tracked in this repository. The alpha rules prohibit it. Remove it from the index on its own step and rotate anything it
  held; the manifest keeps it out of beta either way.

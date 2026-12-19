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
- Removed: `.run` and `integrity.lock.json`. A tracked `.env` used to be listed here; step 6.1.96 took it out of alpha's index and ignores it, and the extractor still refuses any `.env` in its output.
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

## The extractor

```
node scripts/extract-beta.mjs <empty-output-dir> [--install] [--test]
```

It reads the manifest and writes the beta tree to a new directory outside this repository (it refuses an output inside it, or one that is
not empty), then makes one commit with a fixed author and the date of the alpha commit, so the same alpha commit always gives the same tree.
It never pushes. Step by step:

1. Runs the manifest check and stops if it fails.
2. Copies the core files, minus each entry's `exclude`, minus its own tooling (`scripts/extract-beta.mjs`, `scripts/validate-beta-manifest.mjs`
   and their tests, which read the alpha-only manifest). Drops `package-lock.json` (npm writes the beta's).
3. Renames **pilot to module** in every path and every text file. A short table of specific names comes first (`pilot-grade` becomes
   `beta-grade`, `pilotPackage` becomes `uiPackage`, `pilotPages` becomes `uiPages`, "Pilot module: " becomes "Module: "), then the general
   rule: `Pilot`, `PILOT` and a lower-case `pilot` that starts a word (so `copilots` is left alone).
4. Rewrites what must change beyond the rename: the root `package.json` (drops scripts whose command runs something that did not come over,
   and the dependency on `student-shell`), every package's alpha-only workspace dependencies, `.gitleaksignore` (drops entries for files that
   did not come over), the module registry (drops the student portal and shell), and a few tests that read alpha-only files (listed in
   `PATCHES` in the script; each must apply, so a change in alpha is noticed). Tests that guard against the word *pilot* keep their guard: the
   word in their patterns is written `p[i]lot`.
5. Cuts the PMO's data to the beta: `project.json`, `modules.json` and `guardrails.json` lose what points at alpha-only packages and scripts (a
   guardrail whose test did not come over becomes a manual rule), and the plan is a new one with two beta steps. It then installs the
   packages (no lock file is written) and runs `pmo build` and `pmo validate` in the output, so the PMO catalog describes the beta only; some
   packages describe themselves from code that imports third-party packages, so a catalog built without an install is stale.
6. Refuses the tree if any path or file still says pilot, if a file that must not be published is present (`.env`, `dist`,
   `integrity.lock.json`), or if the secrets scan finds a private key (with a body), cloud or GitHub token. It uses Gitleaks-style patterns built
   in, because Gitleaks is not required to be installed. It names the file and kind, never the value.
7. Writes the beta's own files from `scripts/beta-template/` (7.11.4), replacing any alpha file at the same path: `README.md`, `LICENSE`
   (Apache-2.0, chosen by the owner) and `NOTICE`, `CONTRIBUTING.md`, `SECURITY.md`, `AGENTS.md`, `docs/ARCHITECTURE.md`, `start.sh`, `stop.sh` (7.11.3) and
   `.github/workflows/ci.yml`. The alpha `CODEOWNERS` and the PMO guard, upstream and release workflows stay in alpha; the secret scan
   workflow comes over. `.env.example` lists names only, and a test fails if a key, token, secret or password name has a value.
8. With `--install` or `--test` it keeps the installed packages; with `--test` it also runs every beta test group there.

## Publishing the private repository (7.11.4)

The extractor never pushes. The owner confirms the repository name, and that it is private, before anything is created. The steps are:
extract into an empty directory, read the secrets-scan result, then `gh repo create <owner>/<name> --private --source <dir> --push`. Making it
public is a separate decision. Alpha records the address and the alpha commit it was extracted from in the plan step that did the publishing.

What was left out of the beta because it only makes sense in alpha: the PMO tests that assert alpha plan content, the alpha plan history,
the root tests of the demo app, and the tests that read `docs/plans`, alpha rollout plans, the suite showcase or the alpha plan commands. All are
listed with reasons in the manifest.

## Findings to act on in alpha

- **A failing test on main.** `packages/shared-ui/src/escape-guard.test.js` fails since step 3.4.11: the front door page has a private escape
  function (G-010). The 3.4.11 checks ran only the packages it changed. Step 3.4.12 fixes it; the beta test run is clean only after that merges.
- Done in step 6.1.97: the catalog server's course data now ships as `packages/catalog/data/pitt-catalog-model.json.gz` (the same bytes as the file it used to read outside the repository), so the catalog API test comes over to the beta. `PITT_CATALOG_SOURCE` still points it at other data.

- Done in step 6.1.96: the `.env` file that was tracked here held only `VITE_` flags and an empty `VITE_AIROUTER_API_TOKEN`, so nothing needed rotating. It is out of the index and ignored; its history stays.

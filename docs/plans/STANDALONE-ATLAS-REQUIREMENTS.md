# Directly runnable Module Atlas

Owner request, 2026-12-13: “make atlas a directly runnable package”.

## Outcome

Create `packages/module-atlas` (`@highered/module-atlas`) from the working Atlas in `packages/ui-suite`. From the repository root, `npm run dev:atlas` opens Atlas directly at `http://localhost:5200/`; workspace-local `dev`, `build`, `preview` and `test` commands also work. Preview uses port 4200. Both ports are strict and are unused in the current PMO catalog. A running suite or platform server is not required for local demonstration mode.

## Extraction

Move the Atlas view, its state labels and Atlas-specific styles and tests into the package. Export its host view and any state-label helpers still used by the suite through declared package exports and dependencies. Keep the suite's `#/atlas` route working against that same implementation. Preserve the generated contract in `src/contracts/module-atlas.generated.json`; do not fork the data or duplicate the renderer. The standalone entry must not import `suiteModules` or load all role packages merely to display Atlas.

The kernel currently requires a role module even when displaying a host view. Add narrowly tested support for a host-view-only entry if needed, retaining existing role-host behavior and access restrictions. Do not invent an Atlas platform role or use a fake role to get through initialization. Production/platform mode must retain the existing audience restriction and hide delivery details; an unauthorized user cannot bypass it using the standalone URL. Demo mode displays the existing snapshot with its provenance, not a claim of live service health.

Preserve all five layouts, filters, state toggles, cell/module/package drawers and plan-command drafting. Links to suite screens must reach the suite rather than becoming broken local routes. Any required suite location uses existing setup conventions, with defaults for local use and no new secrets. The standalone page retains theme, language, text size and motion preferences, keyboard access, focus restoration, responsive layout and right-to-left support (G-036).

The existing matrix is the intended interaction: comparing many roles and modules visually is the concrete reason for this screen (G-037). This change packages that interaction; it introduces no new domain actions or permissions.

## Integration and scope

Add root `dev:atlas`, `build:atlas` and `preview:atlas` aliases, declare workspace dependencies and update only the required lockfile entries. Register the package/ports with the PMO catalog and existing local launcher discovery. Record local locations in setup-orchestrator using existing configuration conventions; no credentials are needed. Refresh `catalog.generated.json` after the package exists. Add the package to the Atlas package inventory/UI-rendering declarations and keep generated data current. Runtime code must not import PMO source.

## Verification

- Run package tests and build: `npm --workspace @highered/module-atlas test` and `npm run build:atlas`.
- Run suite Atlas/state-label regressions and affected kernel host and authorization tests; verify the suite build.
- Start `npm run dev:atlas` locally and exercise initial load, a filter, a layout switch and a drawer in a real browser. Check narrow layout, keyboard closure/focus return, enlarged text and right-to-left.
- Verify a standalone production build does not load the suite role-module graph; verify authorized and denied platform entry explicitly.
- Run `npm run pmo:build`, `npm run pmo:validate`, `npm run pmo -- check --for-pr`, and Atlas registry verification. Record any pre-existing failures separately rather than weakening checks.

## Existing delivery blocker

At planning time PR #1133 and its preceding merged PR #1132 have failing quality groups. Run 49155634968 identifies existing root failures in showcase service coverage, Atlas package/epic validation, the review-workspace module scope and customer-onboarding metadata provenance, plus auditor UI and provost snapshot failures. These are tracked by 6.1.74; they are not permission to bypass required checks or to fold unrelated repairs into this extraction. The existing 6.1.74 worktree and other unfinished work remain owned by their current branches.

During implementation, `node scripts/build-module-atlas.mjs --check --registries` still fails with the same three package mapping errors: epics 8.77 and 8.79 have multiple packages in their first steps, and root-app has both epics 8.4 and 8.78. The existing generated Atlas snapshot is retained rather than hand-edited. The refreshed PMO catalog does include module-atlas and its ports; refreshing Atlas's own generated package inventory remains part of the existing 6.1.74 repair. Focused standalone, suite Atlas and kernel host-view tests verify the extraction independently of that stale snapshot.

Owner follow-up: simplify local sign-in to Ian Admin as the default and do not list other accounts. Keep platform authentication, rather than switching Atlas to a demo-only login. The local proxy preserves the browser origin through the simulated provider and the backend-advertised callback. The standard form has one readonly account and one Sign in button, and requests no password for the simulated provider.

The actual local service also returned `ACCESS_POLICY_CORRUPT`: its stored publication was from a later fixture generation than the publication recorded in its valid audit chain. At the owner's request, restore only the original published row whose policy hash and publication receipt exactly match that ledger. The verified policy comes from commit `a68439bf`, with 45 rules and binding `79beb87b291f313ff887a2783e5e914b41af28ea0b317cb6145abb47337b2c6f`. The receipt remains `c368f82e2c7dacf0c42bfa1b63dfeadb7b3d801cebb01a313698b247123f72b8`. Retain the before-state and verification evidence privately under `.data/demo-suite/repairs/`; retain existing drafts and audit history. This restores existing reviewed authority without new grants or a policy fallback. The live browser check now completes Ian's sign-in and reaches Atlas, and the actual session endpoint returns 200 with the ledger still valid.


### Admin key challenge delivery (8.80.2)

The current entry supersedes the earlier passwordless simulated-Ian flow: requesting Atlas opens a native, labeled secret-key dialog immediately. Ian Admin is a local presentation default, never an identity claim. Only a person-bound credential verified at POST `/v1/platform/atlas/session` can establish an Atlas session; GET on that path rechecks key proof, expiry, revocation, current institution-admin role and policy integrity. Ordinary demo cookies and frontend development tokens cannot silently open Atlas. Missing service, failed policy checks, cancellation and offline state keep the destination closed.

For a running **local demo** with platform session signing and the seeded Ian person, issue a key with `npm --workspace @highered/platform-server run atlas:key -- --local-demo --data-dir <running platform data directory> --out <new private file>`. The issuer writes an owner-only file and a hash-only registry entry, never prints the value, and rotates previous Ian registry credentials and their Atlas sessions. Read the file locally and enter the key only in the dialog. It expires after eight hours by default. Local credentials are refused in production or off-loopback mode. Never use the file issuer against production or a store protected by production encryption.

For an institution, use its configured person-bound bearer authority and platform session signing. The authority must support revocation and bounded credentials; setup keeps only a vault reference. Rotate at the authority, revoke the person through POST `/v1/platform/auth/revoke` with `credential-rotation`, update the reference, and verify both the old key and old Atlas cookie fail. The setup `atlas-access` adapter and customer-onboarding activation checklist require authority, role, signing, healthy policy, transport and rotation verification before activation. The adapter emits configuration for review and performs no activation or grants.

The registry contains only SHA-256 credential hashes, person identifiers, roles, issuance/expiry and revocation metadata; it uses the existing protected records store. It is authentication infrastructure like access-sessions, rather than a domain entity. Existing record-envelope encryption seals the person identifier outside local mode; no dictionary bypass is added to business data paths. The password field is immediately cleared after submission and is excluded from draft storage; no secret enters URL, public environment, browser storage, UI state or audit payload.

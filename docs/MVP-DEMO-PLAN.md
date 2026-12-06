# MVP Plan — Comprehensive Demo

**Status:** draft for review · **Scope:** what it takes to demo HigherEd end to end
**Premise:** the breadth is already built. What's missing is coherence.

**Update 2026-12-05:** the demo surface is ui-suite, the frozen surfaces and the shared vocabulary are in [EXPERIENCE-PACKAGE-DECISION.md](EXPERIENCE-PACKAGE-DECISION.md#demo-surface-frozen-surfaces-and-vocabulary). Sections below that describe the root app or student-portal as demo-ready are historical.

---

## 1. The finding that shapes this plan

This repo already contains more demo material than most products at launch:
49 mock domain models, 18 student/institution domains, 8 integration clients,
four working front ends, and — critically — **seven personas that already span
the entire student lifecycle**:

| Persona | Sample user | Lifecycle position |
| --- | --- | --- |
| Guest explorer | Jordan Kim | pre-application |
| Recruit candidate | Nia Carter | prospect |
| Incoming enrollee | Mateo Brooks | applicant → admitted |
| Full-time student | Priya Shah | active student |
| Work-study staff learner | Ariana Lee | student **and** staff (role overlap) |
| Educator | Dr. Elena Park | teaching side |
| Institution admin | Marcus Bell | governance side |

A persona switcher, hash routing (`#section/item/child`), and a persisted
`highered-scenario` key are all already implemented in the root app.

**So the MVP is not "build more features." It is "connect what exists into one
believable journey."** Every phase below is integration, hardening, or
consistency work. No new domain functionality is required for a strong demo.

---

## 2. Current state — measured, not estimated

### Demo-ready today

| Surface | Size | State |
| --- | --- | --- |
| `packages/student-portal` | 11.3k lines | **Strong.** 5 contrast-validated themes, 82-token design system, verified XSS-safe, 23 tests |
| `packages/campus-life` | 1.2k lines | **Good.** Authoring → AI screen → approval → auto-expiry. XSS fixed, config extracted, stylesheet wired (see §8) |
| `packages/file-ingestion-manager` | 2.0k lines | **Good.** File intake with real parsing (CSV/TSV/JSON/ZIP), bounded uploads, auto header resolution, 11 tests |
| `src/main.js` (root "Opening Portal") | **13.8k lines** | **Broad but fragile.** 4 surfaces, 18 domains, recruiting workbench, campus visualizer, campaigns, gradebook, lifecycle simulation. **Zero tests.** |
| 10 manifest packages | 13–120 lines each | Declarative only — no runtime. Contract-validated |
| `src/portal-data.js` | 5.0k lines | The data foundation. 49 models. Solid |

### The numbers that matter

| | Root app | student-portal |
| --- | --- | --- |
| Lines in one file | 13,805 | 4,597 |
| Template interpolations into `innerHTML` | 2,147 | ~110 |
| `escapeHtml` calls | 19 | 40+ (verified exhaustive) |
| **Unescaped user-data interpolations** | **101** | **0** |
| Literal colours in CSS | 227 | 1 |
| Design tokens declared | 21 | 82 |
| Tests | **0** | 23 |

---

## 3. The four gaps that block a *comprehensive* demo

### Gap 1 — Four apps that cannot run together — **resolved, see §8**
Three of the four preview on **port 4173** and collide. Dev ports are 3000 /
5173 / 5173 / 5173 — also colliding. There is no shared navigation, so a demo
means manually starting servers and switching browser tabs. A comprehensive
demo has to be one URL.

### Gap 2 — No shared state, so no hand-offs
There is **no backend and no network call anywhere in the repo** — everything is
mock data plus `localStorage`, in 20+ independently namespaced keys. A student action in student-portal is invisible to campus-life and to the staff surfaces.
Every compelling higher-ed demo is a *hand-off* — a student hits a registration hold, aid resolves it, the registrar sees it clear. Today nothing crosses.

Notably the root app already keeps its own `highered-student-portal-state` key, so student state is duplicated rather than shared.

### Gap 3 — Three unrelated theming systems
- Root app: 21 vars, 227 literal colours, its own presets (Midnight, Forest, Sunset, High Contrast)
- student-portal: 82 tokens, 5 themes, contract-enforced, AA-validated
- campus-life / file-ingestion-manager: local styles

Both the root app and student-portal define `--accent` with **different palettes**. Switching surfaces mid-demo visibly changes design language. The `@highered/shared-personalization` contract currently governs student-portal only.

### Gap 4 — The largest surface is the least protected
The root app carries **101 unescaped interpolations of user-writable fields** across 13.8k untested lines. This is the same vulnerability class already proven exploitable in campus-life and file-ingestion-manager (5 fields each, confirmed executing before the fix). A demo shown to outsiders should not ship a live
stored-XSS, and 13.8k lines with no tests cannot be changed confidently under demo-day pressure.

---

## 4. Phased plan

Sizing is rough, for one developer with AI assistance: **S** ≤ 1 day ·
**M** 2–4 days · **L** 1–2 weeks.

### Phase 0 — The demo narratives · **S** · ✅ confirmed

Two narratives, both using personas that already exist.

**Narrative A — "One hold, five points of view."** *(confirmed)*
Mateo (incoming enrollee) hits a registration hold. Follow it across: Mateo's portal → aid eligibility → the ingestion console receiving the registrar file that caused it → Ariana (work-study staff, showing the role-overlap guard rail) → Marcus (admin) seeing it clear on the governance dashboard.

Exercises student UX, the lifecycle model, file ingestion, role-based access,and institutional reporting — four surfaces, one story, no new features.

**Narrative B — "Enroll → register → go to class."** *(requested)*
The happy path, showing the product works when nothing is broken. Mateo moves from admitted to sitting in a class:

| Beat | Persona | Surface | On-screen proof |
| --- | --- | --- | --- |
| 1. Accept and matriculate | Mateo (enrollee) | `#student/enrollment` | Lifecycle stage moves `admitted → enrolled`; readiness checks clear |
| 2. Aid confirmed | Mateo | student-portal aid widget | Aid status `active`, no holds — the precondition registration checks |
| 3. Build a schedule | Mateo | `#student/registration` | Preferred plan plus a fallback, constraint-aware; peer-overlap view |
| 4. Submit registration | Mateo | `#student/registration` | Stage moves `enrolled → registered`; confirmation trace |
| 5. Day one | Mateo (student) | student-portal home | "Next class" card: course, time, building, room |
| 6. In class | Dr. Park (educator) | `#teacher-portal` | Roster shows Mateo; gradebook opens for the class |
| 7. Campus context | Mateo | student-portal message widget | Campus Life message for the same week appears in the feed |

Why this one matters: Narrative A demonstrates *exception handling*, which is where the product's judgment shows. B demonstrates *the ordinary path*, which is what an evaluator needs to believe first. B should be shown first.

**What B needs that A does not:** beats 1 and 4 require the lifecycle stage to actually advance and persist, and beat 5 requires the schedule chosen in beat 3 to be what the portal shows. That is a cross-surface state dependency, so **Narrative B raises Phase 2 from "nice" to "required."** A can be told with scripted fixtures; B cannot.

**Deliverable:** a beat sheet per narrative naming persona, surface, action, and the on-screen proof. B's beat sheet is drafted above.

### Phase 1 — One runnable thing · **M** · no decision needed
- ~~Assign non-colliding ports; add `npm run demo` to start every surface at once.~~
  **Done** — see §8. `npm run demo` builds and serves all four on 4170–4173.
- Unify entry: single shell serving each app under a route (`/`, `/portal`,
  `/campus`, `/ingest`), reusing the root app's existing hash router.
- Persona switch propagates across surfaces instead of resetting per app.

**Exit test:** one command, one URL, click through all four surfaces without touching a terminal.

### Phase 2 — One state layer · **M–L** · ✅ built

`@highered/demo-state` — one namespaced key, one schema, plus a
BroadcastChannel so surfaces open at the same time update live.

**The design constraint that shaped it:** `localStorage` and `BroadcastChannel`
are scoped to an *origin*, and a port is part of an origin. The four surfaces were running on 4170–4173, so they could share nothing — reading across ports
throws `SecurityError`, which I confirmed before building around it. Everything is now served from **one origin** by `scripts/serve-demo.mjs`:

| Surface | Path |
| --- | --- |
| Opening portal | `/` |
| Student portal | `/portal/` |
| Campus Life | `/campus/` |
| File ingestion | `/ingest/` |

```
npm run demo          # build all four, then serve them on one origin
npm run demo:serve    # serve without rebuilding
```

**The lifecycle stage is still derived, never stored.** Actions set the status flags the existing contract already reads, so no surface holds a second copy of the lifecycle rules. Every surface reads its student through `applyStudentOverride`, so all four agree.

Reads go through selectors and writes through named actions, so the storage layer can be swapped for HTTP later without touching a caller — which is the recommendation I made for the client-side-vs-backend decision, kept open.

**Scenarios** are complete starting states rather than diffs, so loading one twice gives the same result. `narrative-a` seeds Mateo's blocking hold; `narrative-b` seeds him admitted with nothing done yet. Every later beat is performed live, not seeded, so the hand-offs are real. A demo control bar in the shell gives the driver a scenario picker, the beats as buttons, a reset, and a
visible trace of what has happened.

### Phase 3 — One visual system · **M** · no decision needed
Extend the already-validated token contract outward. This is mostly mechanical and the method is proven — student-portal went from 192 literal colours to 1, and from 25/25/34 type/radius/shadow values to 8/8/7.

- Migrate root app's 227 literal colours onto the 82-token contract.
- Map its four presets onto the five validated themes (or retire them).
- Bring campus-life and file-ingestion-manager under the same tokens.
- Extend the existing contract test to all four surfaces, so drift fails the build.

**Exit test:** switching surfaces mid-demo shows no change in design language; the contract test covers every surface.

### Phase 4 — Harden the demo surface · **L** · no decision needed
- Convert the root app's render to the auto-escaping `html``  ` template from `@highered/shared-ui`, closing all 101 sites. The same conversion is already done twice, and its test caught two sites I had missed by hand.
- Split `src/main.js` (13.8k lines) along the seams that already exist — recruiting, campus map, campaigns, gradebook, lifecycle — enough to be navigable and testable, not a rewrite.
- Smoke test per surface: renders, no console error, no horizontal overflow, no XSS execution under a payload probe (the harness already exists).
- Code-split the 645 KB root bundle.

**Exit test:** payload probe reports zero executions on every surface; each surface has a smoke test; no file over ~2k lines.

### Phase 5 — Demo polish · **M** · no decision needed
- A guided stepper that walks the Phase 0 script, with a visible "you are here."
- Fix stale content: the root app still advertises "Student Portal — *Planned*" and "Institution Portal — *Planned*" when both exist.
- Presenter conveniences: reset, scenario jump, persona jump, speaker notes.
- One rehearsal pass on a clean machine and a fresh browser profile.

---

## 5. What I would cut from MVP scope

Say no to these unless the narrative actually needs them:

- **A real backend.** Phase 2's store gives the demo everything a server would, at a fraction of the cost. Revisit for a pilot, not a demo.
- **Auth / SSO.** The persona switcher is *better* for a demo — you can jump identities instantly, which is the whole point of "one shell, many identities."
- **Live integrations.** The 8 mock clients already produce realistic traces.
  Wiring real Jira/SIS/aid endpoints adds credentials, latency, and failure modes to a script that must not fail.
- **The remaining 10 manifest packages as runtime modules.** They are documentation and validated as such. Leave them declarative.
- **Full test coverage of the root app.** Target the demo path plus the security probe, not 13.8k lines of coverage.
- **Mobile polish outside student-portal.** student-portal is already responsive and verified at 390px. The staff/ops consoles are desktop tools; demo them on desktop.

---

## 6. Decisions I need from you

1. **The narrative.** Confirm "one hold, five points of view," or name the story you actually want to tell. *Blocks Phase 0, scopes everything.*
2. **Audience and format.** Live-driven by you, self-guided by them, or recorded? Self-guided raises the bar on Phase 5 substantially.
   **Decided 2026-10-24: live-driven.** A person presents and drives it, so no self-guided stepper or fail-safe reset is needed (the guided stepper 2.5.2 and the presenter tools 2.5.4 stay frozen with the rest of the demo until after the GA beta), and no video has to be re-recorded when the product changes. The demo control bar already gives the driver a scenario picker, the beats and a reset (§8). The demo is revisited on the real platform API after the beta.
3. **State layer.** Client-side store (recommended) or thin backend?
4. **Root app's fate.** Is the Opening Portal the demo's front door and shell, or is it one surface among four? This decides whether Phase 1 unifies *into* it or *around* it — a materially different amount of work.
5. **Date.** A fixed demo date changes sequencing: with under three weeks I would do Phases 0 → 1 → 3 → 5 and defer Phase 2's cross-surface sync to scripted fixtures.

---

## 7. What I can start now, with no decision

All of the decision-independent work is complete — see §8.

Remaining, in dependency order:

1. **Phase 2 — cross-surface state.** Now required rather than optional, because Narrative B depends on the lifecycle stage advancing and the chosen schedule surviving a surface change.
2. **Phase 3 — the root app's own token migration.** The other three surfaces are done. `src/style.css` still holds ~227 literal colours and its own four theme presets. A ratchet test now prevents that count from growing.
3. **Phase 4 — split `src/main.js`.** 13.8k lines in one file. No longer urgent for safety (the XSS is closed and 78 routes are covered), but still the main obstacle to changing anything quickly under demo pressure.
4. **Phase 5 — guided tour** driven by the two beat sheets. ✅ Built in the
   root demo bar: restart, direct-beat selection, persona jumps, surface links,
   visible “you are here” progress, on-screen proof, and presenter notes.

## 8. Guided beat sheets — built

The root demo bar is now a presenter console rather than a row of opaque
buttons. Select either narrative to load its deterministic starting state, then
use the stepper to keep the current beat, proof, speaker note, target surface,
and persona in view. Surface links open separately so the presenter console
does not lose its place. Narrative B’s first five controls still execute the
real shared-state transition; Narrative A is deliberately an investigation
through existing operational views.

### Narrative A — One hold, five points of view

| Beat | Persona | Surface | On-screen proof |
| --- | --- | --- | --- |
| 1. Student impact | Mateo | Student portal | Blocking registration hold, owner, and next step |
| 2. Rule context | Mateo | Opening portal · Finances | Aid eligibility explains why the hold fired |
| 3. Source provenance | Registrar operations | File ingestion manager | Governed registrar-status intake trace |
| 4. Guard rail | Ariana | Opening portal · Registration | Work-study learner and staff roles remain appropriately constrained |
| 5. Institutional outcome | Marcus | Opening portal · Compliance | Resolution is visible at governance scope without student-only detail |

### Narrative B — Enroll, register, go to class

Every beat is a real state transition through the existing lifecycle contract, verified end to end in a browser across two surfaces at once.

| Beat | Action | Portal shows | Shell shows |
| --- | --- | --- | --- |
| seed | `loadScenario('narrative-b')` | quiet home, next class | — |
| 1 accept + matriculate | `acceptOfferAndMatriculate` | *"You are enrolled and the final registration review is still open"* | trace: `enrollment.accepted` |
| 2 aid confirmed | `confirmAid` | still enrolled — clearing a hold must not move the stage | trace: `aid.confirmed` |
| 3 select schedule | `selectRegistrationPlan` | — | trace: `registration.plan_selected` |
| 4 submit registration | `submitRegistration` | *"Your schedule is confirmed and the term is active"* | **roster CHEM-201: 1** |
| 5 term starts | `startTerm` | quiet home — an active student has nothing outstanding | roster persists |
| 6 educator roster | consequence of beat 4 | — | Mateo on the course roster |
| 7 campus message | `publishCampusMessages` | approved message in the feed | trace: `campus.published` |

`smoke: narrative B hands off across surfaces` drives all of this in a real browser and asserts each beat, including that an **unapproved** campus message never reaches a student surface. It is the test that matters most for the demo, because it proves the hand-off rather than asserting it.

### Bugs found while wiring the beats

Four real defects, each blocking a beat:

1. **The lifecycle contract blocked its own documented transition.** The guard
   read `hasActiveTerm && lifecycleStage !== 'registered'`, which prevented *"Registered -> Active student after classes start"* — the one documented way into that stage — while promoting any *other* stage, a prospect with a stray flag included, straight to `active_student`. Beat 5 could not happen. Fixed to promote only from `enrolled` or `registered`, and the contract now has 12 tests where it previously had none.

2. **`applicant.nextAllowed` named a state that did not exist.** `'denied'` was referenced but never declared, so any code resolving it got `undefined` Added as a declared off-path terminal state, with `terminalStages` to distinguish "not yet there" from "off the forward path".

3. **The student portal hid every widget that needed attention.**
   `getWidgetSurfaceBuckets` routes *badged* widgets into the icon bucket so they surface — and the renderer then filtered them straight back out with `badge === 0`. A widget needing action was the one guaranteed not to render, the exact inverse of the portal's stated design. Fixing it took the home screen from 3 visible widgets to 7, and is what made beat 7 possible.

4. **The student message feed had no connection to Campus Life.** It was entirely synthetic, so nothing an author wrote could ever reach a student. campus-life now publishes on save and the portal reads a real channel — with approval as the publish boundary.

---

## 9. Already completed earlier

Two items were concrete bugs rather than plan candidates, so they are fixed.

### Port collisions — fixed
Only student-portal had a `vite.config.js`. The other three fell through to vite's defaults, so **three surfaces all previewed on 4173** and three shared dev port 5173. Whichever started second silently moved, making any written-down URL wrong.

Each surface now has a pinned port with `strictPort: true`:

| Surface | dev | preview |
| --- | --- | --- |
| Opening Portal (root) | 5170 | 4170 |
| student-portal | 5171 | 4171 |
| campus-life | 5172 | 4172 |
| file-ingestion-manager | 5173 | 4173 |

`scripts/demo.sh` builds and serves all four, prints the URL map, and health-checks
each one:

```
npm run demo        # build + serve all four (production preview)
npm run demo:dev    # serve all four with HMR
npm run demo:stop   # stop everything it started
```

Verified: all four answer 200 simultaneously and each serves its own app.

### Root-app smoke coverage — added
`src/main.js` had zero tests. It now has browser-driven smoke coverage that loads each surface for real and asserts: it renders against a recorded node-count baseline, a stylesheet is parsed, no stored payload executes, no `[object Object]` or raw tag text leaks into the page, and no uncaught error fires. Plus a sweep that walks **all 78 routes the app advertises** and fails if any renders nothing.

Chrome is located from `CHROME_PATH` or the usual install paths, and the suite skips rather than fails when no browser is present.

### Root-app stored XSS — fixed
Static analysis said 101 unescaped interpolations. A probe with schema-correct fixtures proved **7 fields executing** on `#student/records` — including two `</textarea>` breakouts, because `rosterText` and `ocrText` render inside a textarea.

The first attempt converted the whole render to the auto-escaping `html`` ` template. **It broke the app** — 89 `[object Object]` leaks, 560 markup fragments rendering as visible text, node count halved — because the scanner did not recurse into nested `${…}` interpolations, so most inner templates were never tagged. That was reverted.

The landed fix is surgical per-value escaping at 46 sites, matching what student-portal does. Result: 0 executions across all seven probed routes, no leaks, node counts unchanged. A static test enumerates the untrusted receivers and fields and fails if any reaches markup unescaped.

The two leak detectors were added to the smoke probe *because* of that failed attempt — the botched conversion had passed the old assertions.

### Two dead routes — fixed
`work-portal` and `institution/recruiting` rendered **zero nodes** and always had:

- `work-portal` threw `ReferenceError: index is not defined` — a `.map((step) => …)`
  callback whose body used `index + 1`.
- `institution/recruiting` threw a `TypeError` reading `selectedMapRegion.recruiterOwner`,
  a property that was computed on a different object and never existed there.

`institution/recruiting` is the largest workspace in the app: 0 → 2,132 nodes. All 78 routes now render.

### Token migration for campus-life and file-ingestion-manager — done
`tokens.css` moved to `@highered/shared-personalization`, which already owned the token *contract*, so contract and implementation now live together. All three non-root surfaces import it.

| | Before | After |
| --- | --- | --- |
| campus-life literal colours | 58 | 0 |
| campus-life local vars | 33 (old pre-refactor names) | 0 |
| file-ingestion literal colours | 25 | 0 |
| file-ingestion font-size / radius values | 9 / 4 | 5 / 3 |

campus-life also referenced `--line`, which nothing declared, so those borders rendered as nothing. Two visual defects surfaced and were fixed: the ingestion console's hero band had been flattened to a light surface by the migration (restored as the validated `--accent`/`--on-accent` pair), and its header chips stretched to 90px tall for 12px of text — a pre-existing flex `align-items`
default, not a regression.

Three new contract tests hold this in place: every surface's `var()` references must resolve against the contract, the three migrated surfaces must contain no literal colours, and the root app's literal count is ratcheted so it can fall but never rise.

### Stale roadmap content — fixed
The overview — the demo's first screen — advertised "Student Portal: *Planned*" and "Institution Portal: *Planned*" when both exist, and gave no visual distinction between statuses. The roadmap now lists six entries reflecting what is actually built, with Built / Planned / Scaffolded styled distinctly.

### campus-life had no styles at all — fixed
Its 593-line `src/style.css` was **never imported by `main.js` and never linked from `index.html`, at any commit in the repo's history**. The app has always rendered as unstyled HTML — one of four demo surfaces looking broken. Every other surface imports its stylesheet from `main.js`; this one was missing the line.

One import later it ships a 9 KB stylesheet and renders as designed. This is the kind of defect that only surfaces when you actually look at the app, which is why Phase 5 ends with a rehearsal on a clean machine.

---

## Appendix — evidence for the claims above

| Claim | How it was verified |
| --- | --- |
| Two proven stored XSS, since fixed | Payload probes against built apps: campus-life 5 hits → 0; file-ingestion-manager 5 hits → 0 |
| student-portal is XSS-safe | Same probe with payloads in every user-writable field and tampered stored state → 0 hits |
| Root app has 101 unescaped sites | AST-shaped scan of interpolations matching user-writable field names, excluding escaped wrappers |
| No backend | `fetch`/`XHR`/`WebSocket` absent from all source; only present in built vendor bundles |
| Port collisions | `vite.config.js` per app: preview 4173 × 3; dev 3000 / 5173 × 3 |
| Theme divergence | Root `src/style.css` and `student-portal/src/tokens.css` both define `--accent`, different palettes |
| Contrast validated | 5 themes × 37 token pairs, lowest AA-required pair 4.92:1, enforced by `shared-personalization` contract test |
| Test totals | `npm test` → 90 passing across 5 suites; root app contributes 0 |

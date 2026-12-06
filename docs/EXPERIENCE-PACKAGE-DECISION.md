# Experience package naming decision

Owner decision: 2026-12-02, superseding the 2026-11-27 decision. The owner chose ui-* as the replacement for pilot-* package names (npm names are lowercase, so “UI-*” is written ui-*). pilot-ui becomes ui-prototype so it does not collide as ui-ui. The 2026-11-27 decision for experience-* is withdrawn. The maturity term is prototype-grade (the non-blocking default); “pilot” remains the term for a customer trial.

The migration is step 5.2.5, after its own approved scope and prerequisite checks. This decision does not rename packages or rewrite completed PMO evidence. The release-only integrity lock must be updated on a separate release branch. Changes to current package paths must retain historical traceability.

## Migration inventory

| Current package | Replacement package |
| --- | --- |
| @highered/pilot-admissions | @highered/ui-admissions |
| @highered/pilot-advisor | @highered/ui-advisor |
| @highered/pilot-aid | @highered/ui-aid |
| @highered/pilot-applicant | @highered/ui-applicant |
| @highered/pilot-auditor | @highered/ui-auditor |
| @highered/pilot-campus | @highered/ui-campus |
| @highered/pilot-catalog | @highered/ui-catalog |
| @highered/pilot-executive | @highered/ui-executive |
| @highered/pilot-governance | @highered/ui-governance |
| @highered/pilot-health | @highered/ui-health |
| @highered/pilot-kernel | @highered/ui-kernel |
| @highered/pilot-lifecycle | @highered/ui-lifecycle |
| @highered/pilot-money | @highered/ui-money |
| @highered/pilot-operations | @highered/ui-operations |
| @highered/pilot-policy | @highered/ui-policy |
| @highered/pilot-programs | @highered/ui-programs |
| @highered/pilot-recruiting | @highered/ui-recruiting |
| @highered/pilot-registrar | @highered/ui-registrar |
| @highered/pilot-reports | @highered/ui-reports |
| @highered/pilot-requests | @highered/ui-requests |
| @highered/pilot-scheduler | @highered/ui-scheduler |
| @highered/pilot-services | @highered/ui-services |
| @highered/pilot-student | @highered/ui-student |
| @highered/pilot-suite | @highered/ui-suite |
| @highered/pilot-ui | @highered/ui-prototype |

## Prototype retirement

The owner also approved the 5.2.3 parity bar: all current pilot-ui journeys work through the platform API in the composed experience, with accessibility and role-isolation checks passing. The prototype stays frozen until that evidence is available. Step 5.2.3 records the retirement decision and date; this naming decision alone does not authorize deleting the prototype.

## Demo surface, frozen surfaces and vocabulary

Owner decision: 2026-12-05 (step 7.10.1). Evidence: docs/reports/DEMO-READINESS-ASSESSMENT-2026-12-05.md.

### The demo surface

**ui-suite is the one surface shown to buyers.** It is the only front end composed from the real role modules (`ui-kernel` and the `ui-*` packages) that reads the platform API. `suite-showcase` is the sales leave-behind and must read the same persona seed (step 7.10.6) so its figures match the suite.

### Frozen surfaces

A frozen surface gets no new features and is not shown to buyers. Banners and the enforced freeze are delivered by step 7.10.30.

| Surface | Why it is frozen | Retirement |
| --- | --- | --- |
| `packages/ui-prototype` | Fixture-only design study; its journeys are duplicated by `ui-student` and `ui-suite`. Already frozen by `project.json`. | Retirement timing was decided in 5.2.3 (archive only after all journeys work on the API with accessibility and role-isolation checks passing). The archive action has no step yet; remaining journeys without an API equivalent are listed in `docs/plans/PILOT-NEXT-DEVELOPMENT-STEPS.md`. |
| `packages/student-portal` | Fixture-only learner portal that duplicates `ui-student`. | Step 7.10.17 ports its themes, i18n and accessibility work, then retires it. |
| Root app role studios (`src/`) | Fixture-based studios that duplicate `ui-*` modules. The root marketing pages (`index`, `features`, `platform`, `ai`, `integration`) are not frozen. | None yet. |

### Vocabulary

Each term below has one meaning in plans, package descriptions, screens and sales material.

- **Portal**: the signed-in product for one audience, as in "student portal".
- **Suite**: the composed product, `ui-suite`, hosting every role module over the platform API.
- **Module**: one `ui-*` role package.
- **Shell**: the chrome and state around modules (`ui-kernel`); it holds no role logic. A package that has no screens is not a shell.
- **Demo**: scripted, seeded, resettable sales material with no production logic (`demo-state`, `serve-demo`).
- **Showcase**: a sales narrative with synthetic metrics (`suite-showcase`).
- **Prototype**: a frozen, fixture-only design study (`ui-prototype`); "prototype-grade" is the maturity term used above.
- **Pilot**: a customer trial only. It is not a package prefix and not a maturity label; legacy uses (for example the suite page title "Pilot suite") are replaced under steps 7.10.20 and 7.10.30.

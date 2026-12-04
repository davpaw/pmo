# Atlas gap coverage — December 4, 2026

Planning evidence for 5.2.29. Baseline: origin/main at 19efbf7, inspected with buildAtlas() from scripts/build-module-atlas.mjs before adding this backlog. No product source or permissions changed.

The current registry has 172 applicable cells: 21 live-api, 21 pilot-fixture, 34 demo-only, 87 no-screen-open-work, 9 gap. All 96 cells without suite screens now have individual decision steps, including the nine literal gap cells. The 87 cells with open module work also need explicit role outcomes; module-level open work is not proof that a role's screen is planned. Historical findings in MODULE-ATLAS-DESIGN.md used an earlier snapshot.

## AI-first design rule

G-037 records AI-first as the primary design rule for all 107 gap decisions. Begin with the user intent and assess an authorized conversation, contextual answer, actionable recommendation/proposal or existing shared view. A dedicated screen, role shell or top-level navigation destination requires a concrete task, accessibility, structured-input or visual-comparison reason. Missing Atlas screen coverage alone does not establish a need for more screens. Each step records the chosen interaction, the reason, existing authorized tool/data paths and the approval/policy/audit boundaries. Missing AI capabilities become explicit implementation steps. This follows [AI-Native Alignment Plan, Phase 6](../AI-NATIVE-ALIGNMENT-PLAN.md#phase-6--intent-first-experience): intent and the approval/exception inbox lead; module screens are justified drill-downs. Each decision requires a verifiable intent-to-outcome journey and G-036 coverage of dictionary, locale, translation and saved preferences. A valid outcome may intentionally leave the Atlas screen cell unchanged; do not relabel conversational delivery as a suite screen.

## Outcome rules

All new steps remain roadmap proposals. A missing screen is a finding to resolve, not approval to extend access. Each cell step must name an AI-first journey and implementation step, justify a dedicated screen when needed, reuse an existing shared view or reachable route, justify demo-only/excluded access, or correct overly broad scope. Role vocabulary stays with 5.2.28; inherited operator permissions stay with 7.4.7. Individual cell decisions depend on the relevant missing-role decision. The aggregate reconciliation remains 5.2.29. Decisions may be documented without changing runtime code; accepted builds need their own approved scope, tests and onboarding coverage.

## Missing suite roles

| Role | Step | Related existing work |
| --- | --- | --- |
| prospect | 8.1.3 | 5.2.28 |
| educator | 8.1.4 | 5.2.28 |
| health-staff | 8.1.5 | 4.6.1, 8.17.2 |
| staff | 8.1.6 | 5.2.28 |
| compliance-officer | 8.1.7 | 8.19.2 |
| proxy | 8.1.8 | 3.4.7, 3.4.8, 3.5.7 |

## Every cell without a suite screen

Baseline state is retained so adding a plan item cannot be mistaken for closing a gap. Outcome for every row: pending its decision step.

| Module | Role | Baseline state | Step |
| --- | --- | --- | --- |
| admissions | student | no-screen-open-work | 8.9.2 |
| admissions | registrar | no-screen-open-work | 8.9.3 |
| admissions | admin | no-screen-open-work | 8.9.4 |
| admissions | access-admin | no-screen-open-work | 8.9.5 |
| admissions | proxy | no-screen-open-work | 8.9.6 |
| recruiting | access-admin | no-screen-open-work | 8.22.2 |
| enrollment | advisor | no-screen-open-work | 8.9.7 |
| enrollment | admissions | no-screen-open-work | 8.9.8 |
| enrollment | aid | no-screen-open-work | 8.9.9 |
| enrollment | aid-reviewer | no-screen-open-work | 8.9.10 |
| enrollment | admin | no-screen-open-work | 8.9.11 |
| enrollment | access-admin | no-screen-open-work | 8.9.12 |
| enrollment | proxy | no-screen-open-work | 8.9.13 |
| programs | student | no-screen-open-work | 8.21.3 |
| programs | advisor | no-screen-open-work | 8.21.4 |
| programs | registrar | no-screen-open-work | 8.21.5 |
| programs | catalog-manager | no-screen-open-work | 8.21.6 |
| programs | access-admin | no-screen-open-work | 8.21.7 |
| programs | proxy | no-screen-open-work | 8.21.8 |
| registration | advisor | no-screen-open-work | 8.23.3 |
| registration | scheduler | no-screen-open-work | 8.23.4 |
| registration | admin | no-screen-open-work | 8.23.5 |
| registration | access-admin | no-screen-open-work | 8.23.6 |
| registration | proxy | no-screen-open-work | 8.23.7 |
| academics | registrar | no-screen-open-work | 8.10.2 |
| academics | dean | no-screen-open-work | 8.10.3 |
| academics | admin | no-screen-open-work | 8.10.4 |
| academics | access-admin | no-screen-open-work | 8.10.5 |
| academics | proxy | no-screen-open-work | 8.10.6 |
| catalog | student | no-screen-open-work | 8.15.2 |
| catalog | advisor | no-screen-open-work | 8.15.3 |
| catalog | curriculum-lead | no-screen-open-work | 8.15.4 |
| catalog | curriculum-committee | no-screen-open-work | 8.15.5 |
| catalog | scheduler | no-screen-open-work | 8.15.6 |
| catalog | staff | no-screen-open-work | 8.15.7 |
| catalog | admin | no-screen-open-work | 8.15.8 |
| catalog | access-admin | no-screen-open-work | 8.15.9 |
| catalog | proxy | no-screen-open-work | 8.15.10 |
| schedule-optimizer | student | no-screen-open-work | 8.25.2 |
| schedule-optimizer | advisor | no-screen-open-work | 8.25.3 |
| schedule-optimizer | admin | no-screen-open-work | 8.25.4 |
| schedule-optimizer | access-admin | no-screen-open-work | 8.25.5 |
| schedule-optimizer | proxy | no-screen-open-work | 8.25.6 |
| records | advisor | no-screen-open-work | 8.23.8 |
| records | admin | no-screen-open-work | 8.23.9 |
| records | access-admin | no-screen-open-work | 8.23.10 |
| records | proxy | no-screen-open-work | 8.23.11 |
| finances | aid | no-screen-open-work | 8.18.2 |
| finances | aid-reviewer | no-screen-open-work | 8.18.3 |
| finances | admin | no-screen-open-work | 8.18.4 |
| finances | access-admin | no-screen-open-work | 8.18.5 |
| finances | proxy | no-screen-open-work | 8.18.6 |
| student-aid | student | no-screen-open-work | 8.11.3 |
| student-aid | student-accounts | no-screen-open-work | 8.11.4 |
| student-aid | admin | no-screen-open-work | 8.11.5 |
| student-aid | access-admin | no-screen-open-work | 8.11.6 |
| student-aid | proxy | no-screen-open-work | 8.11.7 |
| aid-eligibility | student | no-screen-open-work | 8.18.7 |
| aid-eligibility | aid | no-screen-open-work | 8.18.8 |
| aid-eligibility | admin | no-screen-open-work | 8.18.9 |
| aid-eligibility | access-admin | no-screen-open-work | 8.18.10 |
| aid-eligibility | proxy | no-screen-open-work | 8.18.11 |
| support | advisor | no-screen-open-work | 8.26.2 |
| support | staff | no-screen-open-work | 8.26.3 |
| support | admin | no-screen-open-work | 8.26.4 |
| support | access-admin | no-screen-open-work | 8.26.5 |
| student-health | health-staff | no-screen-open-work | 8.17.3 |
| student-id | admin | no-screen-open-work | 8.26.6 |
| student-id | access-admin | no-screen-open-work | 8.26.7 |
| student-id | proxy | no-screen-open-work | 8.26.8 |
| people | student | no-screen-open-work | 8.26.9 |
| dorms | admin | gap | 8.14.2 |
| dorms | access-admin | gap | 8.14.3 |
| dorms | proxy | gap | 8.14.4 |
| food-plans | admin | no-screen-open-work | 8.14.5 |
| food-plans | access-admin | no-screen-open-work | 8.14.6 |
| food-plans | proxy | no-screen-open-work | 8.14.7 |
| parking | student-affairs | gap | 8.14.8 |
| parking | admin | gap | 8.14.9 |
| parking | access-admin | gap | 8.14.10 |
| parking | proxy | gap | 8.14.11 |
| safety | student | gap | 8.14.12 |
| safety | access-admin | gap | 8.14.13 |
| campus-life | student | no-screen-open-work | 8.14.14 |
| campus-life | staff | no-screen-open-work | 8.14.15 |
| campus-life | admin | no-screen-open-work | 8.14.16 |
| campus-life | access-admin | no-screen-open-work | 8.14.17 |
| campus-life | proxy | no-screen-open-work | 8.14.18 |
| reports | registrar | no-screen-open-work | 8.24.2 |
| reports | dean | no-screen-open-work | 8.24.3 |
| reports | admissions | no-screen-open-work | 8.24.4 |
| reports | enrollment-manager | no-screen-open-work | 8.24.5 |
| reports | access-admin | no-screen-open-work | 8.24.6 |
| operations | access-admin | no-screen-open-work | 8.19.3 |
| compliance | access-admin | no-screen-open-work | 8.19.4 |
| compliance | compliance-officer | no-screen-open-work | 8.19.5 |

## Demo navigation findings

| Module | Step |
| --- | --- |
| catalog | 8.4.3 |
| schedule-optimizer | 8.4.4 |
| student-aid | 8.4.5 |
| aid-eligibility | 8.4.6 |
| campus-life | 8.4.7 |

## Existing work and Atlas publication

The 21 pilot-fixture cells already have named platform API steps (below). They retain those owners. The 34 demo-only cells already have a reachable demo surface; 5.2.29 reconciles whether any require further suite delivery after the role and cell decisions. This pass does not invent additional feature requirements from demo coverage. Existing workstream 8 accessibility/rendering findings retain their existing steps.

| Module | Role | API step |
| --- | --- | --- |
| admissions | applicant | 5.2.12 |
| recruiting | recruiter | 5.2.17 |
| recruiting | enrollment-manager | 5.2.17 |
| recruiting | talent-lead | 5.2.17 |
| enrollment | enrollment-manager | 5.2.17 |
| programs | curriculum-lead | 5.2.18 |
| programs | curriculum-committee | 5.2.18 |
| programs | dean | 5.2.18 |
| schedule-optimizer | scheduler | 5.2.20 |
| finances | student-accounts | 5.2.21 |
| student-aid | aid-reviewer | 5.2.21 |
| student-aid | aid-director | 5.2.21 |
| aid-eligibility | aid-reviewer | 5.2.21 |
| aid-eligibility | aid-director | 5.2.21 |
| support | support-coach | 5.2.15 |
| student-id | id-office | 5.2.15 |
| people | department-admin | 5.2.15 |
| people | access-admin | 5.2.15 |
| reports | executive | 5.2.11 |
| reports | institutional-research | 5.2.22 |
| reports | data-steward | 5.2.22 |

Step 8.4.8 refreshes the generated Atlas after this plan merges. Plan branches permit PMO data and docs only, so the generated contract is intentionally unchanged in this PR.

## Assumptions and verification

- “Every gap” includes all current no-screen cells, not just the nine marked !, plus absent suite roles and missing top-level demo navigation.
- Existing vocabulary, least-privilege, API and UI-review steps remain owners; no completed work is reopened.
- The user confirmed AI-first as the primary rule for necessity and interaction design; dedicated screens require justification.
- Individual decisions do not authorize new permissions, configuration or deployments.
- Planning inventory recorded on 2026-12-04: 108 roadmap steps added through pmo plan add and the existing roadmap reconciliation updated through pmo plan set. Evidence: this ledger and packages/pmo/data/plan.json. Required checks: npm run pmo:validate, npm run pmo -- check, and explicit one-to-one comparison of the baseline missing cells with this ledger and new plan entries.

## Initial merge blocker — December 4, 2026

PR #523 was checked for merge at the owner's request. The PMO minimum CI job failed both repository snapshot-size tests: the clean-CI snapshot is 132,461 characters against a 120,000-character limit. Guard, secret scan and upstream checks passed. All 108 roadmap steps remain intact. Step 6.1.64 now records both growing-plan and PR-cache coverage. Its generic source correction must be approved and delivered through davpaw/pmo and integrated in HigherEd before #523 can meet the quality gate; source changes cannot be made on this plan branch. A prerequisite plan PR for that scope can land independently of the blocked Atlas backlog. PR #523 remains open, unmerged. Failure evidence: https://github.com/davpaw/HigherEd/actions/runs/47334656712/job/145046850756 .

## Snapshot blocker resolved — December 4, 2026

Generic snapshot-budget source merged in davpaw/pmo PR #45 (83dc28986ce4c038d4102c10e4400507b8960ddc). The separately approved host prerequisite is PR #524; step 6.1.64 was implemented and merged through HigherEd PR #525 (173c862), whose guard, full quality, secret scan and upstream checks passed. The shared helper and synthetic regressions carry content-bound receipts. All 108 Atlas steps and the AI-first G-037 rule are retained. This branch now includes the integration from main and reruns its own exact-head checks before merge. No snapshot test limit was raised. The generated Atlas refresh remains roadmap step 8.4.8.

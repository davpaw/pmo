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

# Experience package naming decision

Owner decision: 2026-11-27. The owner approved experience-* as the replacement for pilot-* package names. The maturity term is prototype-grade (the non-blocking default); “pilot” remains the term for a customer trial.

The migration is step 5.2.5, after its own approved scope and prerequisite checks. This decision does not rename packages or rewrite completed PMO evidence. The release-only integrity lock must be updated on a separate release branch. Changes to current package paths must retain historical traceability.

## Migration inventory

| Current package | Replacement package |
| --- | --- |
| @highered/pilot-admissions | @highered/experience-admissions |
| @highered/pilot-advisor | @highered/experience-advisor |
| @highered/pilot-aid | @highered/experience-aid |
| @highered/pilot-applicant | @highered/experience-applicant |
| @highered/pilot-auditor | @highered/experience-auditor |
| @highered/pilot-campus | @highered/experience-campus |
| @highered/pilot-catalog | @highered/experience-catalog |
| @highered/pilot-executive | @highered/experience-executive |
| @highered/pilot-governance | @highered/experience-governance |
| @highered/pilot-kernel | @highered/experience-kernel |
| @highered/pilot-lifecycle | @highered/experience-lifecycle |
| @highered/pilot-money | @highered/experience-money |
| @highered/pilot-operations | @highered/experience-operations |
| @highered/pilot-policy | @highered/experience-policy |
| @highered/pilot-programs | @highered/experience-programs |
| @highered/pilot-recruiting | @highered/experience-recruiting |
| @highered/pilot-registrar | @highered/experience-registrar |
| @highered/pilot-reports | @highered/experience-reports |
| @highered/pilot-requests | @highered/experience-requests |
| @highered/pilot-scheduler | @highered/experience-scheduler |
| @highered/pilot-services | @highered/experience-services |
| @highered/pilot-student | @highered/experience-student |
| @highered/pilot-suite | @highered/experience-suite |
| @highered/pilot-ui | @highered/experience-ui |

## Prototype retirement

The owner also approved the 5.2.3 parity bar: all current pilot-ui journeys work through the platform API in the composed experience, with accessibility and role-isolation checks passing. The prototype stays frozen until that evidence is available. Step 5.2.3 records the retirement decision and date; this naming decision alone does not authorize deleting the prototype.

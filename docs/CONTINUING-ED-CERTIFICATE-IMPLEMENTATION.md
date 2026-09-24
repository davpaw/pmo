# Continuing Education and Certificate Implementation

This implementation adds a domain contract for nontraditional, date-specific learning without overloading a standard term section.

## Ownership and data flow

```text
Catalog offering + certificate definition
          |                         |
          | read-only quote          | version-bound completion candidate
          v                         v
Registration seat hold/payment --> learner enrollment --> Records review --> transcript entry --> legal certificate
```

- **Catalog** owns published offering definitions, their effective catalog release, documented time commitments, displayed price and fees, certificate definitions, and advisory requirement evaluation.
- **Registration** owns the atomic seat hold, waitlist position, expiry, and enrollment confirmation. Catalog's capacity figures are a read model and must not be changed by a client request.
- **Finance** remains the authority for payment, billing, refunds, and ledger activity. Registration stores only a payment receipt reference at confirmation.
- **Student Records** owns the official conferral decision, transcript entry linkage, legal-document issue metadata, and revocation.

## Continuing-education offering shape

`createLearningOffering` supports `recurring`, `single_meeting`, `date_range`, `multiple_day_intensive`, `all_day`, `arranged`, and `self_paced` schedules. Dated instances have ISO-offset occurrences and optional explicit breaks. `arranged` and `self_paced` instances must disclose how time is determined and return an unresolved commitment to schedule consumers.

An offering has an itemized base price and mandatory or selectable fees in minor currency units. It includes capacity, confirmed enrollment count, active hold count, and waitlist policy. The availability calculation is intentionally informational; a registration service must re-check and atomically claim inventory.

## Certificate completion and issuance

A certificate definition is tied to a catalog release and version. It can require a passing or minimum grade, verified attendance percentage, verified assessment percentage, and/or instructor approval for one or more course IDs. It also supports a program-level GPA or verified-attendance target across all named certificate courses, so a program can choose aggregate rather than individual completion rules. Evaluation returns either `incomplete` or `eligible_for_records_review`; it does not award anything.

Records can only create a pending record from an eligible candidate. A designated authority then confers it with a transcript-entry ID. Only after conferral can the system bind an issued legal-document number, template version, issuer, and timestamp. Revocation remains a Records event.

## Current implementation boundary

The package contracts and tests establish the integration seam. The persistence layer should implement idempotency, authorization, atomic inventory writes, payment/refund workflow, attendance-event aggregation, transcript storage, document rendering/signature, retention, and audit logging behind these contracts. Existing Catalog Studio can consume the offering list and quote endpoints once those service adapters are exposed.

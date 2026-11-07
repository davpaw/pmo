# Public entity metadata (6.1.41)

The syntax-only producer is [pmo-metadata.js](../src/pmo-metadata.js); its shared
configuration and finite public-source allowlist are in
[pmo-entities.js](../../../src/contracts/pmo-entities.js). Setup exposes the same
configuration through [entity-metadata.js](../../setup-orchestrator/src/entity-metadata.js).

`npm --workspace @highered/customer-onboarding run metadata:print` emits stable
PMO public metadata v1 JSON. The CLI also accepts `report` for artifact coverage
and unit/module/package/workspace role mappings, or `lock` for reviewed identities.
`metadata:check` runs with every customer-onboarding test and compares the emitted
manifest digest and all source hashes to [source-lock.json](source-lock.json).
It writes no files. Review source changes and descriptor semantics, then apply
reviewed artifact changes through the owning step; do not update hashes to hide
unsupported extraction or drift. Comments change source identity and evidence
line numbers, not field semantics; their text is never emitted.

No new configuration values, services, keys, tokens or ports are needed. No
application module, templateCsv, converter or dataset generator runs for discovery.
The seven sources are read as syntax only: 512 KiB/file, 2 MiB total, 50,000 tokens
per file, bounded expression nesting and metadata counts. Symlink components and
non-files are refused. No private cache or generated data source is read. Only
reviewed literal constructors and the exact catalog field derivation are supported;
changed helpers, dynamic declarations, duplicates, truncated input or unsafe
metadata fail closed to unknown with value-free errors. The producer is a local
developer command, not a remote path-taking API.

The initial output has 22 complete CSV import variants, eight logical-only beta
entities, two non-field declarations and one partial synthetic member-name shape.
Students CSV has exactly seven fields and no pronouns column. This proves absence
only in that current complete import artifact, not the SIS or customer schema.
Demo names/expressions/nested preferred name do not establish a production type
or pronouns. Nested demo schemas are explicitly unsupported. Lifecycle states
and module capabilities are scoped non-field evidence, not empty entity schemas.

Fields retain types, requiredness, keys and min/oneOf constraints; nullability,
relationship cardinality and data privacy classification remain unknown. No row,
example or default values are included. Steward, schema-defining package and
consumer module/workspace/package are distinct. Consumers join the API namespace
through the domain registry, including identity → student-id and records →
student-records. Missing mappings remain unresolved. Field and edge evidence uses
real containing or individual declarations; inherited Courses columns retain
both the template derivation and setup catalog field declarations. When per-entity
evidence bounds require containing ranges, those real ranges are used, not
fabricated field lines.

Artifacts use SHA-256 content identities and null revisions for deterministic
output across commits. The source reader can separately supply a revision only
when committed content actually matches. A file digest is not a semantic schema
version; null schemaVersion means not recorded. Source freshness is not deployed
freshness. Source hashes/line membership are not semantic proof. Compatibility
was checked against merged davpaw/pmo browser PR15 and Agent PR16; no generic PMO
source is imported here.

The conventional fixed binding location is packages/pmo/data/entities.json, but
**this step does not install it**. Installation/browser integration belongs to
6.1.42; customer declaration governance/conflicts/freshness to 6.1.43; freeform
Agent integration and full host evaluation to 6.1.44/6.1.45. Existing module
overlays do not authorize entity extensions. No schema, student field, production
record or provider configuration changes are made.
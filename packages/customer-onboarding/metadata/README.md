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
The code sources are read as syntax only, and the dictionary projection as closed JSON data: 512 KiB/file, 2 MiB total, 50,000 tokens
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

Fields retain types, requiredness, keys and min/oneOf constraints; nullability
remains unknown. Since 6.1.59 relationship cardinality and privacy class come from the data dictionary. No row,
example or default values are included. Steward, schema-defining package and
consumer module/workspace/package are distinct. Consumers join the API namespace
through the domain registry, including identity → student-id and records →
student-records. Missing mappings remain unresolved. Field and edge evidence uses
real containing or individual declarations; inherited Courses columns retain
both the template derivation and setup catalog field declarations. When per-entity
evidence bounds require containing ranges, those real ranges are used, not
fabricated field lines.

## The data dictionary is the authority (6.1.59)

The Entities view is drawn from the delivered data dictionary. The producer reads
[delivered-dictionary.json](delivered-dictionary.json), a public projection of
`deliveredDictionary()` built by [dictionary-metadata.js](../src/dictionary-metadata.js):
one entity per line with title, owner, module, workspace, business keys, privacy class,
attribute names, types, cardinalities, classifications and protection kinds, and
relationships with their keys. It has no descriptions, key references or values.
Regenerate it with `node scripts/pmo-metadata.mjs dictionary > metadata/delivered-dictionary.json`;
`metadata:check` fails while it differs from the dictionary.

- Entities, fields, owners (steward), privacy classes and edges come from the dictionary.
  A field is required when its cardinality is `one`; an edge is `many-to-one` from the
  referring entity, keyed by the relationship's attribute and target attribute.
- Import templates, references, the setup catalog, the registry, lifecycle and designs are
  evidence references only. A dictionary entity whose attributes differ from its import
  template fails closed.
- Entities in the supply table and missing from the dictionary are listed in the report's
  `dictionaryGaps` and drawn as `not-recorded` gaps with no fields or edges.

Descriptions (step 3.9.3). The produced descriptor stays closed: it carries no descriptions. The meaning of every column
is written once in [entity-descriptors.js](../src/entity-descriptors.js) and reaches the entity browser through reviewed
enrichment declarations built by [entity-enrichments.js](../src/entity-enrichments.js):
`npm --workspace @highered/customer-onboarding run metadata:declarations` prints them. A declaration pins the identity of
the sources it describes, so a source change makes it stale until it is built again. A declaration may narrow a privacy class but never widen the class the data dictionary records (6.1.59).

Artifacts use SHA-256 content identities and null revisions for deterministic
output across commits. The source reader can separately supply a revision only
when committed content actually matches. A file digest is not a semantic schema
version; null schemaVersion means not recorded. Source freshness is not deployed
freshness. Source hashes/line membership are not semantic proof. Compatibility
was checked against merged davpaw/pmo browser PR15 and Agent PR16; no generic PMO
source is imported here.

The conventional fixed binding location is packages/pmo/data/entities.json, but
**this step does not install it**. Installation/browser integration belongs to
6.1.42; customer declaration governance/conflicts/freshness is implemented in 6.1.43; freeform
Agent integration and full host evaluation to 6.1.44/6.1.45. Existing module
overlays do not authorize entity extensions. No schema, student field, production
record or provider configuration changes are made.

## Reviewed declaration governance (6.1.43)

Use `produceGovernedPmoEntityMetadata` in [pmo-metadata.js](../src/pmo-metadata.js)
with explicit public `declarations`, not private configuration or module settings.
The shared `governPmoEntityDeclarations` boundary in
[pmo-entities.js](../../../src/contracts/pmo-entities.js) returns compatible public
metadata plus a host `governance` sidecar. No browser or provider binding is installed.
Never send raw declarations, overlay settings or source text to a provider.

1. **Register:** review a public descriptor in an owning scoped step/PR. It needs
	`id`, `kind` (`enrichment` or `variant`), declaration `owner`, business `steward`,
	explicit `scope`, strict `major.minor.patch` declaration `version`, `base`
	(`entityId`, every unique evidence path/digest in `identities`) and `provenance`
	(upstream evidence keys: id/path/line/endLine/symbol/sha256/revision/schemaVersion).
	Provenance must match a producer-bound allowlisted source, real line bounds and
	a verified revision/version if provided. Unknown sources require a separately
	approved source adapter step; declarations never expand the allowlist.
2. **Refresh:** reread the eight public sources and regenerate through the producer.
	A changed/missing base is `stale-base`; unsupported input is value-free
	`unsupported`; competing claims are `conflict`, never last-writer-wins. Quarantined
	variants have `not-recorded` coverage and no serialized fields/relationships, so
	upstream field-presence answers cannot use them. Referencing variants also lose
	authority. Keep diagnostics; do not mistake removal of field claims for proven absence.
3. **Review:** enrichment permits only description/privacy and existing-field
	description/privacy. Structural fields/types/requiredness/keys/references and
	steward/schema-owner changes are prohibited. Privacy is `public-metadata`,
	`sensitive-schema` or explicit `unknown`; unknown is never inferred safe. Descriptions
	stay in the sidecar, not the upstream descriptor. Private/value-bearing text,
	row/example/default attributes, unsafe paths, secrets and unknown keys are rejected
	before output. Tests use fabricated canaries, not tenant rows.
4. **Upgrade:** review semantic changes and bump the declaration version, then
	regenerate all base identities/provenance. Updating a digest alone is not approval.
	A separate variant supplies its own closed upstream descriptor, owner/steward,
	scope and evidence; it cannot reuse an existing id or replace the base. Its
	upstream `override` links the base; the sidecar retains the full multi-source base
	identities via review input and source bindings. Optional pronouns appear only in
	a separate test metadata fixture; Students CSV remains seven columns.
5. **Remove:** remove explicit registration and regenerate. Discovered metadata is
	restored; no underlying schema, field or tenant record is changed.

`generatedAt` is an optional ISO timestamp, `mode` is local or static, evidence
`schemaVersion` is separately recorded semantic source version (currently unknown),
`sha256` is content identity, and `revision` is supplied only for matching committed
bytes. Source reader identities distinguish committed, dirty and unverified content;
unversioned/missing identity is not falsely labelled clean. Static snapshots are dated
artifacts, not live scans. Deployment freshness always remains unverified. No new
keys/credentials/services/ports, tenant paths or runtime stores are introduced.
## Persistence provenance (6.1.52)

[pmo-persistence.js](../src/pmo-persistence.js) produces the persistence extension
version 1 document that upstream PMO (4.2.8 onward) reads beside entity metadata v1.
It is bound to exactly that metadata by `base.metadataIdentity` (SHA-256 of its JSON),
so it is never committed as a file: step 6.1.53 binds it at scan time.
`npm --workspace @highered/customer-onboarding run metadata:persistence` prints it;
`node scripts/pmo-metadata.mjs persistence-report` prints its sources and gaps.

It reads a second finite list of public sources, `PMO_PERSISTENCE_SOURCES` in
[pmo-entities.js](../../../src/contracts/pmo-entities.js): the platform_kv migration,
the storage selector, the import store, the record envelope store and the API wiring.
They are read as syntax only. The producer runs none of them and reads no database,
store key, setting or value. It checks exact reviewed declarations: the
`MIGRATIONS` DDL, `datasetKey`, the import store's envelope store, the envelope
writer, `ENVELOPE_FORMAT`, the selector's file/PostgreSQL choice, field protection
and the API's `storage.records` wiring. If any of them changes, the whole document
becomes unknown. It is never partly true.

Each of the 22 delivered CSV entities (`highered.<id>.csv`) gets four layers.
The layers never vouch for each other:

| Layer | Coverage | Says |
| --- | --- | --- |
| logical | complete | The data dictionary entity: a design, not a deployed schema |
| import | complete | The CSV template; absence here is absence in this template only |
| payload | partial | Rows serialized as one JSON document under `dataset-<entity>-v1`; a column marked encrypt is sealed inside the value, and mask limits what readers are shown |
| physical-ddl | partial | `platform_kv(store, key, value, version, updated_at)`; entity fields live inside `value`, so these columns prove nothing about a field |

So a field such as pronouns is `absent-in-layer` for the Students import template.
It is `unknown` for the payload and the table, and nothing describes it for a
deployment. The owner is `@highered/platform-server` and the steward is the dictionary owner.
Dependencies are the dictionary relationships, as `references` edges with the
`reviewed` basis. Consumer modules are review scope, not observed field use.

The gaps are reported and never filled in:
- There is no Person entity. Students and staff are separate, so Person persistence is unknown.
- Deployment is unverified.
- Entities outside the dictionary have no persistence description.
- Customer schemas, exports and student information systems are not described.

HigherEd produces version 1 only. Version 2 store introspection is not configured.

`metadata:check` compares the persistence section of [source-lock.json](source-lock.json).
That section is a digest of the reviewed facts, with line ranges, content hashes
and revisions left out, so an unrelated edit to a busy platform-server file does
not fail it. A change to a reviewed fact does fail it. Review the
`metadata:persistence` output, then update the lock in the step that changes the
fact; that step lists customer-onboarding in its scope. Exact source hashes are
verified at scan time.

Lifecycle:
- **Register:** add a path to `PMO_PERSISTENCE_SOURCES` and a reviewed declaration with tests.
- **Refresh:** run `metadata:check`. The binding recomputes the document at each scan.
- **Review:** review layers, limitations, owners and edges.
- **Upgrade:** produce a new version only once the upstream reader supports it.
- **Remove:** delete the path and its declaration; the affected persistence becomes unknown, never absent.

No configuration, keys, URLs, ports or services are added. Setup lists the same
lifecycle in `entityMetadataSetup().persistence`
([entity-metadata.js](../../setup-orchestrator/src/entity-metadata.js)).

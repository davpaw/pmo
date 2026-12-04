# Public entity metadata v2

The reader accepts **v1 and v2**. V1 is unchanged. V2 keeps the logical `entities` and `coverage` shapes and adds two required arrays, `physical` and `security`. Empty arrays mean that these facts are not recorded; they do not prove absence. All shapes are closed and the entire UTF-8 document is limited to 512 KiB.

## Physical declarations

A physical binding has `id`, `entityId`, `kind` (`table` or `csv`), `name`, nullable `namespace`, nullable `dialect` (`postgresql` or `csv`), `csv`, `columns`, `primaryKey`, `foreignKeys`, and `evidence`.

- A column has a public `name`, nullable logical `fieldId`, nullable `type`, 1-based `position`, and tri-state `nullable`. Storage-only columns can have `fieldId: null`.
- `primaryKey` lists declared column names. These are separate from logical/business-key flags.
- A foreign key has `id`, source `columns`, target binding `target`, and `targetColumns`. Both column lists must exist, have equal nonzero length and refer to table bindings.
- Table bindings have `csv: null`. CSV layouts have no SQL primary/foreign keys, `namespace: null`, and a closed `csv` dialect: delimiter, quote, UTF-8 encoding, header boolean, and LF/CRLF line-ending label.
- Binding evidence references evidence ids on its logical entity. Referenced entities, fields, columns and bindings must exist. Duplicate ids, names and positions are rejected.

Limits: 400 bindings, 200 columns per binding and 100 foreign keys per binding. Public identifiers and type declarations are bounded text; executable SQL, defaults and row values are not accepted. A declaration is not a live schema observation or proof that a deployed database enforces it.

## Security declarations

A security entry has `entityId`, nullable public-office/role labels `owner`, `steward` and `custodian`, tri-state `atRestRequired`, `fields`, and `evidence`. Each field has `fieldId`, declared `protection` (`none`, `mask`, `encrypt`, `hash`, or `unknown`), tri-state `masked`, and nullable `owner`.

There are at most 200 security entries and 100 fields per entry. Field and evidence references must exist on the entity. Missing field declarations remain unknown; the viewer does not infer field protection from at-rest requirements. `atRestRequired` describes a policy requirement, not deployed encryption or transport verification.

No key material, key references, algorithms requiring secret configuration, defaults, examples, records or arbitrary extension properties are accepted. Office labels exclude URI/path/reference syntax. Host producers must explicitly project these public facts from their authoritative definitions; never pass through a protection object or storage configuration wholesale.

## Snapshots and UI

Snapshots retain their source format version and carry the same v2 arrays. Their content identity covers both declarations. Evidence checks, stale/conflict state and truncation remain authoritative about the limits of a local read, not about production deployment or legal compliance.

The existing entity browser offers logical entities, physical tables and CSV layouts. Physical graphs show table/column names and PK/FK markers; an optional security layer shows protection and owner. Nodes display at most twelve columns, with a count directing the reader to the complete accessible inspector. Foreign-key edges outside a filter are counted explicitly. The entity list, column/key tables and security inspector provide the equivalent keyboard-readable facts. Source evidence remains linked through the existing provenance inspector.

V1 callers, logical field-presence checks, persistence extensions and existing logical views remain supported. Consumers that do not negotiate v2 must not silently reinterpret it as v1. No live database connection, credential, provider, background task or deployment is introduced by this format.

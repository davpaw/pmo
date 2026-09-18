# Dining import schemas

`src/contracts/dining-imports.js` publishes JSON-schema-compatible contracts for two provider-neutral feeds:

- `dining_location`: service location, hours, availability, occupancy, service modes, accepted payment types, and freshness/source metadata.
- `dining_menu`: dated meal-period menu and item availability, optional dietary/allergen labels, and freshness/source metadata.

Every record carries `source.provider`, `source.source_record_id`, and `source.received_at`; every envelope declares `contract_version`, `import_type`, `submitted_at`, and records. Importers should validate before staging, retain raw provider data separately, and update the student-facing view only after a successful validation and freshness check.

These feeds must not carry student identity, balances, purchase history, accommodation cases, diagnoses, or other health information. Allergen and dietary labels are provider-supplied informational data, not a safety guarantee or an accommodation decision.

Supported operations:

```text
POST /v1/dining/imports/locations
POST /v1/dining/imports/menus
GET  /v1/dining/locations?freshness=true
GET  /v1/dining/menus?location_id={id}&service_date={date}
```

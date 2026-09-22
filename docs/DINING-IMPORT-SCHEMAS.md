# Dining import schemas

`src/contracts/dining-imports.js` publishes JSON-schema-compatible contracts for two provider-neutral feeds:

- `dining_location`: service location, hours, availability, occupancy, service modes, accepted payment types, and freshness/source metadata.
- `dining_menu`: dated meal-period menu and item availability, optional dietary/allergen labels, and freshness/source metadata.

Every record carries `source.provider`, `source.source_record_id`, and `source.received_at`; every envelope declares `contract_version`, `import_type`, `submitted_at`, and records. Importers should validate before staging, retain raw provider data separately, and update the student-facing view only after a successful validation and freshness check.

These feeds must not carry student identity, balances, purchase history, accommodation cases, diagnoses, or other health information. Allergen and dietary labels are provider-supplied informational data, not a safety guarantee or an accommodation decision.

The demo server implements the following versioned operations as an in-memory
reference service. Production adapters should replace the demo header identity
with the institution's authentication and authorization layer.

```text
POST /v1/dining/imports/locations
POST /v1/dining/imports/menus
POST /v1/dining/imports/{import_id}/publish
GET  /v1/dining/locations?freshness=true
GET  /v1/dining/menus?location_id={id}&service_date={date}
GET  /v1/dining/import-exceptions
```

All routes require an authenticated subject. `POST` import routes require
`highered:workspace:food-plans:write`; publishing also requires step-up
verification. Catalog queries require
`highered:workspace:food-plans:read`. The demo expresses those claims through
`X-HigherEd-Demo-Subject`, `X-HigherEd-Scopes`, and
`X-HigherEd-Step-Up: true` headers, solely to make the API boundary executable;
it is not production authentication.

An import is validated and staged first. A stale or malformed feed cannot
publish. Published catalog reads deliberately remove provider source metadata
and never return student data.

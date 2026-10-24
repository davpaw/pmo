/**
 * Tenancy: one deployment serves one college (step 7.4.1, decided 2026-10-24).
 *
 * Nothing in the platform has a tenant dimension: not a storage key, not a database column, not a route, not an audit
 * entry, not a policy or an event. That is deliberate for the beta. Isolation between colleges comes from running a
 * separate deployment for each, so no deployment ever holds two colleges' records and a bug cannot leak across them.
 * Retrofitting a tenant dimension later would touch every store, key, route and audit entry, so any change to this model
 * is a decision for GA, made on purpose, with this table updated and the places that cite it revisited.
 */
export const TENANCY = Object.freeze({
  model: 'one-deployment-per-college',
  decidedOn: '2026-10-24',
  consequences: Object.freeze({
    storage: 'One data directory or one database for each college. There is no tenant column, so two colleges must never share a directory or a database. Backup and restore are per college.',
    identity: 'One identity provider and one role map for each deployment (the PLATFORM_OIDC settings). A person from another college has no sign-in here.',
    audit: 'One ledger and one signing key for each college (PLATFORM_AUDIT_HMAC_KEY), so each college verifies its own history on its own.',
    upgrades: 'Each college upgrades on its own schedule. Migrations run per database (npm run platform:migrate), and a release can be proved on one deployment before the next.',
    operations: 'Cost and operating effort grow with the number of colleges. Configuration is recorded by setup for each college.',
    isolation: 'Guaranteed by separation of deployments, not by code paths inside one.',
  }),
  notInTheBeta: Object.freeze(['shared infrastructure for several colleges', 'reporting across colleges', 'a consortium or system-office view', 'switching between colleges in one session']),
})

/** The marker that files where tenancy matters carry, so removing it is noticed. */
export const TENANCY_MARKER = 'One college per deployment (see tenancy.js)'

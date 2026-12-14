import { ATLAS_ACCESS_ACTIVATION, atlasAccessActivationErrors } from '../../../src/contracts/atlas-access.js'
import { checkCredentialReference, revocationFindings, revocationPrompts } from './credential-references.js'

/** Public local development locations; no credentials or additional institution onboarding. */
export const ATLAS_SETUP = Object.freeze({
  module: 'module-atlas',
  command: 'npm run dev:atlas',
  localUrl: 'http://localhost:5200/',
  previewUrl: 'http://localhost:4200/',
  suiteLocation: Object.freeze({
    key: 'VITE_ATLAS_SUITE_URL',
    default: 'http://localhost:5180/',
    secret: false,
    purpose: 'Base URL of the existing suite for links from Atlas to role screens.',
  }),
  platformLocation: Object.freeze({
    key: 'VITE_PLATFORM_API_URL',
    purpose: 'Uses the existing platform server origin or /v1/platform endpoint and sign-in configuration; the client adds each API path once. Institution-admin audience remains required.',
  }),
  instructions: 'Open http://localhost:5200/. Atlas immediately challenges for a masked administrator secret key; Ian Admin is only the local default label. Identity and current institution-admin role come from the server. API requests use the canonical localhost proxy and secure HttpOnly cookies. A passwordless demo session cannot open Atlas. Missing platform authentication keeps access closed. Preview with npm run build:atlas and npm run preview:atlas. No secret belongs in VITE configuration. ' + ATLAS_ACCESS_ACTIVATION.localLifetime,
  credential: ATLAS_ACCESS_ACTIVATION,
})

const credential = [{ id: 'atlas_admin_key_reference', label: 'Atlas administrator key', envKey: 'ATLAS_ADMIN_CREDENTIAL_REFERENCE' }]
const checks = ['authorityVerified', 'adminRoleVerified', 'sessionSigningVerified', 'policyVerified', 'transportVerified', 'rotationVerified']
/** References and explicit activation verification only; never provisions or grants a role. */
export const atlasAccessSetupAdapter = {
  id: 'atlas-access', title: 'Atlas administrator access',
  detect() { return { detections: {}, suggestions: [] } },
  getPrompts(run) { return [
    ...(!run.secretReferences?.atlas_admin_key_reference ? [{ id: 'atlas_admin_key_reference', kind: 'text', required: true, label: 'Vault reference for the person-bound Atlas administrator credential (never the key)' }] : []),
    ...checks.filter(key => run.answers?.[`atlas_${key}`] !== 'confirmed').map(key => ({ id: `atlas_${key}`, kind: 'choice', required: true, label: `Confirm ${key}: ${ATLAS_ACCESS_ACTIVATION.provisioning} ${ATLAS_ACCESS_ACTIVATION.rotation} ${ATLAS_ACCESS_ACTIVATION.localLifetime}`, options: [{ value: 'confirmed', label: 'Verified by the institution administrator' }] })),
    ...revocationPrompts(run, credential),
  ] },
  buildConfig(run) { return { credentialReference: run.secretReferences?.atlas_admin_key_reference || '', ...Object.fromEntries(checks.map(key => [key, run.answers?.[`atlas_${key}`] === 'confirmed'])) } },
  validate(run) { const c = this.buildConfig(run); return [...atlasAccessActivationErrors(c), ...(checkCredentialReference(c.credentialReference) ? ['Use only a valid credential vault reference.'] : []), ...revocationFindings(run, credential)] },
  install(run) { const errors = this.validate(run); return errors.length ? { errors } : { resources: { ...this.buildConfig(run), connectionState: 'configured_not_activated', instructions: ATLAS_ACCESS_ACTIVATION, envKeys: [], credentialReferences: { atlas_admin_key_reference: run.secretReferences.atlas_admin_key_reference } } } },
}

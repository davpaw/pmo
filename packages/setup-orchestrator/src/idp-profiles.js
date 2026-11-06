/**
 * The identity providers a college can sign in with, as data. A profile fixes what differs between providers and
 * nothing else: the shape of the issuer address, the claim that carries roles, and how the college's role map is
 * keyed. The platform keeps verifying standard OpenID Connect tokens whichever profile is chosen.
 *
 * The platform reads the same facts from its own copy (platform-server/src/idp-profiles.js), because a package may
 * not import another's source; each has a test that holds it to this list of ids, claims and styles.
 *
 * Role-map styles:
 *   group-name        keys are group names as the provider writes them into the claim
 *   group-id          keys are group object ids (GUIDs), which is what Entra ID puts in the claim
 *   group-path        keys are full group paths such as /Registrar (Keycloak's default)
 *   email-or-domain   keys are a verified email address, or domain:<hosted domain>; for a provider with no groups
 */
export const ROLE_MAP_STYLES = Object.freeze(['group-name', 'group-id', 'group-path', 'email-or-domain'])

export const IDP_PROFILES = Object.freeze([
  { id: 'entra-id', title: 'Microsoft Entra ID', issuerPattern: /^https:\/\/login\.microsoftonline\.com\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/v2\.0$/i, issuerExample: 'https://login.microsoftonline.com/<tenant id>/v2.0', roleClaim: 'groups', roleMapStyle: 'group-id' },
  { id: 'adfs', title: 'Active Directory Federation Services (2016 or later)', issuerPattern: /^https:\/\/[A-Za-z0-9.-]+(:\d+)?\/adfs$/, issuerExample: 'https://adfs.college.edu/adfs', roleClaim: 'group', roleMapStyle: 'group-name' },
  { id: 'okta', title: 'Okta', issuerPattern: /^https:\/\/[a-z0-9-]+\.(okta|oktapreview|okta-emea)\.com(\/oauth2\/[A-Za-z0-9_-]+)?$/, issuerExample: 'https://college.okta.com/oauth2/default', roleClaim: 'groups', roleMapStyle: 'group-name' },
  { id: 'google-workspace', title: 'Google Workspace', issuerPattern: /^https:\/\/accounts\.google\.com$/, issuerExample: 'https://accounts.google.com', roleClaim: '', roleMapStyle: 'email-or-domain' },
  { id: 'keycloak', title: 'Keycloak', issuerPattern: /^https:\/\/[A-Za-z0-9.-]+(:\d+)?(\/auth)?\/realms\/[A-Za-z0-9_.-]+$/, issuerExample: 'https://sso.college.edu/realms/college', roleClaim: 'groups', roleMapStyle: 'group-path' },
  { id: 'oidc', title: 'Another OpenID Connect provider (Shibboleth or CAS with OIDC, and others)', issuerPattern: /^https:\/\/[A-Za-z0-9.-]+(:\d+)?(\/[A-Za-z0-9._~%-]+)*\/?$/, issuerExample: 'https://idp.college.edu', roleClaim: 'groups', roleMapStyle: 'group-name' },
])

export const idpProfile = (id) => IDP_PROFILES.find((profile) => profile.id === id) || null

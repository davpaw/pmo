/**
 * What the platform needs to know about each identity provider the college may choose: the shape of its issuer
 * address, the claim that carries roles by default, and how the role map is keyed. Setup records the choice
 * (setup-orchestrator/src/idp-profiles.js holds the same ids, claims and styles; a package may not import
 * another's source, and each side has a test that holds it to the list). The platform still verifies standard
 * OpenID Connect tokens; a profile only decides which claim to read and how its values are matched.
 *
 *   group-name       claim values are group names
 *   group-id         claim values are group object ids (GUIDs)
 *   group-path       claim values are full group paths, such as /Registrar
 *   email-or-domain  no groups: the role map is keyed by a verified email address or domain:<hosted domain>
 */
export const ROLE_MAP_STYLES = Object.freeze(['group-name', 'group-id', 'group-path', 'email-or-domain'])

export const IDP_PROFILES = Object.freeze([
  { id: 'entra-id', issuerPattern: /^https:\/\/login\.microsoftonline\.com\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/v2\.0$/i, roleClaim: 'groups', roleMapStyle: 'group-id' },
  { id: 'adfs', issuerPattern: /^https:\/\/[A-Za-z0-9.-]+(:\d+)?\/adfs$/, roleClaim: 'group', roleMapStyle: 'group-name' },
  { id: 'okta', issuerPattern: /^https:\/\/[a-z0-9-]+\.(okta|oktapreview|okta-emea)\.com(\/oauth2\/[A-Za-z0-9_-]+)?$/, roleClaim: 'groups', roleMapStyle: 'group-name' },
  { id: 'google-workspace', issuerPattern: /^https:\/\/accounts\.google\.com$/, roleClaim: null, roleMapStyle: 'email-or-domain' },
  { id: 'keycloak', issuerPattern: /^https:\/\/[A-Za-z0-9.-]+(:\d+)?(\/auth)?\/realms\/[A-Za-z0-9_.-]+$/, roleClaim: 'groups', roleMapStyle: 'group-path' },
  { id: 'oidc', issuerPattern: /^https:\/\/[A-Za-z0-9.-]+(:\d+)?(\/[A-Za-z0-9._~%-]+)*\/?$/, roleClaim: 'groups', roleMapStyle: 'group-name' },
])

export const idpProfile = (id) => IDP_PROFILES.find((profile) => profile.id === id) || null

/**
 * The identity providers the platform signs people in with, and what the college does in each one's console. The
 * ids, role claims and role-map styles are the ones setup records and the platform reads (setup-orchestrator
 * idp-profiles.js and platform-server idp-profiles.js); a test holds this list to them. SAML-only providers are
 * not supported directly: put an OpenID Connect broker in front.
 */
const CALLBACK = '<platform address>/v1/platform/auth/callback'

export const IDENTITY_PROVIDERS = Object.freeze([
  {
    id: 'entra-id', title: 'Microsoft Entra ID', roleClaim: 'groups', roleMapStyle: 'group-id',
    consoleSteps: [
      `App registrations > New registration; platform "Web"; redirect address ${CALLBACK}`,
      'Certificates & secrets: create a client secret and give setup only its vault reference',
      'Token configuration > Add groups claim (security groups, group ID); with more than 200 groups per person assign groups to the application so the claim is not replaced by a link',
      'Issuer is https://login.microsoftonline.com/<tenant id>/v2.0 and the audience is the application (client) id',
      'Role map: key each platform role by the group’s object id, not its name',
    ],
  },
  {
    id: 'adfs', title: 'Active Directory Federation Services (2016 or later)', roleClaim: 'group', roleMapStyle: 'group-name',
    consoleSteps: [
      `Application Group > Server application with a Web API; redirect address ${CALLBACK}; scopes openid and profile`,
      'Client secret: generate one and give setup only its vault reference',
      'Issuance transform rule on the Web API: send Active Directory groups as the "group" claim, by name',
      'Issuer is https://<host>/adfs and the keys are at https://<host>/adfs/discovery/keys',
      'Role map: key each platform role by the group name as ADFS sends it (DOMAIN\\Group)',
    ],
  },
  {
    id: 'okta', title: 'Okta', roleClaim: 'groups', roleMapStyle: 'group-name',
    consoleSteps: [
      `Applications > Create App Integration > OIDC > Web application; authorization code; sign-in redirect address ${CALLBACK}`,
      'Assign the people and groups who may sign in',
      'Security > API > Authorization servers: on the server you use, add a "groups" claim (matches regex for the groups to send)',
      'Issuer is https://<org>.okta.com/oauth2/<server id>; the org server (no /oauth2/) does not carry custom claims',
      'Role map: key each platform role by the Okta group name',
    ],
  },
  {
    id: 'google-workspace', title: 'Google Workspace', roleClaim: null, roleMapStyle: 'email-or-domain',
    consoleSteps: [
      `Google Cloud console > APIs & Services > Credentials > OAuth client ID, type "Web application"; authorised redirect address ${CALLBACK}`,
      'OAuth consent screen: user type "Internal" so only the college’s accounts can sign in',
      'Issuer is https://accounts.google.com and the audience is the OAuth client id',
      'Google tokens carry no groups: key the role map by a verified email address, or domain:<hosted domain> for everyone in a domain; an unverified email never counts',
      'Reading Workspace groups through the Directory API is not part of this step',
    ],
  },
  {
    id: 'keycloak', title: 'Keycloak', roleClaim: 'groups', roleMapStyle: 'group-path',
    consoleSteps: [
      `Clients > Create client (OpenID Connect, client authentication on, standard flow); valid redirect address ${CALLBACK}`,
      'Credentials tab: give setup only a vault reference to the client secret',
      'Client scopes > dedicated scope > add mapper "Group Membership", claim name "groups", full group path on',
      'Issuer is https://<host>/realms/<realm> (with /auth before it on older versions)',
      'Role map: key each platform role by the full group path, such as /Registrar',
    ],
  },
  {
    id: 'oidc', title: 'Another OpenID Connect provider (Shibboleth or CAS with OIDC, and others)', roleClaim: 'groups', roleMapStyle: 'group-name',
    consoleSteps: [
      `Register the platform as a client: authorization code with PKCE; redirect address ${CALLBACK}`,
      'Release a claim that lists the person’s groups, named "groups" or another name you then give setup',
      'Issuer is exactly the "issuer" in the provider’s discovery document',
      'Shibboleth needs its OIDC OP extension and CAS its OIDC support; a SAML-only provider needs an OpenID Connect broker in front',
      'Role map: key each platform role by the group value as the provider sends it',
    ],
  },
])

export const identityProvider = (id) => IDENTITY_PROVIDERS.find((provider) => provider.id === id) || null

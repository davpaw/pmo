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
  instructions: 'Run npm run dev:atlas and open http://localhost:5200/. The IP address redirects to localhost. When a local platform is configured, Atlas proxies API calls and simulated sign-in through its own origin, retaining secure HttpOnly cookies and the registered backend OIDC parameters. The local sign-in page defaults to Ian Admin with one Sign in button and no other-account list. Platform authentication and access-policy checks remain required. Demo mode reads the generated snapshot without a backend only when explicitly selected. Change VITE_ATLAS_SUITE_URL in local configuration when the suite uses another address or path, then restart Atlas. Preview with npm run build:atlas followed by npm run preview:atlas. These locations contain no credentials and require no credential rotation. Existing platform credentials follow the sign-in setup rotation procedure.',
})

// Production image configuration comes from the process environment and secret injection.
// A private checkout's dotenv file can never override it.
process.loadEnvFile = () => { throw new Error('Container startup accepts environment configuration; dotenv files are not loaded.') }
if (process.env.NODE_ENV === 'production') {
 if (process.env.PLATFORM_DEV_TOKENS === 'true' || ['true', 'google', 'generic'].includes(process.env.PLATFORM_OIDC_STUB) || process.env.PLATFORM_DEMONSTRATION_DATA === 'true') {
  throw new Error('Production containers refuse development tokens, simulated sign-in and demonstration data.')
 }
}
await import('../../scripts/serve-platform.mjs')

export { ENTRY_ID, buildAllowlist, parseCommand } from './allowlist.js'
export { LAUNCHER_HOST, LOOPBACK, checkRequest, ownOrigins, startRefusal } from './guard.js'
export { LauncherError, createProcessManager, probePort } from './processes.js'
export { DEFAULT_PORT, createLauncherServer } from './server.js'

export const moduleLauncherPackage = {
  name: '@highered/module-launcher',
  scope: 'shared',
  title: 'Module launcher',
  summary: 'Localhost only: a local page that starts, stops and opens each module from the commands recorded in the catalog.',
  approach: {
    scope: 'loopback-only-refuses-production-and-hosted-environments-never-built-or-deployed',
    commands: 'exact-allowlist-from-the-catalog-no-shell-nothing-from-the-request',
    requests: 'own-host-own-origin-startup-token',
  },
}

export default moduleLauncherPackage

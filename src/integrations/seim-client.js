export const getSEIMRuntimeConfig = ({ env = import.meta.env || {} } = {}) => {
  const endpoint = String(env.VITE_SEIM_ENDPOINT || env.SEIM_ENDPOINT || 'https://siem.campus.example/api/events').trim()
  const enabled = String(env.VITE_SEIM_ENABLED || env.SEIM_ENABLED || 'true').toLowerCase() === 'true'
  const apiKey = String(env.VITE_SEIM_API_KEY || env.SEIM_API_KEY || 'mock-seim-key').trim()
  const source = String(env.VITE_SEIM_SOURCE || env.SEIM_SOURCE || 'highered-finaid-portal').trim()

  return {
    enabled,
    endpoint,
    apiKey,
    source,
    mode: enabled && endpoint ? 'live' : 'mock',
    secureTransport: endpoint.startsWith('https://'),
  }
}

export const buildSEIMExportPayload = ({
  taskName = 'financial-aid-sync',
  status = 'running',
  severity = 'info',
  details = {},
  source = getSEIMRuntimeConfig().source,
} = {}) => ({
  timestamp: new Date().toISOString(),
  source,
  eventType: 'highered.operation.task',
  taskName,
  status,
  severity,
  details,
  routing: {
    destination: 'outbound-siem',
    sensitive: true,
  },
})

export const exportSEIMEvent = ({
  taskName = 'financial-aid-sync',
  status = 'running',
  severity = 'info',
  details = {},
} = {}) => {
  const config = getSEIMRuntimeConfig()
  const payload = buildSEIMExportPayload({
    taskName,
    status,
    severity,
    details,
    source: config.source,
  })

  return {
    config,
    payload,
    exported: config.enabled && config.endpoint ? true : false,
    mode: config.mode,
    transport: config.secureTransport ? 'https' : 'mock',
  }
}

try {
 const response = await fetch(`http://127.0.0.1:${Number(process.env.PLATFORM_PORT || 8787)}/v1/platform/health`, { signal: AbortSignal.timeout(2000) })
 const health = await response.json()
 process.exitCode = response.status === 200 && health.status === 'ok' ? 0 : 1
} catch { process.exitCode = 1 }

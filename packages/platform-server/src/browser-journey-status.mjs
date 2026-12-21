/** Fixture diagnostics contain only fixed route categories, HTTP methods and status codes. */
export const journeyResponseRecord = (method, pathname, status) => {
  const path = String(pathname || '').split('?')[0]
  const route = path === '/v1/platform/inbox' ? 'inbox'
    : path === '/v1/platform/auth/session' ? 'session'
      : path.startsWith('/v1/platform/proposals') ? 'proposal'
        : path.startsWith('/v1/platform/access-policy') ? 'access-policy'
          : path === '/v1/registration/schedule' ? 'schedule' : 'other'
  const verb = String(method || '').toUpperCase()
  return { route, method: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(verb) ? verb : 'OTHER', status: Number.isInteger(status) && status >= 100 && status <= 599 ? status : null }
}

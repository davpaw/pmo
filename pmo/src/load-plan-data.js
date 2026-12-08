/** Required build assets are public plan inputs, never a source of executable code. */
export async function loadPlanData(url, { fetchImpl = globalThis.fetch, documentObject = globalThis.document } = {}) {
  try {
    const response = await fetchImpl(url, { credentials: 'same-origin' })
    if (!response.ok) throw Error('Required plan asset is unavailable.')
    const value = await response.json()
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid plan asset.')
    return value
  } catch (error) {
    const app = documentObject?.getElementById('app')
    if (app) {
      app.textContent = 'The PMO plan could not be loaded. Reload to try again.'
      app.setAttribute('role', 'alert')
    }
    throw new Error('Required public PMO data could not be loaded.', { cause: error })
  }
}

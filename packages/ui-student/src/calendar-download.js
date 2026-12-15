/**
 * Hand a text file to the browser as a download: a Blob behind an object URL, a temporary link clicked once, and the URL
 * revoked afterwards so nothing is kept. No request is made; the content never leaves the device. The environment can be
 * supplied so the steps can be checked without a page.
 */
export const downloadFile = ({ content, filename, type = 'text/calendar;charset=utf-8' }, env = {}) => {
  const doc = env.document ?? globalThis.document, api = env.URL ?? globalThis.URL, BlobType = env.Blob ?? globalThis.Blob
  const later = env.later ?? ((run) => setTimeout(run, 1000))
  if (!doc?.createElement || !api?.createObjectURL || !BlobType) return { ok: false, code: 'NO_BROWSER' }
  const url = api.createObjectURL(new BlobType([content], { type }))
  try {
    const link = doc.createElement('a')
    link.href = url; link.download = filename; link.rel = 'noopener'; link.hidden = true
    doc.body.append(link); link.click(); link.remove()
    return { ok: true }
  } catch { return { ok: false, code: 'DOWNLOAD_FAILED' } } finally { later(() => api.revokeObjectURL(url)) }
}

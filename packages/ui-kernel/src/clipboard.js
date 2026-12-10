const fallbackCopy = (text, doc = globalThis.document) => {
  if (!doc?.createElement || !doc.body) return false
  const probe = doc.createElement('textarea')
  probe.value = text
  probe.setAttribute('readonly', 'readonly')
  probe.style.position = 'fixed'
  probe.style.opacity = '0'
  doc.body.appendChild(probe)
  probe.focus()
  probe.select()
  let copied = false
  try {
    copied = Boolean(doc.execCommand?.('copy'))
  } catch {
    copied = false
  }
  probe.remove()
  return copied
}

export const copyToClipboard = async (value, { clipboard = globalThis.navigator?.clipboard, documentRef = globalThis.document } = {}) => {
  const text = String(value ?? '').trim()
  if (!text) return false
  if (clipboard?.writeText) {
    try {
      await clipboard.writeText(text)
      return true
    } catch {
      return fallbackCopy(text, documentRef)
    }
  }
  return fallbackCopy(text, documentRef)
}

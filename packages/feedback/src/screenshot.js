/** Browser-only raster capture. Private subtrees never enter the serialized image.
 * External media, editable values, embedded documents and shadow trees are masked.
 * This intentionally omits external assets rather than fetching them during capture.
 */
export const MAX_SCREENSHOT_BYTES = 1024 * 1024
export const MAX_SCREENSHOT_SIDE = 2048
const PRIVATE = '[data-private],[data-sensitive]'
const OMIT = new Set(['script', 'style', 'link', 'meta', 'noscript', 'template'])
const MASK = new Set(['input', 'textarea', 'select', 'iframe', 'object', 'embed', 'canvas', 'video', 'img', 'svg'])
const XHTML = 'http://www.w3.org/1999/xhtml'

export const screenshotArea = (rect, win) => {
  const x = Math.max(0, Math.floor(rect?.x ?? 0))
  const y = Math.max(0, Math.floor(rect?.y ?? 0))
  const width = Math.min(Math.ceil(rect?.width ?? win.innerWidth), win.innerWidth - x)
  const height = Math.min(Math.ceil(rect?.height ?? win.innerHeight), win.innerHeight - y)
  if (![x, y, width, height].every(Number.isFinite) || width < 8 || height < 8) throw new Error('Choose a visible area first.')
  return { x, y, width, height }
}

export const sanitizedScreenshotTree = (doc) => {
  const win = doc.defaultView
  let count = 0
  const copy = (source) => {
    if (++count > 20000) throw new Error('This page is too large to capture safely.')
    if (source.nodeType === 3) return doc.createTextNode(source.nodeValue)
    if (source.nodeType !== 1 || OMIT.has(source.localName) || source.id === 'highered-feedback' || source.id === 'highered-feedback-launcher') return null
    const target = doc.createElementNS(XHTML, 'div')
    const masked = source.closest(PRIVATE) || MASK.has(source.localName) || source.localName.includes('-') || source.shadowRoot || source.isContentEditable
    const style = win.getComputedStyle(source)
    for (const property of style) {
      const value = style.getPropertyValue(property)
      // No URLs, generated content, source attributes, event handlers or identifiers.
      if (!property.startsWith('--') && !/url\s*\(|attr\s*\(/i.test(value) && !['content', 'animation', 'transition'].some((name) => property.startsWith(name))) target.style.setProperty(property, value)
    }
    // The foreignObject spans document coordinates; keep viewport-fixed items
    // at their current visible position after the document is offset for scroll.
    if (style.position === 'fixed') {
      const bounds = source.getBoundingClientRect()
      Object.assign(target.style, { top: `${bounds.top + win.scrollY}px`, left: `${bounds.left + win.scrollX}px`, right: 'auto', bottom: 'auto', width: `${bounds.width}px`, height: `${bounds.height}px` })
    }
    if (masked) {
      const bounds = source.getBoundingClientRect()
      target.style.cssText += `;display:${style.display === 'inline' ? 'inline-block' : style.display};box-sizing:border-box;width:${bounds.width}px;height:${bounds.height}px;min-width:0;min-height:0;background:GrayText;color:transparent;border:0;box-shadow:none;filter:blur(3px);overflow:hidden;`
      return target
    }
    // Retain semantic layout for tables and lists, without copying any attributes.
    const element = doc.createElementNS(XHTML, source.localName.includes('-') ? 'div' : source.localName)
    element.style.cssText = target.style.cssText
    for (const child of source.childNodes) { const cloned = copy(child); if (cloned) element.append(cloned) }
    if (source.scrollTop || source.scrollLeft) {
      const wrapper = doc.createElementNS(XHTML, 'div')
      wrapper.style.transform = `translate(${-source.scrollLeft}px, ${-source.scrollTop}px)`
      wrapper.append(...element.childNodes)
      element.append(wrapper)
    }
    return element
  }
  return copy(doc.body)
}

export const captureScreenshot = async ({ doc, rect, confirm = (message) => doc.defaultView.confirm(message) }) => {
  if (!doc.querySelector(PRIVATE) && !await confirm('This page has no marked private regions. Check that it contains no personal information. Attach a screenshot?')) return null
  const win = doc.defaultView
  const area = screenshotArea(rect, win)
  const tree = sanitizedScreenshotTree(doc)
  const serialized = new win.XMLSerializer().serializeToString(tree)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${area.width}" height="${area.height}"><foreignObject x="${-area.x - win.scrollX}" y="${-area.y - win.scrollY}" width="${Math.max(doc.documentElement.scrollWidth, win.innerWidth)}" height="${Math.max(doc.documentElement.scrollHeight, win.innerHeight)}">${serialized}</foreignObject></svg>`
  const image = new win.Image()
  await new Promise((resolve, reject) => {
    image.onload = resolve
    image.onerror = () => reject(new Error('This browser could not capture the page safely.'))
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  })
  const scale = Math.min(1, MAX_SCREENSHOT_SIDE / area.width, MAX_SCREENSHOT_SIDE / area.height)
  const canvas = doc.createElement('canvas')
  canvas.width = Math.max(1, Math.round(area.width * scale))
  canvas.height = Math.max(1, Math.round(area.height * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Screenshot capture is unavailable.')
  context.fillStyle = win.getComputedStyle(doc.documentElement).backgroundColor || 'Canvas'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  const data = canvas.toDataURL('image/png').split(',')[1]
  if (data.length * 3 / 4 > MAX_SCREENSHOT_BYTES) throw new Error('The screenshot is too large. Select a smaller area.')
  return { mimeType: 'image/png', data, width: canvas.width, height: canvas.height }
}

/** Presentation layer only: guided annotations never invoke product actions. */

const clamp = (value, min, max) => Math.min(Math.max(value, min), max)

let activeAutoDemo = null

export const normalizeAutoDemoIndex = (index, count) => {
  if (!count) return 0
  return ((Number(index) || 0) % count + count) % count
}

export const autoDemoLabel = (index, count) => `${normalizeAutoDemoIndex(index, count) + 1} of ${count}`

const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

export const closeActiveAutoDemo = ({ silent = false } = {}) => {
  if (!activeAutoDemo) return false
  const current = activeAutoDemo
  activeAutoDemo = null
  current.close({ silent })
  return true
}

export const startAutoDemo = ({ beats = [], onClose = () => {} } = {}) => {
  if (activeAutoDemo) activeAutoDemo.close({ silent: true })
  if (!beats.length) return null

  const restoreFocus = document.activeElement instanceof HTMLElement ? document.activeElement : document.querySelector('#app')
  let index = 0
  let timer = null
  let cursorHistory = []
  let closed = false
  const layer = document.createElement('section')
  layer.className = 'auto-demo-layer'
  layer.setAttribute('aria-label', 'Guided demo overlay')
  document.body.append(layer)

  const stopTimer = () => {
    if (timer) window.clearTimeout(timer)
    timer = null
  }
  const close = ({ silent = false } = {}) => {
    if (closed) return
    closed = true
    stopTimer()
    activeAutoDemo = null
    layer.remove()
    if (!silent) onClose()
    if (!silent) {
      const focusTarget = restoreFocus && document.contains(restoreFocus) ? restoreFocus : document.querySelector('#app')
      focusTarget?.focus?.()
    }
  }
  const targetFor = (beat) => document.querySelector(`[data-demo-anchor="${beat.anchor}"]`)
  const position = (beat) => {
    const target = targetFor(beat)
    if (!target) return { x: window.innerWidth / 2, y: window.innerHeight / 2, balloonX: 24, balloonY: 24, below: false }
    // The overlay must land on the same rectangle it annotates. Cursor motion
    // supplies the visual transition; an immediate scroll avoids measuring a
    // transient position during a browser's smooth-scroll animation.
    target.scrollIntoView({ behavior: 'auto', block: 'center' })
    const rect = target.getBoundingClientRect()
    const x = clamp(rect.left + Math.min(rect.width * 0.74, 210), 28, window.innerWidth - 28)
    const y = clamp(rect.top + Math.min(rect.height * 0.3, 90), 30, window.innerHeight - 30)
    const below = rect.top < 190
    const balloonX = clamp(x + (x > window.innerWidth * 0.58 ? -380 : 34), 16, window.innerWidth - 370)
    const balloonY = clamp(below ? y + 42 : y - 190, 16, window.innerHeight - 220)
    return { x, y, balloonX, balloonY, below }
  }
  const schedule = () => {
    stopTimer()
    timer = window.setTimeout(() => show(index + 1), beats[index].duration)
  }
  const show = (nextIndex) => {
    if (closed) return
    index = normalizeAutoDemoIndex(nextIndex, beats.length)
    const beat = beats[index]
    const point = position(beat)
    cursorHistory = [{ x: point.x, y: point.y }, ...cursorHistory].slice(0, 3)
    layer.innerHTML = `
      <div class="auto-demo-dim"></div>
      <div class="auto-demo-trail">${cursorHistory.slice(1).map((trail, trailIndex) => `<i style="--trail-x:${trail.x}px;--trail-y:${trail.y}px;--trail-delay:${trailIndex * 70}ms"></i>`).join('')}</div>
      <div class="auto-demo-cursor" style="--cursor-x:${point.x}px;--cursor-y:${point.y}px" aria-hidden="true"><span></span></div>
      <article class="auto-demo-balloon ${point.below ? 'is-below' : ''}" style="--balloon-x:${point.balloonX}px;--balloon-y:${point.balloonY}px">
        <div class="auto-demo-balloon-head"><span>Guided story · ${autoDemoLabel(index, beats.length)}</span><button type="button" data-auto-demo-close aria-label="Close guided demo">×</button></div>
        <h2>${escapeHtml(beat.title)}</h2><p>${escapeHtml(beat.body)}</p>
        <div class="auto-demo-controls"><button type="button" class="secondary-button" data-auto-demo-prev ${index === 0 ? 'disabled' : ''}>Back</button><button type="button" class="primary-button" data-auto-demo-next>${index === beats.length - 1 ? 'Replay' : 'Next'}</button></div>
      </article>`
    layer.querySelector('[data-auto-demo-close]')?.addEventListener('click', () => close())
    layer.querySelector('[data-auto-demo-prev]')?.addEventListener('click', () => show(index - 1))
    layer.querySelector('[data-auto-demo-next]')?.addEventListener('click', () => show(index === beats.length - 1 ? 0 : index + 1))
    schedule()
  }
  activeAutoDemo = { close }
  show(0)
  return { close, next: () => show(index + 1), previous: () => show(index - 1) }
}

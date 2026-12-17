import { renderAppHtml } from './shell.js'

/**
 * Text budget helper (step 8.2.35), the measure of docs/plans/TEXT-AUDIT-2026-12-17.md as a function package tests can call.
 *
 *   measureMarkup(markup)  -> { titleWords, proseWords, totalWords, headingWords, controlWords, labelWords, valueWords,
 *                               longLabels, longButtons, longLabelsAndButtons, proseBlocks }
 *   measureScreen(state, meta) -> the same for the main column of the rendered app (the rail, header, ask box with its lead pills,
 *                               demo bar and prototype footer are shell chrome shared by every role and are not counted)
 *   budgetViolations(measure) -> [] when within TEXT_BUDGET, else one sentence per limit that is exceeded
 *
 * Title is the first h1 or h2. Prose is any text block of 12 words or more that is not a heading or a control. A control is a
 * button, chip, pill or ds-button (an inline chip or pill is its own run); labels are label, th, dt and summary text. Words are counted as runs of non-space characters.
 * Pure string work: it reads the markup, changes nothing and needs no browser.
 */
export const TEXT_BUDGET = Object.freeze({ titleWords: 6, proseWords: 20, totalWords: 120, labelWords: 4, buttonWords: 4, proseBlockWords: 12 })

const VOID = new Set(['input', 'br', 'img', 'hr', 'meta', 'link', 'source', 'wbr', 'col'])
const INLINE = new Set(['span', 'b', 'strong', 'em', 'i', 'a', 'code', 'small', 'time', 'bdi', 'abbr', 'mark', 'sub', 'sup', 'u'])
const SKIP_TAGS = new Set(['script', 'style', 'svg', 'template'])
const SKIP_CLASS = /\bask-first\b|\bproto-foot\b|\bds-demo-bar\b/
const CONTROL_CLASS = /\b(chip|ds-pill|ds-button)\b/
const LABEL_KINDS = new Set(['label', 'th', 'dt', 'summary'])
const NAMED = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", rsquo: "'", lsquo: "'" }
const decode = (value) => value
  .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
  .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
  .replace(/&([a-z]+);/gi, (_, name) => NAMED[name.toLowerCase()] ?? ' ')

const countWords = (value) => value.split(/\s+/).filter(Boolean).length

/** The text runs of some markup: [{ text, kind (nearest block tag), cls }], skipping scripts, styles, svg and shell chrome. */
const runsOf = (markup) => {
  const pattern = /<!--[\s\S]*?-->|<\/?([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>|([^<]+)/g
  const stack = []
  const out = []
  let current = null
  let skipDepth = 0
  const flush = () => {
    if (current && current.text.trim()) out.push({ text: decode(current.text).replace(/\s+/g, ' ').trim(), kind: current.kind, cls: current.cls })
    current = null
  }
  let match
  while ((match = pattern.exec(markup))) {
    if (match[3] !== undefined) {
      if (skipDepth) continue
      if (!current) {
        const tags = stack.map((item) => item.tag).reverse()
        current = { text: '', kind: tags.find((tag) => !INLINE.has(tag)) || 'div', cls: stack.map((item) => item.cls).reverse().find(Boolean) || '' }
      }
      current.text += match[3]
      continue
    }
    if (!match[1]) continue
    const tag = match[1].toLowerCase()
    if (match[0][1] === '/') {
      let index = stack.length - 1
      while (index >= 0 && stack[index].tag !== tag) index -= 1
      if (index < 0) continue
      const closed = stack.splice(index)[0]
      if (closed.skip) skipDepth -= 1
      const closedControl = CONTROL_CLASS.test(closed.cls)
      if (!INLINE.has(tag) || closedControl) flush()
      continue
    }
    const cls = /class="([^"]*)"/.exec(match[2])?.[1] || ''
    if (!INLINE.has(tag) || CONTROL_CLASS.test(cls)) flush()
    if (VOID.has(tag) || match[0].endsWith('/>')) continue
    const skip = SKIP_TAGS.has(tag) || SKIP_CLASS.test(cls)
    stack.push({ tag, cls, skip })
    if (skip) skipDepth += 1
  }
  flush()
  return out
}

/** Measures rendered markup against the audit's definitions. */
export const measureMarkup = (markup) => {
  const runs = runsOf(String(markup ?? ''))
  const title = runs.find((run) => /^h[12]$/.test(run.kind))?.text || ''
  const m = { titleWords: countWords(title), proseWords: 0, totalWords: 0, headingWords: 0, controlWords: 0, labelWords: 0, valueWords: 0, longLabels: 0, longButtons: 0, proseBlocks: [] }
  for (const run of runs) {
    const words = countWords(run.text)
    m.totalWords += words
    if (run.kind === 'button' || CONTROL_CLASS.test(run.cls)) { m.controlWords += words; if (words > TEXT_BUDGET.buttonWords) m.longButtons += 1 }
    else if (/^h[1-6]$/.test(run.kind)) m.headingWords += words
    else if (words >= TEXT_BUDGET.proseBlockWords) { m.proseWords += words; m.proseBlocks.push(run.text) }
    else if (LABEL_KINDS.has(run.kind)) { m.labelWords += words; if (words > TEXT_BUDGET.labelWords) m.longLabels += 1 }
    else m.valueWords += words
  }
  m.longLabelsAndButtons = m.longLabels + m.longButtons
  return m
}

/** Measures the main column of the app for a state: what the person reads on the current screen. */
export const measureScreen = (state, meta) => {
  const page = renderAppHtml(state, meta)
  const start = page.indexOf('<main class="ds-main"')
  const end = start < 0 ? -1 : page.indexOf('</main>', start)
  if (start < 0 || end < 0) throw new Error('The rendered app has no main column to measure')
  return measureMarkup(page.slice(start, end))
}

/** One sentence for each limit the measure exceeds; an empty list means the screen is within the budget. */
export const budgetViolations = (m) => {
  const found = []
  if (m.titleWords > TEXT_BUDGET.titleWords) found.push(`The title has ${m.titleWords} words; the most is ${TEXT_BUDGET.titleWords}`)
  if (m.proseWords > TEXT_BUDGET.proseWords) found.push(`The prose has ${m.proseWords} words; the most is ${TEXT_BUDGET.proseWords}`)
  if (m.totalWords > TEXT_BUDGET.totalWords) found.push(`The screen has ${m.totalWords} words; the most is ${TEXT_BUDGET.totalWords}`)
  if (m.longLabels) found.push(`${m.longLabels} label${m.longLabels === 1 ? '' : 's'} over ${TEXT_BUDGET.labelWords} words`)
  if (m.longButtons) found.push(`${m.longButtons} button${m.longButtons === 1 ? '' : 's'} or pill${m.longButtons === 1 ? '' : 's'} over ${TEXT_BUDGET.buttonWords} words`)
  return found
}

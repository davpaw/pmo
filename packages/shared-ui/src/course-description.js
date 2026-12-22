import MarkdownIt from 'markdown-it'
import { escapeHtml } from './escape.js'
import { html, raw } from './html.js'

// Source is untrusted. Markdown-it escapes text, disables HTML, and validates
// links before rendering; no plugins or caller-controlled renderer are accepted.
const markdown = new MarkdownIt({ html: false, linkify: false, typographer: false })
markdown.validateLink = (url) => {
  if (/[\u0000-\u0020\u007f\\]/.test(url) || /%(?:0[0-9a-f]|1[0-9a-f]|7f)/i.test(url)) return false
  if (url.startsWith('#')) return true
  if (url.startsWith('/') && !url.startsWith('//')) return true
  if (!/^(?:https?:\/\/|mailto:)/i.test(url)) return false
  try {
    const parsed = new URL(url)
    return ['http:', 'https:', 'mailto:'].includes(parsed.protocol) && !parsed.username && !parsed.password
  } catch { return false }
}

// Show the supplied image description as text, never an img or a network URL.
markdown.renderer.rules.image = (tokens, index, options, env, renderer) => escapeHtml(renderer.renderInlineAsText(tokens[index].children || [], options, env))
markdown.renderer.rules.heading_open = (tokens, index, options, env) => `<h${Math.min(6, env.headingBase + Number(tokens[index].tag.slice(1)) - 1)}>`
markdown.renderer.rules.heading_close = (tokens, index, options, env) => `</h${Math.min(6, env.headingBase + Number(tokens[index].tag.slice(1)) - 1)}>\n`
markdown.renderer.rules.table_open = (tokens, index, options, env) => `<div class="ds-course-description__table" role="region" tabindex="0" aria-label="${escapeHtml(env.tableLabel)}"><table>\n<thead>\n`
markdown.renderer.rules.thead_close = () => '</thead>\n<tbody>\n'
markdown.renderer.rules.tbody_close = () => '</tbody>\n'
markdown.renderer.rules.table_close = () => '</table></div>\n'
markdown.renderer.rules.th_open = () => '<th scope="col">'
markdown.renderer.rules.td_open = () => '<td>'

/**
 * Render a description without modifying its source. Callers retain `content`
 * for provenance/source display, and provide localized whole-message labels.
 * `format` is explicitly "markdown" or "plain-text" (the safe default).
 * `headingBase` is the first description heading level beneath the host heading.
 * Tables require a localized `tableLabel`; missing content requires `missingLabel`.
 * `language`, when known, is a source BCP 47 tag, not the interface language.
 * The return value composes with the shared html`` / toHtml() primitives.
 */
export const courseDescription = ({ content, format = 'plain-text', language, headingBase = 3, missingLabel, tableLabel } = {}) => {
  if (!['markdown', 'plain-text'].includes(format)) throw new TypeError('Unknown description format')
  if (!Number.isInteger(headingBase) || headingBase < 2 || headingBase > 6) throw new RangeError('headingBase must be from 2 to 6')
  if (language !== undefined && (typeof language !== 'string' || !/^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/.test(language))) throw new TypeError('Invalid source language')
  if (content !== null && content !== undefined && typeof content !== 'string') throw new TypeError('Description content must be a string or missing')
  if (content == null || content.trim() === '') {
    if (typeof missingLabel !== 'string' || !missingLabel.trim()) throw new TypeError('A localized missingLabel is required')
    return html`<div class="ds-course-description"><p>${missingLabel}</p></div>`
  }
  const lang = language ? raw(` lang="${escapeHtml(language)}"`) : ''
  if (format === 'plain-text') return html`<div class="ds-course-description"${lang}><p class="ds-course-description__plain">${content}</p></div>`
  const tokens = markdown.parse(content, {})
  if (tokens.some(token => token.type === 'table_open') && (typeof tableLabel !== 'string' || !tableLabel.trim())) throw new TypeError('A localized tableLabel is required')
  const rendered = markdown.renderer.render(tokens, markdown.options, { headingBase, tableLabel })
  return html`<div class="ds-course-description"${lang}>${raw(rendered)}</div>`
}
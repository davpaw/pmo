/** Small non-executing HTML reader for the explicitly supported server-rendered profile. */
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…', copy: '©', bull: '•', eacute: 'é' }
export const decodeEntities = (value) => String(value).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
  if (name[0] !== '#') return entities[name.toLowerCase()] ?? whole
  const code = name[1].toLowerCase() === 'x' ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1))
  return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '�'
})
const voids = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'])
export const readHtml = (html) => {
  const root = { tag: 'root', attrs: {}, children: [] }
  const stack = [root]
  const safe = String(html).replace(/<!--[^]*?-->|<(script|style)\b[^>]*>[^]*?<\/\1\s*>/gi, '')
  for (const token of safe.match(/<[^>]*>|[^<]+/g) || []) {
    if (token.startsWith('</')) {
      const tag = token.match(/^<\/\s*([\w:-]+)/)?.[1]?.toLowerCase()
      for (let i = stack.length - 1; i > 0; i--) if (stack[i].tag === tag) { stack.length = i; break }
    } else if (/^<[a-z]/i.test(token)) {
      const tag = token.match(/^<([\w:-]+)/)[1].toLowerCase()
      const attrs = {}
      for (const match of token.slice(tag.length + 1).matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs[match[1].toLowerCase()] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? '')
      const node = { tag, attrs, children: [] }
      stack.at(-1).children.push(node)
      if (!voids.has(tag) && !token.endsWith('/>')) stack.push(node)
    } else if (!token.startsWith('<')) stack.at(-1).children.push(decodeEntities(token))
  }
  return root
}
export const nodes = (root, predicate) => {
  const result = []
  const visit = (node) => { if (typeof node !== 'object') return; if (predicate(node)) result.push(node); for (const child of node.children) visit(child) }
  visit(root)
  return result
}
export const content = (node) => typeof node === 'string' ? node : !node ? '' : node.tag === 'br' ? '\n' : node.children.map(content).join(['p', 'div', 'td', 'tr'].includes(node.tag) ? ' ' : '')
export const clean = (node) => content(node).replace(/\s+/g, ' ').trim()
export const bySuffix = (root, suffix) => nodes(root, (node) => node.attrs.id?.endsWith(suffix))[0]

const resolve = (href, url) => { try { const target = new URL(href, url); target.hash = ''; return target.href } catch { return null } }
export const sourceLinks = (root, url) => nodes(root, (node) => node.tag === 'a' && node.attrs.href).map((node) => ({ url: resolve(node.attrs.href, url), label: clean(node), id: node.attrs.id || '', rel: node.attrs.rel || '' })).filter((item) => item.url)

export const parseCcacCategory = (html, url) => {
  const root = readHtml(html)
  const links = sourceLinks(root, url)
  const courses = links.filter((link) => /_rptCourses_.*_hplCourse$/.test(link.id)).map((link) => ({ ...link, advertisedSections: null }))
  for (const course of courses) {
    const price = bySuffix(root, course.id.replace(/.*(?=_rptCourses)/, '').replace('_hplCourse', '_lblPrice'))
    course.advertisedSections = Number(clean(price).match(/\((\d+) sections? available\)/i)?.[1] ?? NaN)
    if (!Number.isFinite(course.advertisedSections)) course.advertisedSections = null
  }
  const explicitEmpty = /no (?:courses|classes)(?: are)? (?:available|found)|no courses to display/i.test(clean(root))
  if (!courses.length && !explicitEmpty) throw new Error('Category layout not recognized: no course selectors or explicit empty marker')
  const next = links.filter((link) => /\bnext\b/i.test(link.rel) || /^(?:next(?: page)?|›|»)$/i.test(link.label)).map((link) => link.url)
  const downloads = links.filter((link) => /\.(?:csv|tsv|json|pdf|docx?|xlsx?)(?:\?|$)/i.test(link.url))
  return { courses, next, downloads, empty: explicitEmpty && !courses.length }
}

export const parseCcacDetail = (html, url) => {
  const root = readHtml(html)
  const titleNode = bySuffix(root, '_lblCourseName')
  const descriptionNode = bySuffix(root, '_lblCourseDesc')
  if (!titleNode || !descriptionNode) throw new Error('Course layout not recognized: missing title or description selector')
  const sections = []
  for (const row of nodes(root, (node) => node.tag === 'tr' && /_trRow$/.test(node.attrs.id || '') && Boolean(bySuffix(node, '_lblSectionName')))) {
    const get = (suffix) => clean(bySuffix(row, suffix))
    const lines = (suffix) => content(bySuffix(row, suffix)).split('\n').map((value) => value.trim()).filter(Boolean)
    const hidden = nodes(row, (node) => node.tag === 'input' && node.attrs.id?.endsWith('_hdfSectionID'))[0]
    const priceCell = nodes(row, (node) => node.tag === 'td' && /Price2/i.test(node.attrs.class || ''))[0]
    sections.push({ sectionCode: get('_lblSectionName'), sourceSectionId: hidden?.attrs.value || null, dates: lines('_lblDateRange'), days: lines('_lblDays'), times: lines('_lblTimes'), location: get('_hplLocation'), faculty: get('_lblFaculty'), priceText: clean(priceCell), sourceUrl: url })
  }
  if (!sections.length && !/no (?:sections|classes)(?: are)? (?:available|found)/i.test(clean(root))) throw new Error('Course layout not recognized: no section rows or explicit empty marker')
  return { title: clean(titleNode), description: clean(descriptionNode), sections, sourceUrl: url }
}

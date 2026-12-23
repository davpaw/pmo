/** Bounded syntax reader, NOT JavaScript evaluation. Only the explicitly reviewed
 * literal constructors below are understood. Unknown expressions fail closed.
 * No imports, function bodies, property getters, eval or VM are executed.
 */
import { PMO_ENTITY_BOUNDS } from '../../../src/contracts/pmo-entities.js'

export const tokenizeMetadata = source => {
  if (Buffer.byteLength(source) > PMO_ENTITY_BOUNDS.fileBytes) throw Error('Source byte limit')
  const tokens = []
  let offset = 0, line = 1
  while (offset < source.length) {
    const rest = source.slice(offset)
    const match = /^(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)/.exec(rest)
    if (match) { line += (match[0].match(/\n/g) || []).length; offset += match[0].length; continue }
    const token = /^(?:'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`|[A-Za-z_$][\w$]*|\d+(?:\.\d+)?|\.\.\.|===|=>|[^\s])/.exec(rest)?.[0]
    if (!token) throw Error('Unsupported syntax')
    tokens.push({ raw: token, line, endLine: line + (token.match(/\n/g) || []).length })
    if (tokens.length > PMO_ENTITY_BOUNDS.tokens) throw Error('Source token limit')
    offset += token.length; line += (token.match(/\n/g) || []).length
  }
  return tokens
}

export const metadataSyntax = (source, { catalogFields = null } = {}) => {
  const tokens = tokenizeMetadata(source)
  const declarations = new Map()
  let nesting = 0
  for (let i = 0; i < tokens.length - 2; i++) {
    if (['{', '[', '('].includes(tokens[i].raw)) nesting++
    if (['}', ']', ')'].includes(tokens[i].raw)) nesting--
    if (nesting === 0 && tokens[i].raw === 'const' && /^[A-Za-z_$][\w$]*$/.test(tokens[i + 1].raw) && tokens[i + 2].raw === '=') {
      const name = tokens[i + 1].raw
      if (declarations.has(name)) throw Error('Ambiguous declaration')
      declarations.set(name, i + 3)
    }
  }
  const literal = token => {
    if (/^['"]/.test(token.raw)) {
      // Reviewable plain literal text only; escape sequences are unsupported.
      if (token.raw.includes('\\')) throw Error('Unsupported escaped literal')
      return token.raw.slice(1, -1)
    }
    if (/^\d/.test(token.raw)) return Number(token.raw)
    if (token.raw === 'true') return true
    if (token.raw === 'false') return false
    if (token.raw === 'null') return null
    throw Error('Unsupported literal')
  }
  const read = (start, depth = 0, stack = []) => {
    if (depth > 32 || !tokens[start]) throw Error('Partial or recursive syntax')
    let i = start
    const take = raw => { if (tokens[i]?.raw !== raw) throw Error('Unsupported expression'); i++ }
    const raw = tokens[i].raw
    if (raw === '[' || raw === '{') {
      const array = raw === '[', end = array ? ']' : '}'
      i++
      const value = array ? [] : Object.create(null), entries = []
      while (tokens[i]?.raw !== end) {
        const begin = i
        if (tokens[i]?.raw === '...') {
          const spread = read(i + 1, depth + 1, stack); i = spread.next
          if (array || !spread.value || Array.isArray(spread.value)) throw Error('Unsupported spread')
          for (const [key, item] of Object.entries(spread.value)) { if (key in value) throw Error('Conflicting property'); value[key] = item }
          entries.push({ start: begin, end: i - 1, spread })
        } else if (array) {
          const item = read(i, depth + 1, stack); i = item.next; value.push(item.value); entries.push(item)
        } else {
          const key = /^['"]/.test(tokens[i]?.raw || '') ? literal(tokens[i]) : tokens[i]?.raw
          if (!/^[A-Za-z_$][\w$-]*$/.test(key || '') || ['__proto__', 'constructor', 'prototype'].includes(key) || key in value) throw Error('Conflicting or unsafe property')
          i++; take(':')
          const item = read(i, depth + 1, stack); i = item.next; value[key] = item.value
          entries.push({ key, ...item, start: begin })
        }
        if (tokens[i]?.raw !== end) take(',')
      }
      i++
      return { value, entries, start, end: i - 1, next: i }
    }
    if (/^['"]|^\d|^(?:true|false|null)$/.test(raw)) return { value: literal(tokens[i]), start, end: i, next: i + 1 }
    if (raw === 'Object' && tokens[i + 1]?.raw === '.' && tokens[i + 2]?.raw === 'freeze') {
      i += 3; take('('); const result = read(i, depth + 1, stack); i = result.next; take(')')
      return { ...result, start, end: i - 1, next: i }
    }
    if (raw === 'CATALOG_IMPORT_FIELDS') {
      const reviewed = "CATALOG_IMPORT_FIELDS.filter((field) => ['course_code', 'title', 'credits', 'subject', 'description', 'description_format', 'description_language'].includes(field.id)).map((field) => col(field.id, field.id === 'credits' ? 'number' : 'string', field.required))"
      const expected = tokenizeMetadata(reviewed).map(token => token.raw)
      if (!catalogFields || expected.some((token, index) => tokens[i + index]?.raw !== token)) throw Error('Unsupported catalog derivation')
      const selected = catalogFields.filter(field => ['course_code', 'title', 'credits', 'subject', 'description', 'description_format', 'description_language'].includes(field.id))
      return { value: selected.map(field => ({ id: field.id, type: field.id === 'credits' ? 'number' : 'string', required: field.required })), derived: true, start, end: i + expected.length - 1, next: i + expected.length }
    }
    if (['col', 'ref', 'supply', 'needs', 'MODULE'].includes(raw) && tokens[i + 1]?.raw === '(') {
      i += 2; const args = []
      while (tokens[i]?.raw !== ')') {
        const arg = read(i, depth + 1, stack); args.push(arg); i = arg.next
        if (tokens[i]?.raw !== ')') take(',')
      }
      i++
      const a = args.map(arg => arg.value)
      let value
      if (raw === 'col') { if (a.length < 1 || a.length > 4) throw Error('Unsupported column'); value = { id: a[0], type: a[1] ?? 'string', required: a[2] ?? false, ...(a[3] ?? {}) } }
      if (raw === 'ref') { if (a.length < 2 || a.length > 3) throw Error('Unsupported reference'); value = { column: a[0], entity: a[1], targetColumn: a[2] ?? a[0] } }
      if (raw === 'supply') { if (a.length < 3 || a.length > 4) throw Error('Unsupported supply'); value = { kind: a[0], source: a[1], owner: a[2], ...(a[3] ?? {}) } }
      if (raw === 'MODULE') { if (a.length !== 4) throw Error('Unsupported module'); value = { id: a[0], workspaceId: a[1], apiNamespace: a[2], packageName: a[3] } }
      if (raw === 'needs') { if (a.length !== 2) throw Error('Unsupported needs'); value = Object.fromEntries(Object.entries(a[1]).map(([key, entities]) => [`highered.${a[0]}.${key}`, entities])) }
      return { value, args, constructor: raw, start, end: i - 1, next: i }
    }
    if (declarations.has(raw)) {
      if (stack.includes(raw)) throw Error('Recursive declaration')
      const result = read(declarations.get(raw), depth + 1, [...stack, raw])
      // Only SOURCES literal members are supported, no arbitrary property access.
      if (tokens[i + 1]?.raw === '.') {
        if (raw !== 'SOURCES') throw Error('Unsupported member')
        const value = result.value[tokens[i + 2]?.raw]
        if (typeof value !== 'string') throw Error('Unknown source')
        return { value, start, end: i + 2, next: i + 3 }
      }
      return { ...result, start, end: i, next: i + 1 }
    }
    throw Error('Unsupported dynamic expression')
  }
  return {
    tokens, declarations,
    declaration(name) {
      if (!declarations.has(name)) throw Error('Declaration not recorded')
      const result = read(declarations.get(name))
      const next = tokens[result.next]?.raw
      if (next && !['export', 'const', ';'].includes(next)) throw Error('Unsupported declaration continuation')
      return result
    },
    read,
    range(node) { return { line: tokens[node.start].line, endLine: tokens[node.end].endLine } },
  }
}
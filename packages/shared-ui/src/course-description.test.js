import test from 'node:test'
import assert from 'node:assert/strict'
import { courseDescription, html, toHtml } from './index.js'

const render = (content, extra = {}) => toHtml(courseDescription({ content, format: 'markdown', tableLabel: 'Course table', ...extra }))

test('renders approved Markdown with source language, hierarchy, and semantic structures', () => {
  const source = '# Title\n\nText **bold** and *emphasis*.\n\n- one\n- two\n\n1. first\n\n> quote\n\n`inline`\n\n```js\nconst x = 1 < 2\n```\n\n| Course | Focus |\n| --- | --- |\n| A | B |'
  const output = render(source, { language: 'es-US', headingBase: 3 })
  assert.equal(source.startsWith('# Title'), true)
  for (const fragment of ['lang="es-US"', '<h3>Title</h3>', '<strong>bold</strong>', '<em>emphasis</em>', '<ul>', '<ol>', '<blockquote>', '<code>inline</code>', '<pre><code', '&lt; 2', '<table>', '<th scope="col">Course</th>', '<td>A</td>', 'role="region" tabindex="0"']) assert.ok(output.includes(fragment), fragment)
  assert.doesNotMatch(output, /<h1(?:\s|>)/)
  assert.match(render('###### deep', { headingBase: 4 }), /<h6>deep<\/h6>/)
  assert.match(toHtml(html`<section>${courseDescription({ content: source, format: 'plain-text' })}</section>`), /# Title/)
})

test('plain text is literal, missing is localized, and invalid contracts fail closed', () => {
  const plain = toHtml(courseDescription({ content: '**bold**\n<script>x</script>', language: 'ar' }))
  assert.match(plain, /\*\*bold\*\*/)
  assert.match(plain, /&lt;script&gt;/)
  assert.match(toHtml(courseDescription({ content: null, missingLabel: 'Sin descripción' })), /Sin descripción/)
  assert.throws(() => courseDescription({ content: '' }), /missingLabel/)
  assert.throws(() => courseDescription({ content: 'x', format: 'html' }), /format/)
  assert.throws(() => courseDescription({ content: 'x', headingBase: 1 }), /headingBase/)
  assert.throws(() => courseDescription({ content: 'x', language: 'en" onmouseover="x' }), /language/)
  assert.throws(() => courseDescription({ content: '|a|\n|-|\n|b|', format: 'markdown' }), /tableLabel/)
})

test('rejects hostile HTML, link schemes and unsolicited images', () => {
  const source = '<script>alert(1)</script><style>body{display:none}</style><svg onload="alert(1)"></svg>\n\n![<img src=x onerror=alert(1)>](https://tracker.example/pixel)\n\n[x](javascript:alert(1)) [x](jAvAsCrIpT:alert(1)) [x](java&#x73;cript:alert(1)) [x](data:text/html,hi) [x](//evil.example) [x](https://good.example%0aevil)'
  const output = render(source)
  assert.doesNotMatch(output, /<(?:script|style|svg|img)\b/i)
  assert.doesNotMatch(output, /\shref=/i)
  assert.doesNotMatch(output, /<[^>]+\ssrc=/i)
  assert.match(output, /&lt;script&gt;/)
  assert.match(output, /&lt;img/)
  assert.doesNotMatch(output, /tracker\.example/)
})

test('allows only deliberate safe links and escapes attributes and labels', () => {
  const output = render('[web](https://example.org/a?x=1&y=2) [mail](mailto:a@example.org) [local](/catalog) [jump](#part) [bad](ftp://example.org)\n\n| A |\n| - |\n| B |', { tableLabel: 'Tabla "<curso>"' })
  for (const href of ['https://example.org/a?x=1&amp;y=2', 'mailto:a@example.org', '/catalog', '#part']) assert.ok(output.includes(`href="${href}"`), href)
  assert.doesNotMatch(output, /href="ftp:/)
  assert.match(output, /aria-label="Tabla &quot;&lt;curso&gt;&quot;"/)
})
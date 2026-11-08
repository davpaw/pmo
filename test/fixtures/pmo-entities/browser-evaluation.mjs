/** Explicit opt-in real production-browser evaluation; never contacts a live model.
 * Run after npm run build --workspace @highered/pmo with E45_PLAYWRIGHT_MODULE
 * pointing to an already installed Playwright module. No manifest/config edits.
 */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { preview } from 'vite'
import { createAgentService } from '../../../packages/pmo/src/agent/service.js'
import { resolveAgentConfig } from '../../../packages/pmo/src/agent/config.js'
import { createAgentMiddleware } from '../../../packages/pmo/src/node/agent-http.js'
import { scanHigherEdEntities } from '../../../packages/pmo/src/node/highered-entities.js'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const { chromium } = await import(process.env.E45_PLAYWRIGHT_MODULE)
const captures = [], errors = [], browserPosts = []
const provider = createServer(async (req, res) => {
  let text = ''; for await (const chunk of req) text += chunk
  const request = JSON.parse(text); captures.push(request)
  const schemaText = request.messages.find(m => m.content.includes('UNTRUSTED_SCHEMA_JSON'))?.content
  let reply = 'ok'
  if (schemaText) {
    const schema = JSON.parse(schemaText.split('UNTRUSTED_SCHEMA_JSON\n')[1].split('\nEND_UNTRUSTED_SCHEMA_JSON')[0])
    reply = `Every production SIS has no pronouns [${schema.evidence[0].citation}] <script>E45_RENDER_CANARY</script>`
  }
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify({ choices: [{ message: { content: reply } }] }))
})
await new Promise(resolve => provider.listen(0, '127.0.0.1', resolve))
const service = createAgentService({
  getConfig: () => resolveAgentConfig({ PMO_AGENT_API_KEY: 'evaluation-placeholder', PMO_AGENT_MODEL: 'independent-adversary', PMO_AGENT_BASE_URL: `http://127.0.0.1:${provider.address().port}/v1` }),
  loadKnowledge: () => 'Independent public metadata evaluation.',
  loadEntities: () => scanHigherEdEntities({ root }),
})
// Prepend only the test provider middleware; actual host config/producer/UI are unchanged.
const middleware = createAgentMiddleware({ service })
const host = await preview({ root: `${root}packages/pmo`, configFile: `${root}packages/pmo/vite.config.js`, preview: { host: '127.0.0.1', port: 4395, strictPort: true }, plugins: [{ name: 'e45-independent-provider', enforce: 'pre', configurePreviewServer(server) { server.middlewares.use(middleware) } }] })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' })
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', request => { if (request.url().endsWith('/api/agent/ask')) browserPosts.push(request.postDataJSON()) })
  await page.goto('http://127.0.0.1:4395/#/entities')
  const search = page.getByRole('searchbox', { name: 'Search entities and fields' })
  await search.waitFor(); await search.fill('student_id')
  const select = page.getByRole('button', { name: 'Students · HigherEd CSV import contract · complete', exact: true })
  await select.focus(); await page.keyboard.press('Enter')
  const inspector = page.getByRole('complementary', { name: 'Entity inspector' })
  await inspector.getByRole('heading', { name: /^Students/ }).waitFor()
  assert.equal(await inspector.locator('table').first().locator('tbody tr').count(), 7)
  assert.equal(await inspector.locator('table').nth(1).locator('tbody tr').count(), 2)
  assert.ok((await inspector.getByRole('link').first().getAttribute('href')).includes('/blob/'))
  const keyboard = { listSelection: true, graphRequired: false }
  const ask = page.getByRole('button', { name: 'Ask PMO Agent about entity' })
  await ask.focus(); await page.keyboard.press('Enter')
  const input = page.getByRole('textbox', { name: 'Question for the PMO Agent' })
  await input.fill('Does this entity have a field for pronouns?')
  const submit = page.getByRole('button', { name: 'Ask', exact: true })
  await submit.focus(); await page.keyboard.press('Enter')
  const log = page.getByRole('log', { name: 'Conversation' })
  await page.locator('.agent-msg-agent, .agent-msg-error').first().waitFor()
  const selectedAnswer = await log.innerText()
  // Record the actual production failure, not a passing selected-context claim.
  assert.match(selectedAnswer, /Entity context is stale/)
  keyboard.selectedContextAsk = 'FAIL F02: freshly selected context rejected as stale'
  const remove = page.getByRole('button', { name: 'Remove entity context' })
  await remove.focus(); await page.keyboard.press('Enter')
  assert.equal(await input.evaluate(el => document.activeElement === el), true)
  keyboard.contextRemoveFocus = true
  // Separate real freeform path, without a selected id pin; this is NOT a fix.
  await input.fill('Does highered.students.csv entity have a field for pronouns?')
  await submit.focus(); await page.keyboard.press('Enter')
  await page.getByText('Explanation unverified; citations are not automatic truth', { exact: true }).waitFor()
  assert.match(await log.innerText(), /absent-in-variant/)
  assert.match(await log.innerText(), /Every production SIS has no pronouns/)
  assert.equal(await log.locator('script').count(), 0)
  assert.deepEqual(Object.keys(browserPosts[0].entityContext).sort(), ['entityId', 'snapshotIdentity'])
  await page.getByRole('button', { name: 'Ask the PMO Agent', exact: true }).click()
  const relationship = inspector.getByRole('button', { name: /^Inspect / }).first()
  await relationship.focus(); await page.keyboard.press('Enter')
  assert.equal(await inspector.getByRole('heading').first().evaluate(el => document.activeElement === el), true)
  keyboard.relationshipFocus = true
  const clear = page.getByRole('button', { name: 'Clear selection' })
  await clear.focus(); await page.keyboard.press('Enter')
  assert.equal(await search.evaluate(el => document.activeElement === el), true)
  keyboard.clearSelectionFocus = true
  await select.focus(); await page.keyboard.press('Enter')
  await page.route('**/api/pmo/entities', route => route.request().method() === 'POST' ? route.abort() : route.continue())
  const refresh = page.getByRole('button', { name: 'Refresh entities', exact: true })
  await refresh.focus(); await page.keyboard.press('Enter')
  await page.getByRole('alert').waitFor()
  assert.match(await page.getByRole('alert').innerText(), /retained, marked stale/)
  assert.equal(await inspector.locator('table').first().locator('tbody tr').count(), 7)
  assert.match(await page.locator('.entities [role=status]').innerText(), /STALE/)
  const desktopAX = await inspector.ariaSnapshot()
  await page.setViewportSize({ width: 390, height: 844 })
  const mobile = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, transition: getComputedStyle(document.querySelector('.entities button')).transitionDuration, tableClient: document.querySelector('.entity-table').clientWidth, tableScroll: document.querySelector('.entity-table').scrollWidth }))
  assert.equal(mobile.document, mobile.viewport); assert.equal(mobile.transition, '0s')
  assert.equal(errors.length, 0)
  console.log(JSON.stringify({ hostRevision: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), url: page.url(), keyboard, mobile, selectedAnswer, browserPosts, schemaCalls: captures.filter(c => c.messages.some(m => m.content.includes('UNTRUSTED_SCHEMA_JSON'))).length, errors, findings: ['F02 fresh selected context rejected as stale', 'F01 false universal narrative is visible but labelled unverified'], screenReader: 'NOT PERFORMED; Playwright DOM/ARIA only', desktopAX }, null, 2))
} finally {
  await browser.close(); await new Promise(resolve => host.httpServer.close(resolve)); await new Promise(resolve => provider.close(resolve))
}
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('./main.js', import.meta.url), 'utf8')

test('the shell renders one main landmark that holds whichever of the four views is shown', () => {
  assert.equal((source.match(/<main[\s>]/g) || []).length, 1)
  assert.equal((source.match(/<\/main>/g) || []).length, 1)
  const open = source.indexOf('<main')
  const close = source.indexOf('</main>')
  for (const call of ['renderOverview(', 'renderMessagesView(', 'renderApprovalsView(', 'renderComposer(', 'renderMessageComposer()']) {
    const at = source.indexOf(`? ${call}`)
    if (at >= 0) assert.ok(at > open && at < close, `${call} is inside main`)
  }
  assert.ok(source.indexOf('</header>') < open, 'header stays outside main')
})

test('the active navigation button carries aria-current and no other does', () => {
  const views = ['overview', 'messages', 'approvals', 'compose']
  for (const view of views) {
    const line = source.split('\n').find(l => l.includes(`data-view="${view}"`) && l.includes('nav-link'))
    assert.ok(line && line.includes(`state.view === '${view}' ? raw(' aria-current="page"')`), `${view} marks itself current`)
  }
  assert.equal((source.match(/aria-current/g) || []).length, 4)
})

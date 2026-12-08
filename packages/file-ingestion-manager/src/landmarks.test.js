import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('./main.js', import.meta.url), 'utf8')

test('the console renders exactly one main landmark after the header', () => {
  assert.equal((source.match(/<main[\s>]/g) || []).length, 1)
  assert.equal((source.match(/<\/main>/g) || []).length, 1)
  const header = source.indexOf('</header>')
  const open = source.indexOf('<main')
  const close = source.indexOf('</main>')
  assert.ok(header > 0 && header < open, 'header stays outside main')
  for (const marker of ['Run configuration', 'Forensic analysis and recovery', 'Provider ingestion matrix']) {
    const at = source.indexOf(marker)
    assert.ok(at > open && at < close, `${marker} is inside main`)
  }
})

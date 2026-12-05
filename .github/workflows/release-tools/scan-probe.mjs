/** Prove exact fixture exceptions cannot hide a new credential or an identifier in another file. */
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
const dir = mkdtempSync(path.join(tmpdir(), 'release-scan-probe-'))
const config = fileURLToPath(new URL('./gitleaks.toml', import.meta.url))
const image = 'ghcr.io/gitleaks/gitleaks@sha256:b5918eb91b8d2473cec722f066abb4352e4ffdc4ec9f4283ec143aba9ec9ebc4'
try {
  const fixture = path.join(dir, 'packages/setup-orchestrator/src')
  mkdirSync(fixture, { recursive: true })
  writeFileSync(path.join(fixture, 'integration-adapters.test.js'), `const RAW_MODEL_KEY = '${'sk-proj-' + randomBytes(24).toString('hex')}';\n`)
  writeFileSync(path.join(dir, 'other.js'), `const key = '${['compliance', 'records', 'v1'].join('-')}';\n`)
  const run = spawnSync('docker', ['run', '--rm', '-w', '/probe', '-v', `${dir}:/probe`, '-v', `${config}:/config.toml:ro`, image, 'dir', '.', '--config', '/config.toml', '--redact', '--exit-code', '42', '--report-format', 'json', '--report-path', '/probe/findings.json'], { encoding: 'utf8', timeout: 60000 })
  assert.equal(run.status, 42, 'The release scanner must refuse new credentials under the exact exception configuration.')
  const findings = JSON.parse(readFileSync(path.join(dir, 'findings.json'), 'utf8'))
  for (const name of ['packages/setup-orchestrator/src/integration-adapters.test.js', 'other.js']) assert.ok(findings.some(row => row.File === name), `The exception unexpectedly hid ${name}.`)
  console.log('Release scan exceptions reject new credentials and identifiers in other files.')
} finally { rmSync(dir, { recursive: true, force: true }) }

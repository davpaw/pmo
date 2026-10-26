import test from 'node:test'
import assert from 'node:assert/strict'
import { createCampusLifeService, screenAnnouncement, resolveScreeningConfig } from './index.js'

test('institution conduct terms replace defaults, normalize case and never decide publication', () => {
  const config = resolveScreeningConfig({ riskTerms: [' Hazing ', 'DOXXING'], highRiskTermCount: 1 })
  assert.deepEqual(screenAnnouncement({ body: 'Hazing and doxxing' }, config), { hits: ['hazing', 'doxxing'], risk: 'high' })
  const service = createCampusLifeService(undefined, { conductStandard: { riskTerms: ['hazing'], highRiskTermCount: 0 } })
  assert.deepEqual(service.screenAnnouncement({ body: 'HAZING' }), { hits: ['hazing'], risk: 'high' })
  assert.equal(service.screenAnnouncement({ body: 'unsafe' }).risk, 'none')
  assert.equal('approved' in service.screenAnnouncement({ body: 'ordinary announcement' }), false)
  assert.throws(() => createCampusLifeService(undefined, { conductStandard: { riskTerms: [''] } }))
})

test('standalone Campus Life bundles the configured conduct standard, without other offices’ rules', async (t) => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { default: config } = await import('../vite.config.js')
  const root = mkdtempSync(join(tmpdir(), 'campus-policy-'))
  const previous = process.env.HIGHERED_INSTITUTION_POLICY_FILE
  t.after(() => { if (previous === undefined) delete process.env.HIGHERED_INSTITUTION_POLICY_FILE; else process.env.HIGHERED_INSTITUTION_POLICY_FILE = previous; rmSync(root, { recursive: true, force: true }) })
  process.env.HIGHERED_INSTITUTION_POLICY_FILE = join(root, 'rules.json')
  writeFileSync(process.env.HIGHERED_INSTITUTION_POLICY_FILE, JSON.stringify({ admissions: { minGpa: 3.7 }, conduct: { riskTerms: [' Hazing '], highRiskTermCount: 0 } }))
  const settings = config({ mode: 'test' }).define
  assert.deepEqual(Object.keys(settings), ['import.meta.env.HIGHERED_CONDUCT_STANDARD'])
  assert.deepEqual(JSON.parse(settings['import.meta.env.HIGHERED_CONDUCT_STANDARD']), { riskTerms: ['hazing'], highRiskTermCount: 0 })
  assert.equal(resolveScreeningConfig(JSON.parse(settings['import.meta.env.HIGHERED_CONDUCT_STANDARD'])).highRiskTermCount, 0)
})

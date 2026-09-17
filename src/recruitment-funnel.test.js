import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeRecruitmentFunnelState,
  RECRUITMENT_FUNNEL_VIEWS,
  RECRUITMENT_QUALITY_SERVICES,
  renderRecruitmentFunnel,
} from './recruitment-funnel.js'

test('recruitment funnel leads with operations and keeps quality and API as drill-downs', () => {
  assert.deepEqual(RECRUITMENT_FUNNEL_VIEWS.map((view) => view.id), ['overview', 'quality', 'api'])
  assert.equal(normalizeRecruitmentFunnelState({ view: 'quality' }).view, 'quality')
  assert.equal(normalizeRecruitmentFunnelState({ view: 'unknown' }).view, 'overview')
})

test('quality API covers intake, aggregate quality, and scoped prospect views', () => {
  assert.deepEqual(RECRUITMENT_QUALITY_SERVICES.map((service) => service.method), ['POST', 'GET', 'GET'])
  const html = renderRecruitmentFunnel({ escapeHtml: String })
  assert.match(html, /Origin survives cleanup/)
  assert.match(html, /field-level provenance/)
  assert.doesNotMatch(html, /admission decision\.<\/span>/)
})

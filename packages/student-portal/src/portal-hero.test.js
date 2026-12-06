import test from 'node:test'
import assert from 'node:assert/strict'
import { renderPortalHero } from './portal-hero.js'

const PAYLOAD = '<img src=x onerror=alert(1)>'

test('the portal header renders markup in the name, branding and roles as text', () => {
  const out = renderPortalHero({
    student: { name: PAYLOAD },
    portalBranding: { schoolNickname: PAYLOAD, schoolName: `"${PAYLOAD}"` },
    roleTags: [PAYLOAD, 'Student'],
    homeRoute: PAYLOAD,
  })
  assert.ok(!out.includes('<img'), out)
  assert.match(out, /<h1>&lt;img src=x onerror=alert\(1\)&gt;<\/h1>/)
  // route, nickname-line, name, school name and one role chip
  assert.equal(out.match(/&lt;img/g).length, 5)
  assert.match(out, /<span class="chip">Student<\/span>/)
})

test('the portal header keeps its structure for ordinary values', () => {
  const out = renderPortalHero({
    student: { name: 'Priya Shah' },
    portalBranding: { schoolName: 'Example College' },
    roleTags: ['Student'],
    homeRoute: 'home',
  })
  assert.match(out, /<p class="eyebrow">Example College · home<\/p>/)
  assert.match(out, /<h1>Priya Shah<\/h1>/)
  assert.match(out, /<p class="subline">Example College<\/p>/)
})

test('the header falls back to the default school when branding is empty', () => {
  const out = renderPortalHero({ student: { name: 'A' }, portalBranding: {}, roleTags: [], homeRoute: 'home' })
  assert.match(out, /University of Pittsburgh · home/)
})

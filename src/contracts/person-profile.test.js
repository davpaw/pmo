import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  AUTHORITIES, DEFAULT_VISIBILITY, FIELD_USES, HELD_INSTEAD, LEGAL_ONLY_CONTEXTS, LIMITS, NAME_USE_RULES, NOT_COLLECTED, NOT_HELD,
  PERSON_FIELDS, PERSON_FIELD_IDS, PERSON_OWNED_FIELDS, PERSON_PROFILE_ENTITY, PERSON_VOCABULARIES, PROTECTED_NAME_TERMS, VALUE_STATES,
  VIEWER_KINDS, VISIBILITY_LEVELS, WRITER_KINDS, ipedsCategory, isSafeNameText, isSafePronounText, mayView, personField,
  validatePersonProfile, validatePersonProfileContract, writeDecision,
} from './person-profile.js'
import { validateEntityDesign, modelEligible, pmoPrivacyClassFor } from './entity-design.js'
import { minimizeAIRouterRequest } from './ai-context.js'

const base = (extra = {}) => ({ personId: 'p-1000001', names: { legal: { full: 'Avery Quinn' } }, ...extra })
const ok = (profile) => { const result = validatePersonProfile(profile); assert.deepEqual(result.errors, [], JSON.stringify(result.errors)); return result }
const bad = (profile, path, code) => {
  const result = validatePersonProfile(profile)
  assert.equal(result.ok, false, `expected a refusal at ${path}`)
  const hit = result.errors.find((error) => error.path === path && (!code || error.code === code))
  assert.ok(hit, `no error at ${path}${code ? ` (${code})` : ''}: ${JSON.stringify(result.errors)}`)
  return hit
}
const provided = (value) => ({ state: 'provided', value })

test('the contract is sound: it passes the entity design standard and the registry rules', () => {
  assert.deepEqual(validatePersonProfileContract(), [])
  const design = validateEntityDesign(PERSON_PROFILE_ENTITY)
  assert.equal(design.ok, true, JSON.stringify(design.errors))
})

test('every field has the standard\'s metadata, is never public and is never model-eligible', () => {
  assert.ok(PERSON_FIELDS.length >= 30)
  for (const item of PERSON_FIELDS) {
    for (const key of ['label', 'description', 'classification', 'authority', 'retention']) assert.ok(typeof item[key] === 'string' && item[key].trim(), `${item.id} lacks ${key}`)
    assert.equal(item.personalData, true, item.id)
    assert.notEqual(item.classification, 'public', item.id)
    assert.equal(modelEligible(item), false, item.id)
    assert.ok(Object.hasOwn(AUTHORITIES, item.authority), item.id)
    assert.ok(item.uses.length > 0 && item.uses.every((use) => Object.hasOwn(FIELD_USES, use)), item.id)
    if (item.type === 'code') assert.ok(Object.hasOwn(PERSON_VOCABULARIES, item.vocabulary), `${item.id} names no code set`)
  }
  assert.equal(new Set(PERSON_FIELD_IDS).size, PERSON_FIELD_IDS.length)
})

test('no date of birth, tax, social security or passport number and no sexual orientation field exists, and the profile refuses them', () => {
  for (const banned of ['dateOfBirth', 'birthDate', 'dob', 'ssn', 'socialSecurityNumber', 'taxId', 'passportNumber', 'sexualOrientation']) {
    assert.ok(Object.hasOwn(NOT_HELD, banned) || Object.hasOwn(NOT_COLLECTED, banned), banned)
    assert.equal(PERSON_FIELD_IDS.some((id) => id.split('.').pop().toLowerCase() === banned.toLowerCase()), false, banned)
    bad(base({ [banned]: '1999-01-01' }), `profile.${banned}`, 'not_held')
    bad(base({ demographics: { [banned]: provided('x') } }), `demographics.${banned}`, 'not_held')
  }
  assert.ok(personField('demographics.ageBand') && personField('demographics.ageOfMajority'))
  assert.ok(HELD_INSTEAD.ageBand && HELD_INSTEAD.ageOfMajority)
  assert.equal(validatePersonProfile(base({ identifiers: [{ system: 'ssn', value: '123456789' }] })).ok, false)
})

test('a person with one name is valid, and so are accents, other scripts, apostrophes and hyphens; the name is held as written', () => {
  for (const full of ['Sukarno', 'Zoë Müller-O’Brien', 'Nguyễn Văn An', '李小龍', 'محمد بن سلمان', 'Søren Ångström', 'D\'Angelo Smith-Jones Jr.', 'Ng', 'María-José de la Cruz y Ortega', 'Ṭhomas Ṇair', 'Name‌With‍Joiners']) {
    const profile = base({ names: { legal: { full } } })
    ok(profile)
    assert.equal(profile.names.legal.full, full)
  }
  ok(base({ names: { legal: { full: 'Sukarno' } }, pronouns: { state: 'declined' } }))
  ok(base({ names: { legal: { full: 'Avery Quinn', given: 'Avery', middle: 'J', family: 'Quinn', suffix: 'III', prefix: 'Dr.' } } }))
  ok(base({ names: { legal: { full: 'Quinn' }, former: [{ full: 'Avery Smith', until: '2024-06-01' }, { full: 'A. Smith' }] } }))
})

test('a name has limits and cannot carry control, bidirectional or markup characters', () => {
  ok(base({ names: { legal: { full: 'A'.repeat(LIMITS.fullName) } } }))
  bad(base({ names: { legal: { full: 'A'.repeat(LIMITS.fullName + 1) } } }), 'names.legal.full', 'name')
  bad(base({ names: { legal: { full: '' } } }), 'names.legal.full', 'name')
  bad(base({ names: { legal: { full: '   ' } } }), 'names.legal.full', 'name')
  bad(base({ names: {} }), 'names.legal', 'shape')
  for (const hostile of ['<script>alert(1)</script>', 'Avery\nQuinn', 'Avery\u0000Quinn', 'Avery‮Quinn', 'Avery⁦Quinn', 'Avery Quinn', 'Avery﻿Quinn', 'Bob<b>']) {
    assert.equal(isSafeNameText(hostile, 300), false, JSON.stringify(hostile))
    bad(base({ names: { legal: { full: hostile } } }), 'names.legal.full', 'name')
  }
  bad(base({ names: { legal: { full: 'Avery', given: 'x'.repeat(LIMITS.namePart + 1) } } }), 'names.legal.given', 'name')
  bad(base({ names: { legal: { full: 'Avery', nickname: 'Av' } } }), 'names.legal.nickname', 'unsupported')
  bad(base({ names: { legal: { full: 'Avery' }, former: Array.from({ length: LIMITS.formerNames + 1 }, () => ({ full: 'x' })) } }), 'names.former', 'list')
})

test('a chosen name and a pronunciation are states, not blanks; declined and not asked are different and carry no value', () => {
  assert.notEqual(VALUE_STATES.declined, VALUE_STATES['not-asked'])
  ok(base({ names: { legal: { full: 'Avery Quinn' }, chosen: provided('Av'), pronunciation: provided({ text: 'AY-vuh-ree', audioRef: 'files/rec-1' }) } }))
  ok(base({ names: { legal: { full: 'Avery Quinn' }, chosen: { state: 'declined' } } }))
  ok(base({ names: { legal: { full: 'Avery Quinn' }, chosen: { state: 'not-asked' } } }))
  ok(base({ names: { legal: { full: 'Avery Quinn' }, chosen: { state: 'unknown' } } }))
  bad(base({ names: { legal: { full: 'A' }, chosen: { state: 'declined', value: 'Av' } } }), 'names.chosen', 'value_present')
  bad(base({ names: { legal: { full: 'A' }, chosen: { state: 'provided' } } }), 'names.chosen', 'value_missing')
  bad(base({ names: { legal: { full: 'A' }, chosen: { state: 'maybe' } } }), 'names.chosen', 'state')
  bad(base({ names: { legal: { full: 'A' }, chosen: provided('<img src=x>') } }), 'names.chosen', 'name')
  for (const audioRef of ['https://evil.example/x.mp3', '//evil.example/x', '../secret', 'files/../secret', '/abs/path', 'javascript:alert(1)', 'a b', 'files/rec-1/a/b/c/d']) {
    bad(base({ names: { legal: { full: 'A' }, pronunciation: provided({ text: 'ok', audioRef }) } }), 'names.pronunciation.audioRef', 'reference')
  }
  bad(base({ personId: 'a/b' }), 'personId', 'id')
})

test('pronouns are listed, written by the person, or "use my name only", and free text cannot carry markup or digits', () => {
  ok(base({ pronouns: provided({ kind: 'listed', sets: ['she-her'] }) }))
  ok(base({ pronouns: provided({ kind: 'listed', sets: ['they-them', 'she-her'] }) }))
  ok(base({ pronouns: provided({ kind: 'free-text', text: 'ze/hir' }) }))
  ok(base({ pronouns: provided({ kind: 'free-text', text: 'él/ella' }) }))
  ok(base({ pronouns: provided({ kind: 'name-only' }) }))
  ok(base({ pronouns: { state: 'declined' } }))
  ok(base({ pronouns: { state: 'not-asked' } }))
  bad(base({ pronouns: provided({ kind: 'listed', sets: ['xe-xem'] }) }), 'pronouns.sets', 'code')
  bad(base({ pronouns: provided({ kind: 'listed', sets: [] }) }), 'pronouns.sets', 'code')
  bad(base({ pronouns: provided({ kind: 'listed', sets: ['she-her', 'he-him', 'they-them', 'she-her'] }) }), 'pronouns.sets')
  bad(base({ pronouns: provided({ kind: 'listed', sets: ['she-her'], text: 'x' }) }), 'pronouns.text', 'value_present')
  bad(base({ pronouns: provided({ kind: 'free-text', text: 'ze/hir', sets: ['she-her'] }) }), 'pronouns.sets', 'value_present')
  bad(base({ pronouns: provided({ kind: 'name-only', text: 'x' }) }), 'pronouns', 'value_present')
  bad(base({ pronouns: provided({ kind: 'free-text', text: 'x'.repeat(LIMITS.pronounText + 1) }) }), 'pronouns.text', 'text')
  bad(base({ pronouns: provided({ kind: 'sometimes' }) }), 'pronouns.kind', 'code')
  for (const hostile of ['<b>she</b>', 'she/her 1', 'https://x.example', 'she\nher', '"; drop table', '{{name}}', 'she=her', '<', '', '  ', '/']) {
    assert.equal(isSafePronounText(hostile), false, JSON.stringify(hostile))
  }
  bad(base({ pronouns: provided({ kind: 'free-text', text: '<script>' }) }), 'pronouns.text', 'text')
  assert.equal(isSafePronounText('they / them'), true)
})

test('visibility defaults to the most private level and widens only as the person chooses', () => {
  assert.equal(DEFAULT_VISIBILITY, 'only-me')
  assert.equal(VISIBILITY_LEVELS[0], DEFAULT_VISIBILITY)
  ok(base({ visibility: { chosenName: 'instructors-of-my-courses', pronouns: 'staff-with-need', pronunciation: 'everyone', shareWithProxy: false } }))
  bad(base({ visibility: { chosenName: 'the-world' } }), 'visibility.chosenName', 'code')
  bad(base({ visibility: { shareWithProxy: 'yes' } }), 'visibility.shareWithProxy', 'boolean')
  bad(base({ visibility: { identifiers: 'everyone' } }), 'visibility.identifiers', 'unsupported')
  // Nothing is shown to anyone but the person until they choose.
  for (const viewer of VIEWER_KINDS) assert.equal(mayView({ viewer }), viewer === 'self', viewer)
  assert.equal(personField('visibility.shareWithProxy').authority, 'person')
})

test('who may see a value: each level reaches further, the person always sees their own, and a proxy needs sharing turned on', () => {
  const reach = { 'only-me': ['self'], 'staff-with-need': ['self', 'staff-with-need'], 'instructors-of-my-courses': ['self', 'staff-with-need', 'instructor-of-my-courses'], everyone: ['self', 'staff-with-need', 'instructor-of-my-courses', 'campus'] }
  for (const [visibility, allowed] of Object.entries(reach)) {
    for (const viewer of ['self', 'staff-with-need', 'instructor-of-my-courses', 'campus']) assert.equal(mayView({ visibility, viewer }), allowed.includes(viewer), `${visibility}/${viewer}`)
  }
  // A proxy is never reached by a level alone, at any level.
  for (const visibility of VISIBILITY_LEVELS) {
    assert.equal(mayView({ visibility, viewer: 'proxy' }), false, `proxy at ${visibility}`)
    assert.equal(mayView({ visibility, viewer: 'proxy', shareWithProxy: 'true' }), false)
    assert.equal(mayView({ visibility, viewer: 'proxy', shareWithProxy: true }), true)
  }
  assert.equal(mayView({ visibility: 'only-me', viewer: 'proxy', shareWithProxy: true }), true)
  assert.equal(mayView({ visibility: 'everyone', viewer: 'anonymous' }), false)
  assert.equal(mayView({ visibility: 'nonsense', viewer: 'campus' }), false)
  assert.equal(mayView({ visibility: undefined, viewer: 'campus' }), false)
})

test('precedence: an import never overwrites a person-owned value, and nothing but the person writes one', () => {
  assert.ok(PERSON_OWNED_FIELDS.includes('names.chosen') && PERSON_OWNED_FIELDS.includes('pronouns') && PERSON_OWNED_FIELDS.includes('names.pronunciation.text'))
  assert.ok(PERSON_OWNED_FIELDS.includes('visibility.chosenName') && PERSON_OWNED_FIELDS.includes('visibility.shareWithProxy'))
  for (const id of PERSON_OWNED_FIELDS) {
    for (const writer of WRITER_KINDS) {
      const decision = writeDecision({ field: id, writer })
      assert.equal(decision.allowed, writer === 'person', `${writer} -> ${id}`)
      if (writer !== 'person') assert.ok(['person_owned', 'proposal_only'].includes(decision.code), `${writer} -> ${id}: ${decision.code}`)
    }
  }
  assert.equal(writeDecision({ field: 'pronouns', writer: 'import' }).code, 'person_owned')
  assert.equal(writeDecision({ field: 'names.chosen', writer: 'registrar' }).code, 'person_owned')
  assert.equal(writeDecision({ field: 'names.chosen', writer: 'agent' }).code, 'proposal_only')
  // The institution owns the legal name; the person asks for a correction.
  for (const writer of ['registrar', 'hr', 'import']) assert.equal(writeDecision({ field: 'names.legal.full', writer }).allowed, true, writer)
  assert.equal(writeDecision({ field: 'names.legal.full', writer: 'person' }).code, 'institution_owned')
  for (const writer of ['proxy', 'admin', 'staff']) assert.equal(writeDecision({ field: 'names.legal.full', writer }).code, 'not_authorised', writer)
  assert.equal(writeDecision({ field: 'names.legal.full', writer: 'agent' }).code, 'proposal_only')
  // A recorded demographic comes from the system of record; the person goes through the registrar.
  assert.equal(writeDecision({ field: 'demographics.races', writer: 'import' }).allowed, true)
  assert.equal(writeDecision({ field: 'demographics.races', writer: 'person' }).code, 'institution_owned')
  // Contact: a source fills it until the person sets their own.
  assert.equal(writeDecision({ field: 'contact.phones', writer: 'import', hasPersonValue: false }).allowed, true)
  assert.equal(writeDecision({ field: 'contact.phones', writer: 'import', hasPersonValue: true }).code, 'person_owned')
  // Fail closed: a caller that does not say whether the person set a value never lets an import write.
  for (const missing of [undefined, null, 'false', 0]) assert.equal(writeDecision({ field: 'contact.phones', writer: 'import', hasPersonValue: missing }).code, 'provenance_unknown', String(missing))
  assert.equal(writeDecision({ field: 'contact.phones', writer: 'import' }).allowed, false)
  assert.equal(writeDecision({ field: 'contact.phones', writer: 'person', hasPersonValue: true }).allowed, true)
  assert.equal(writeDecision({ field: 'contact.phones', writer: 'registrar' }).allowed, false)
  assert.equal(writeDecision({ field: 'nope', writer: 'person' }).code, 'unknown_field')
  assert.equal(writeDecision({ field: 'pronouns', writer: 'wizard' }).code, 'unknown_writer')
  assert.equal(writeDecision({}).allowed, false)
})

test('name-use rules: legal documents use the legal name only, other surfaces use the chosen name and fall back to the legal name', () => {
  assert.deepEqual([...LEGAL_ONLY_CONTEXTS].sort(), ['diploma', 'federal-aid', 'immigration', 'tax-form', 'transcript'])
  for (const context of LEGAL_ONLY_CONTEXTS) {
    assert.equal(NAME_USE_RULES[context].name, 'legal')
    assert.equal(NAME_USE_RULES[context].showsPronouns, false)
  }
  for (const context of ['classroom-roster', 'lms-roster', 'email', 'advising', 'id-card', 'directory', 'proxy-portal']) {
    assert.equal(NAME_USE_RULES[context].name, 'chosen', context)
    assert.equal(NAME_USE_RULES[context].fallback, 'legal', context)
  }
  assert.deepEqual(Object.keys(NAME_USE_RULES).sort(), PERSON_VOCABULARIES['name-use-context'].values.map((item) => item.id).sort())
  assert.equal(NAME_USE_RULES['id-card'].explicit, true)
  assert.deepEqual(NAME_USE_RULES.directory.subjectTo, ['directory-information'])
  assert.equal(NAME_USE_RULES['proxy-portal'].requiresProxyShare, true)
  assert.equal(NAME_USE_RULES.email.audience, 'self')
  // Pronouns are shown on person-facing surfaces and never on a printed card, a directory or a legal document.
  assert.deepEqual(Object.keys(NAME_USE_RULES).filter((id) => NAME_USE_RULES[id].showsPronouns).sort(), ['advising', 'classroom-roster', 'lms-roster', 'proxy-portal'])
})

test('contact details are typed and effective-dated, and a bad number, country or period is refused', () => {
  ok(base({
    contact: {
      phones: [{ type: 'mobile', number: '+1 (412) 555-0100', effectiveFrom: '2026-01-01' }, { type: 'home', number: '412-555-0101', effectiveFrom: '2020-01-01', effectiveTo: '2025-12-31' }],
      addresses: [{ type: 'mailing', lines: ['12 Elm Street', 'Apt 4'], locality: 'Pittsburgh', region: 'PA', postalCode: '15213', country: 'US', effectiveFrom: '2026-01-01' }],
      alternateEmail: provided('avery@example.org'), preferredLanguage: provided('es'), preferredChannel: provided('sms'),
    },
  }))
  ok(base({ contact: { preferredLanguage: provided('zh-Hans'), alternateEmail: { state: 'declined' } } }))
  bad(base({ contact: { phones: [{ type: 'fax', number: '+14125550100', effectiveFrom: '2026-01-01' }] } }), 'contact.phones[0].type', 'code')
  bad(base({ contact: { phones: [{ type: 'mobile', number: 'call me', effectiveFrom: '2026-01-01' }] } }), 'contact.phones[0].number', 'phone')
  bad(base({ contact: { phones: [{ type: 'mobile', number: '+14125550100' }] } }), 'contact.phones[0].effectiveFrom', 'date')
  bad(base({ contact: { phones: [{ type: 'mobile', number: '+14125550100', effectiveFrom: '2026-02-01', effectiveTo: '2026-01-01' }] } }), 'contact.phones[0]', 'period')
  bad(base({ contact: { addresses: [{ type: 'mailing', lines: ['x'], country: 'USA', effectiveFrom: '2026-01-01' }] } }), 'contact.addresses[0].country', 'address')
  bad(base({ contact: { addresses: [{ type: 'mailing', lines: [], country: 'US', effectiveFrom: '2026-01-01' }] } }), 'contact.addresses[0].lines', 'address')
  bad(base({ contact: { addresses: [{ type: 'mailing', lines: ['<script>'], country: 'US', effectiveFrom: '2026-01-01' }] } }), 'contact.addresses[0].lines', 'address')
  bad(base({ contact: { preferredLanguage: provided('not a tag') } }), 'contact.preferredLanguage', 'language')
  bad(base({ contact: { alternateEmail: provided('not-an-email') } }), 'contact.alternateEmail', 'email')
  bad(base({ contact: { preferredChannel: provided('carrier-pigeon') } }), 'contact.preferredChannel', 'code')
  bad(base({ contact: { fax: '1' } }), 'contact.fax', 'unsupported')
  bad(base({ contact: { phones: Array.from({ length: LIMITS.phones + 1 }, () => ({ type: 'mobile', number: '+14125550100', effectiveFrom: '2026-01-01' })) } }), 'contact.phones', 'list')
})

test('emergency contacts name a person, a relationship, a phone and the date the person consented', () => {
  ok(base({ emergencyContacts: [{ name: 'Robin Quinn', relationship: 'parent', phone: '+14125550102', email: 'robin@example.org', consentedOn: '2026-09-01' }] }))
  bad(base({ emergencyContacts: [{ name: 'Robin', relationship: 'parent', phone: '+14125550102' }] }), 'emergencyContacts[0].consentedOn', 'date')
  bad(base({ emergencyContacts: [{ name: '', relationship: 'parent', phone: '+14125550102', consentedOn: '2026-09-01' }] }), 'emergencyContacts[0].name', 'name')
  bad(base({ emergencyContacts: [{ name: 'Robin', relationship: 'overlord', phone: '+14125550102', consentedOn: '2026-09-01' }] }), 'emergencyContacts[0].relationship', 'code')
  bad(base({ emergencyContacts: [{ name: 'Robin', relationship: 'parent', phone: 'x', consentedOn: '2026-09-01' }] }), 'emergencyContacts[0].phone', 'phone')
  bad(base({ emergencyContacts: Array.from({ length: LIMITS.emergencyContacts + 1 }, () => ({})) }), 'emergencyContacts', 'list')
  assert.deepEqual(personField('emergencyContacts').uses, ['safety'])
})

test('demographics use standard code sets, declined and unknown are distinct, and they are reporting-only', () => {
  ok(base({
    demographics: {
      sexRecorded: provided('female'), genderIdentity: provided({ code: 'another', text: 'agender' }), hispanicLatino: provided(false), races: provided(['asian', 'white']),
      citizenship: provided('permanent-resident'), residency: provided('in_state'), veteranStatus: { state: 'declined' }, firstGeneration: provided(true),
      ageBand: provided('18-24'), ageOfMajority: provided(true),
    },
  }))
  ok(base({ demographics: { genderIdentity: provided('non-binary'), races: { state: 'unknown' }, hispanicLatino: { state: 'not-asked' } } }))
  bad(base({ demographics: { sexRecorded: provided('other-thing') } }), 'demographics.sexRecorded', 'code')
  bad(base({ demographics: { races: provided([]) } }), 'demographics.races', 'code')
  bad(base({ demographics: { races: provided(['asian', 'asian']) } }), 'demographics.races', 'duplicate')
  bad(base({ demographics: { races: provided(['martian']) } }), 'demographics.races', 'code')
  bad(base({ demographics: { hispanicLatino: provided('yes') } }), 'demographics.hispanicLatino', 'boolean')
  bad(base({ demographics: { genderIdentity: provided({ code: 'another' }) } }), 'demographics.genderIdentity.text', 'text')
  bad(base({ demographics: { genderIdentity: provided('another') } }), 'demographics.genderIdentity', 'text')
  bad(base({ demographics: { genderIdentity: provided({ code: 'woman', text: 'x' }) } }), 'demographics.genderIdentity.text', 'value_present')
  bad(base({ demographics: { genderIdentity: provided({ code: 'another', text: '<b>x</b>' }) } }), 'demographics.genderIdentity.text', 'text')
  bad(base({ demographics: { ageBand: provided('0-5') } }), 'demographics.ageBand', 'code')
  bad(base({ demographics: { residency: { state: 'declined', value: 'in_state' } } }), 'demographics.residency', 'value_present')
  // Reporting-only fields are never displayed and never reach a model; no demographic selects who is contacted or decided about.
  for (const id of ['demographics.sexRecorded', 'demographics.genderIdentity', 'demographics.hispanicLatino', 'demographics.races', 'demographics.veteranStatus', 'demographics.firstGeneration', 'demographics.ageBand']) {
    const item = personField(id)
    assert.ok(item.uses.includes('reporting-only'), id)
    assert.equal(item.uses.includes('display'), false, id)
    assert.equal(item.modelUse, 'never', id)
    assert.equal(item.classification, 'sensitive', id)
    assert.equal(item.uses.includes('communication'), false, id)
  }
})

test('the IPEDS categories are the published nine, and the reporting category follows the published order', () => {
  assert.deepEqual(PERSON_VOCABULARIES['ipeds-reporting-category'].values.map((item) => item.external.ipeds), [
    'Hispanic/Latino', 'American Indian or Alaska Native', 'Asian', 'Black or African American', 'Native Hawaiian or Other Pacific Islander', 'White', 'Two or more races', 'Race and ethnicity unknown', 'U.S. nonresident',
  ])
  assert.deepEqual(PERSON_VOCABULARIES['race-category'].values.map((item) => item.external.ipeds), [
    'American Indian or Alaska Native', 'Asian', 'Black or African American', 'Native Hawaiian or Other Pacific Islander', 'White',
  ])
  const d = (extra) => ({ hispanicLatino: provided(false), races: provided(['asian']), citizenship: provided('us-citizen-or-national'), ...extra })
  assert.equal(ipedsCategory(d({})), 'asian')
  assert.equal(ipedsCategory(d({ races: provided(['asian', 'white']) })), 'two-or-more-races')
  assert.equal(ipedsCategory(d({ hispanicLatino: provided(true), races: provided(['asian', 'white']) })), 'hispanic-latino')
  assert.equal(ipedsCategory(d({ citizenship: provided('nonresident'), hispanicLatino: provided(true) })), 'us-nonresident')
  assert.equal(ipedsCategory(d({ races: { state: 'declined' }, hispanicLatino: { state: 'declined' } })), 'race-ethnicity-unknown')
  assert.equal(ipedsCategory({}), 'race-ethnicity-unknown')
  assert.equal(ipedsCategory(d({ citizenship: provided('nonresident'), races: { state: 'unknown' }, hispanicLatino: { state: 'unknown' } })), 'us-nonresident')
  // Sets the contract does not take from a published standard are labelled as college-configurable defaults.
  for (const id of ['pronoun-set', 'sex-recorded', 'gender-identity', 'citizenship-status', 'residency-status', 'veteran-status', 'age-band', 'phone-type', 'address-type', 'preferred-channel', 'emergency-relationship']) {
    assert.equal(PERSON_VOCABULARIES[id].source, 'college-configurable', id)
    assert.match(PERSON_VOCABULARIES[id].note, /default|configur/i, id)
    for (const value of PERSON_VOCABULARIES[id].values) assert.deepEqual(value.external, {}, `${id}.${value.id} maps to no external code`)
  }
})

test('identifiers link one person to the systems that hold them, and an LMS id names its issuer', () => {
  ok(base({ identifiers: [{ system: 'sis', value: 'S1000001' }, { system: 'lms', value: 'u-42', issuer: 'https://canvas.example.edu' }, { system: 'state', value: 'ST-998877' }] }))
  bad(base({ identifiers: [{ system: 'lms', value: 'u-42' }] }), 'identifiers[0].issuer', 'identifier')
  bad(base({ identifiers: [{ system: 'lms', value: 'u-42', issuer: 'http://insecure.example' }] }), 'identifiers[0].issuer', 'identifier')
  bad(base({ identifiers: [{ system: 'sis', value: 'S1', issuer: 'https://x.example' }] }), 'identifiers[0].issuer', 'value_present')
  bad(base({ identifiers: [{ system: 'sis', value: 'S 1; DROP' }] }), 'identifiers[0].value', 'identifier')
  bad(base({ identifiers: [{ system: 'sis', value: 'S1' }, { system: 'sis', value: 'S1' }] }), 'identifiers[1]', 'duplicate')
  bad(base({ identifiers: [{ system: 'national', value: '1' }] }), 'identifiers[0].system', 'code')
})

test('the profile refuses a non-object, a bad person id and a field it does not define', () => {
  assert.equal(validatePersonProfile(null).ok, false)
  assert.equal(validatePersonProfile([]).ok, false)
  assert.equal(validatePersonProfile('Avery').ok, false)
  bad({ names: { legal: { full: 'A' } } }, 'personId', 'id')
  bad(base({ personId: 'has space' }), 'personId', 'id')
  bad(base({ nickname: 'Av' }), 'profile.nickname', 'unsupported')
  bad(base({ maritalStatus: 'single' }), 'profile.maritalStatus', 'not_held')
  bad(base({ religion: 'x' }), 'profile.religion', 'not_held')
})

test('the field list covers the shape the validator accepts and nothing is classified weaker than its content', () => {
  for (const id of ['names.chosen', 'pronouns', 'names.pronunciation.text']) assert.equal(personField(id).modelUse, 'consent-only', id)
  // A pointer to a recording is never offered to a model.
  assert.equal(personField('names.pronunciation.audioRef').modelUse, 'never')
  for (const item of PERSON_FIELDS) {
    if (item.modelUse === 'consent-only') assert.equal(item.classification, 'identity', item.id)
    if (item.classification === 'sensitive') assert.equal(item.modelUse, 'never', item.id)
  }
  for (const id of ['contact.phones', 'contact.addresses', 'emergencyContacts', 'contact.alternateEmail', 'contact.preferredLanguage']) assert.equal(personField(id).classification, 'sensitive', id)
  // The entity browser may name an identity field but sees a sensitive one only as a schema.
  assert.equal(pmoPrivacyClassFor('sensitive', 'public-metadata'), 'sensitive-schema')
  assert.equal(pmoPrivacyClassFor('identity', 'public-metadata'), 'public-metadata')
})

test('nothing in the profile reaches a model today: the AI-egress gate withholds every person field it is offered', () => {
  const offered = {}
  for (const id of PERSON_FIELD_IDS) { offered[id.split('.')[0]] = 'value'; offered[id.split('.').pop()] = 'value'; offered[id] = 'value' }
  const result = minimizeAIRouterRequest({ context: offered })
  assert.deepEqual(result.request.context ?? {}, {})
  const withheld = new Set(result.withheld.map((entry) => entry.path))
  for (const key of Object.keys(offered)) assert.ok(withheld.has(key), `${key} was not withheld`)
})

test('protected-name coverage: the gate\'s reason label misses these sensitive fields, and the gap is recorded for step 7.9.5', () => {
  const source = fs.readFileSync(new URL('./ai-context.js', import.meta.url), 'utf8')
  const literal = source.match(/const PROTECTED_NAME = \/(.+)\/([a-z]*)\n/)
  assert.ok(literal, 'the protected-name pattern is still declared in ai-context.js')
  const pattern = new RegExp(literal[1], literal[2])
  const sensitive = PERSON_FIELDS.filter((item) => item.classification === 'sensitive' || Object.hasOwn(PROTECTED_NAME_TERMS, item.id))
  const unlabelled = sensitive.filter((item) => !pattern.test(`person.${item.id}`)).map((item) => item.id).sort()
  // The pattern only chooses the reason a withheld field is reported with (protected_record or unclassified); a field outside
  // the allow-list is withheld either way. Step 7.9.5 adds the terms; this list may only shrink.
  const known = ['display.reducedMotion', 'display.textSize', 'contact.preferredChannel', 'contact.preferredLanguage', 'demographics.ageBand', 'demographics.ageOfMajority', 'demographics.citizenship', 'demographics.firstGeneration', 'demographics.genderIdentity', 'demographics.hispanicLatino', 'demographics.residency', 'demographics.sexRecorded', 'demographics.veteranStatus', 'emergencyContacts', 'pronouns'].sort()
  for (const id of unlabelled) assert.ok(known.includes(id), `${id} is a new gap in the protected-name list`)
  for (const id of ['demographics.races', 'contact.phones', 'contact.addresses', 'contact.alternateEmail']) assert.ok(!unlabelled.includes(id), `${id} is already covered`)
})

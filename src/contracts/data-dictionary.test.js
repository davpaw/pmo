import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ATTRIBUTE_TYPES, CARDINALITIES, CHANGE_LEVELS, CUSTOMER_NAMESPACE, DATA_DICTIONARY_VERSION, ENTITY_KINDS, ENTITY_STATUSES, LIMITS, NAME_PATTERN, ORDERINGS, PERIOD_PARTS,
  PREFERRED_RULES, RESERVED_NAMES, TIGHTENING_RULES, attributeProblems, classifyTypeChange, unsafePattern, attributePrivacyClass, checkTightening, checkValue, childEntityId, classifyChange, countInterval,
  describeChildEntity, entityPrivacyClass, indexDictionary, inheritanceChain, isRequired, nameProblem, resolveEntity, retentionDays, toEntityDesign, validateCompositeType,
  validateDictionary, validateEntityDefinition, validateRecord,
  DEFAULT_CSV_DIALECT, classifyLayoutChange, csvHeader, csvLayout, csvTemplate, postgresDdl, relationalLayout, resolveStorage, sqlTypeFits,
  KEY_REFERENCE, LAST_FOUR_MIN_LENGTH, MASKED, MASK_RULES, MASK_RULE_TYPES, PROTECTION_KINDS, applyMask, classifyProtectionChange, displayValue, effectiveSecurity,
  keyRefProblem, looksLikeKeyMaterial, protectionProblems, securityProblems, maskingRulesFromAttributes, maskingRulesFromDictionary,
} from './data-dictionary.js'
import { CLASSIFICATIONS, pmoClassCeiling, validateEntityDesign } from './entity-design.js'

// ---- fixtures: five real entities, a person parent, a composite address and a college layer ------------------------

const attr = (name, type, extra = {}) => ({
  name, type, cardinality: 'one', description: `The ${name.replace(/_/g, ' ')} of the record.`, classification: 'public', personalData: false,
  authority: 'source system', retention: 'P7Y', ...extra,
})
const personal = (name, type, extra = {}) => attr(name, type, { classification: 'identity', personalData: true, ...extra })
// Sensitive and restricted personal values carry a protection; the fixture masks them fully unless a test says otherwise.
const MASK_FULL = Object.freeze({ kind: 'mask', mask: { rule: 'full' } })
const AT_REST = Object.freeze({ encryptionAtRest: { required: true, keyRef: 'vault://demo/keys/records' } })
const restricted = (name, type, extra = {}) => attr(name, type, { classification: 'restricted', personalData: true, protection: structuredClone(MASK_FULL), ...extra })
const part = (name, type, extra = {}) => ({ name, type, cardinality: 'optional', description: `The ${name.replace(/_/g, ' ')} of an address.`, classification: 'sensitive', personalData: true, protection: structuredClone(MASK_FULL), ...extra })
const base = (id, extra = {}) => ({
  id, kind: 'delivered', module: 'people', workspace: 'student-services', title: id.replace(/_/g, ' '), description: `The ${id.replace(/_/g, ' ')} entity.`, status: 'approved', version: 1, security: structuredClone(AT_REST), ...extra,
})

const addressType = () => ({
  id: 'address', title: 'Postal address', description: 'A postal address with its type, effective dates and a preferred flag.',
  parts: [
    part('address_type', 'string', { cardinality: 'one', maxLength: 20 }), part('line1', 'string', { cardinality: 'one' }), part('line2', 'string'), part('locality', 'string', { cardinality: 'one' }),
    part('region', 'string'), part('postal_code', 'string'), part('country', 'string', { cardinality: 'one', pattern: '^[A-Z]{2}$' }),
    part('valid_from', 'date'), part('valid_to', 'date'), part('preferred', 'boolean'), part('verified', 'boolean'),
  ],
})
const contactPreferenceType = () => ({
  id: 'contact_preference', title: 'Contact preference', description: 'A preferred channel and interval for an outlet of contact with a person.',
  parts: [
    part('channel', 'code', { vocabulary: 'contact-channel', cardinality: 'one' }), part('preferred', 'boolean'), part('valid_from', 'date'), part('valid_to', 'date'),
  ],
})
const accessSystemType = () => ({
  id: 'access_system', title: 'Access system', description: 'An access system for a student credential and its sync state.',
  parts: [
    part('system', 'string', { cardinality: 'one' }), part('sync', 'code', { vocabulary: 'access-sync-status', cardinality: 'one' }), part('last_verified', 'date'),
  ],
})
const vehicleType = () => ({
  id: 'vehicle', title: 'Vehicle', description: 'A licensed vehicle associated with a parking permit.',
  parts: [
    part('make', 'string', { cardinality: 'one' }), part('model', 'string', { cardinality: 'one' }), part('year', 'integer', { cardinality: 'one', min: 1900, max: 2100 }),
    part('license_plate', 'string', { cardinality: 'one' }), part('state', 'string', { cardinality: 'one', maxLength: 2, pattern: '^[A-Z]{2}$' }),
  ],
})

const fixture = () => ({
  version: DATA_DICTIONARY_VERSION,
  namespace: 'x_demo_',
  types: [addressType(), contactPreferenceType(), accessSystemType(), vehicleType()],
  entities: [
    base('person', {
      abstract: true, owner: 'registrar', source: 'student information system', supply: 'import', holdsPersonalData: true, changesOverTime: true,
      businessKeys: ['person_id'], lifecycle: { states: ['active', 'superseded', 'voided'] },
      attributes: [
        personal('person_id', 'string'), personal('first_name', 'string', { maxLength: 100 }), personal('last_name', 'string', { maxLength: 100 }), personal('email', 'email', { cardinality: 'optional' }),
        attr('addresses', 'composite', {
          composite: 'address', cardinality: 'many', maxItems: 5, effectiveDating: true, preferredRule: 'at-most-one', ordering: 'preferred-first',
          classification: 'sensitive', personalData: true, authority: 'person', retention: 'P7Y',
        }),
      ],
    }),
    base('student', {
      extends: 'person', module: 'student-records', workspace: 'academic',
      attributes: [
        restricted('program_code', 'string'), restricted('status', 'code', { vocabulary: 'student-status', allowedValues: ['active', 'inactive', 'graduated'] }), restricted('term_code', 'string', { cardinality: 'optional' }),
        { name: 'email', tightens: true, cardinality: 'one' },
      ],
    }),
    base('staff', {
      extends: 'person', module: 'people',
      attributes: [personal('role', 'code', { vocabulary: 'staff-role' }), personal('department', 'string', { cardinality: 'optional' })],
    }),
    base('section', {
      module: 'catalog', workspace: 'academic', owner: 'registrar', source: 'student information system', supply: 'import', holdsPersonalData: false, changesOverTime: true,
      businessKeys: ['section_id'],
      attributes: [attr('section_id', 'string'), attr('course_code', 'string'), attr('delivery_mode', 'code', { vocabulary: 'delivery-mode' }), attr('capacity', 'integer', { cardinality: 'optional', min: 0, max: 500 })],
      relationships: [{ name: 'term', to: 'term', cardinality: 'one', ownership: 'references' }],
    }),
    base('term', {
      module: 'catalog', workspace: 'academic', owner: 'registrar', source: 'student information system', supply: 'import', holdsPersonalData: false, changesOverTime: false,
      businessKeys: ['term_code'], attributes: [attr('term_code', 'string', { authority: undefined, retention: undefined }), attr('start_date', 'date'), attr('end_date', 'date')],
    }),
    base('aid_award', {
      module: 'student-aid', workspace: 'money', owner: 'financial aid office', source: 'financial aid system', supply: 'import', holdsPersonalData: true, changesOverTime: true,
      businessKeys: ['award_id'],
      attributes: [
        restricted('award_id', 'string'), restricted('award_type', 'code', { vocabulary: 'aid-award-type' }), restricted('amount', 'money', { unit: 'USD', min: 0 }),
        restricted('status', 'code', { vocabulary: 'aid-award-status' }),
      ],
      relationships: [{ name: 'student', to: 'student', cardinality: 'one', ownership: 'references' }],
    }),
    base('support_case', {
      module: 'student-support', workspace: 'student-services', owner: 'support coach', source: 'support system', supply: 'import', holdsPersonalData: true, changesOverTime: true,
      businessKeys: ['support_case_id'],
      attributes: [
        restricted('support_case_id', 'string'), restricted('category', 'code', { vocabulary: 'support-case-category' }), restricted('status', 'code', { vocabulary: 'support-case-status' }),
        restricted('consent_to_share', 'boolean', { cardinality: 'optional' }), restricted('summary', 'text', { cardinality: 'optional' }),
        attr('contact_preferences', 'composite', { composite: 'contact_preference', cardinality: 'many', maxItems: 3, classification: 'sensitive', personalData: true, effectiveDating: true, preferredRule: 'at-most-one', ordering: 'preferred-first' }),
      ],
      relationships: [{ name: 'student', to: 'student', cardinality: 'one', ownership: 'references' }],
    }),
    base('health_intake', {
      module: 'student-health', workspace: 'student-services', owner: 'care team', source: 'health system', supply: 'import', holdsPersonalData: true, changesOverTime: true,
      businessKeys: ['intake_id'],
      attributes: [
        restricted('intake_id', 'string'), restricted('status', 'code', { vocabulary: 'health-intake-status' }), restricted('immunization_status', 'code', { vocabulary: 'health-intake-status', cardinality: 'optional' }),
        restricted('accommodation_need', 'text', { cardinality: 'optional' }), restricted('care_team', 'string', { cardinality: 'optional' }),
        attr('emergency_contacts', 'composite', { composite: 'contact_preference', cardinality: 'many', maxItems: 4, classification: 'restricted', personalData: true, effectiveDating: true, preferredRule: 'at-most-one', ordering: 'preferred-first' }),
      ],
      relationships: [{ name: 'student', to: 'student', cardinality: 'one', ownership: 'references' }],
    }),
    base('student_id_credential', {
      module: 'student-id', workspace: 'student-services', owner: 'id office', source: 'id system', supply: 'import', holdsPersonalData: true, changesOverTime: true,
      businessKeys: ['credential_id'],
      attributes: [
        restricted('credential_id', 'string'), restricted('card_status', 'code', { vocabulary: 'card-status' }), restricted('photo_status', 'code', { vocabulary: 'photo-status' }),
        restricted('photo_url', 'string', { cardinality: 'optional' }), attr('access_systems', 'composite', { composite: 'access_system', cardinality: 'many', maxItems: 6, classification: 'sensitive', personalData: true }),
      ],
      relationships: [{ name: 'student', to: 'student', cardinality: 'one', ownership: 'references' }],
    }),
    base('housing_assignment', {
      module: 'dorms', workspace: 'campus', owner: 'housing office', source: 'housing system', supply: 'import', holdsPersonalData: true, changesOverTime: true,
      businessKeys: ['assignment_id'],
      attributes: [personal('assignment_id', 'string'), personal('room', 'string'), personal('start_date', 'date'), personal('end_date', 'date', { cardinality: 'optional' })],
      relationships: [{ name: 'resident', to: 'student', cardinality: 'one', ownership: 'references' }],
    }),
    base('room', {
      module: 'dorms', workspace: 'campus', owner: 'housing office', source: 'housing system', supply: 'import', holdsPersonalData: true, changesOverTime: false,
      businessKeys: ['room_id'],
      attributes: [
        attr('room_id', 'string'), attr('building_id', 'string'), attr('floor', 'integer', { min: 0, max: 50 }), attr('room_number', 'string'),
        attr('address', 'composite', { composite: 'address', classification: 'sensitive', personalData: true, authority: 'housing office', retention: 'P7Y' }),
      ],
    }),
    base('dining_plan', {
      module: 'food-plans', workspace: 'campus', owner: 'dining services', source: 'dining system', supply: 'import', holdsPersonalData: true, changesOverTime: true,
      businessKeys: ['plan_id'],
      attributes: [
        restricted('plan_id', 'string'), restricted('name', 'string'), restricted('price', 'money', { unit: 'USD', min: 0 }), restricted('flex_amount', 'money', { unit: 'USD', cardinality: 'optional', min: 0 }),
      ],
    }),
    base('dining_account', {
      module: 'food-plans', workspace: 'campus', owner: 'dining services', source: 'dining system', supply: 'import', holdsPersonalData: true, changesOverTime: true,
      businessKeys: ['account_id'],
      attributes: [
        restricted('account_id', 'string'), restricted('plan_id', 'string'), restricted('flex_remaining', 'money', { unit: 'USD' }), restricted('swipes_remaining', 'integer', { min: 0 }),
      ],
      relationships: [{ name: 'student', to: 'student', cardinality: 'one', ownership: 'references' }, { name: 'plan', to: 'dining_plan', cardinality: 'one', ownership: 'references' }],
    }),
    base('parking_permit', {
      module: 'parking', workspace: 'campus', owner: 'parking office', source: 'parking system', supply: 'import', holdsPersonalData: true, changesOverTime: true,
      businessKeys: ['permit_id'],
      attributes: [
        restricted('permit_id', 'string'), restricted('status', 'code', { vocabulary: 'parking-permit-status' }), restricted('license_plate', 'string'),
        attr('vehicle', 'composite', { composite: 'vehicle', classification: 'sensitive', personalData: true, authority: 'parking office', retention: 'P7Y' }),
      ],
      relationships: [{ name: 'student', to: 'student', cardinality: 'one', ownership: 'references' }],
    }),
    base('organization', {
      module: 'campus-life', workspace: 'campus', owner: 'student life', source: 'campus system', supply: 'import', holdsPersonalData: false, changesOverTime: true,
      businessKeys: ['organization_id'],
      attributes: [attr('organization_id', 'string'), attr('name', 'string'), attr('status', 'code', { vocabulary: 'organization-status' }), attr('website', 'string', { cardinality: 'optional' })],
    }),
    base('campus_event', {
      module: 'campus-life', workspace: 'campus', owner: 'student life', source: 'campus system', supply: 'import', holdsPersonalData: false, changesOverTime: true,
      businessKeys: ['event_id'],
      attributes: [
        attr('event_id', 'string'), attr('name', 'string'), attr('starts_at', 'datetime'), attr('status', 'code', { vocabulary: 'campus-event-status' }),
        attr('capacity', 'integer', { min: 0, max: 5000 }), attr('organization_id', 'string', { cardinality: 'optional' }),
      ],
      relationships: [{ name: 'organization', to: 'organization', cardinality: 'optional', ownership: 'references' }],
    }),
    base('safety_incident', {
      module: 'safety', workspace: 'campus', owner: 'campus safety', source: 'safety system', supply: 'import', holdsPersonalData: true, changesOverTime: true,
      businessKeys: ['incident_id'],
      attributes: [
        restricted('incident_id', 'string'), restricted('severity', 'code', { vocabulary: 'incident-severity' }), restricted('status', 'code', { vocabulary: 'incident-status' }),
        restricted('responder_id', 'string'), restricted('summary', 'text', { cardinality: 'optional' }),
      ],
      relationships: [{ name: 'student', to: 'student', cardinality: 'optional', ownership: 'references' }, { name: 'room', to: 'room', cardinality: 'optional', ownership: 'references' }],
    }),
    base('x_demo_alumnus', {
      kind: 'descendant', extends: 'student', module: 'student-records',
      attributes: [
        attr('x_demo_class_year', 'integer', { cardinality: 'optional', min: 1900, classification: 'identity', personalData: true }),
        { name: 'status', tightens: true, allowedValues: ['graduated'] },
      ],
    }),
    base('x_demo_club', {
      kind: 'institution', module: 'campus-life', workspace: 'campus', owner: 'student life', source: 'campus', supply: 'authored', holdsPersonalData: false, changesOverTime: true,
      businessKeys: ['x_demo_club_id'], attributes: [attr('x_demo_club_id', 'string'), attr('x_demo_name', 'string')],
    }),
  ],
  extensions: [{ id: 'x_demo_student_ext', target: 'student', attributes: [personal('x_demo_permit', 'string', { cardinality: 'optional' })] }],
})

const resolve = (dictionary, id) => resolveEntity(dictionary, id)
const codes = (result) => result.errors.map((item) => item.code)
const clone = (value) => structuredClone(value)
const entityIn = (dictionary, id) => dictionary.entities.find((item) => item.id === id)

// ---- the model's constants ----------------------------------------------------------------------------------------

test('the model names its kinds, cardinalities, statuses and the tightening rules it holds descendants to', () => {
  assert.deepEqual([...ENTITY_KINDS], ['delivered', 'institution', 'descendant'])
  assert.deepEqual([...CARDINALITIES], ['one', 'optional', 'many'])
  assert.ok(ENTITY_STATUSES.includes('approved') && ENTITY_STATUSES.includes('retired'))
  assert.ok(ATTRIBUTE_TYPES.includes('composite'))
  assert.deepEqual([...PREFERRED_RULES], ['none', 'at-most-one', 'exactly-one-when-present'])
  assert.ok(ORDERINGS.includes('preferred-first'))
  assert.deepEqual([...CHANGE_LEVELS], ['none', 'additive', 'breaking', 'refused'])
  for (const key of ['cardinality', 'type', 'vocabulary', 'bounds', 'pattern', 'classification', 'retention', 'preferred', 'fixed', 'free', 'relationships', 'entity']) assert.ok(TIGHTENING_RULES[key].length > 20, key)
  assert.ok(Object.isFrozen(TIGHTENING_RULES) && Object.isFrozen(LIMITS))
})

test('names are lower-case ASCII, so case and Unicode tricks cannot collide, and object-prototype words are reserved', () => {
  assert.equal(nameProblem('first_name'), null)
  assert.equal(nameProblem('x_demo_class_year'), null)
  for (const bad of ['First_name', 'Email', 'ｅmail', 'prénom', 'first-name', 'first name', '1st', '_hidden', '__proto__', 'a'.repeat(65), '', ' email', 'email ', 'emаil']) assert.notEqual(nameProblem(bad), null, JSON.stringify(bad))
  for (const word of RESERVED_NAMES) assert.notEqual(nameProblem(word), null, word)
  assert.notEqual(nameProblem(undefined), null)
  assert.ok(NAME_PATTERN.test('a'.repeat(64)))
  assert.ok(CUSTOMER_NAMESPACE.test('x_demo_') && !CUSTOMER_NAMESPACE.test('x_demo') && !CUSTOMER_NAMESPACE.test('demo_') && !CUSTOMER_NAMESPACE.test('x_Demo_'))
})

test('retention is an ISO 8601 duration or indefinite, and counts and requirement follow cardinality', () => {
  assert.equal(retentionDays('P7Y'), 7 * 365)
  assert.equal(retentionDays('P1Y6M'), 365 + 180)
  assert.equal(retentionDays('P30D'), 30)
  assert.equal(retentionDays('indefinite'), Infinity)
  for (const bad of ['7 years', 'P', 'PT5M', 'P0Y', '', null, 'p7y', 'P7']) assert.equal(retentionDays(bad), null, String(bad))
  assert.deepEqual(countInterval({ cardinality: 'one' }), { min: 1, max: 1 })
  assert.deepEqual(countInterval({ cardinality: 'optional' }), { min: 0, max: 1 })
  assert.deepEqual(countInterval({ cardinality: 'many', minItems: 1, maxItems: 3 }), { min: 1, max: 3 })
  assert.deepEqual(countInterval({ cardinality: 'many' }), { min: 0, max: Infinity })
  assert.equal(isRequired({ cardinality: 'one' }), true)
  assert.equal(isRequired({ cardinality: 'optional' }), false)
  assert.equal(isRequired({ cardinality: 'many', minItems: 1 }), true)
})

// ---- the dictionary and its five real entities ---------------------------------------------------------------------

test('the fixture dictionary (person, student, staff, section, money, student-services and campus entities, and a college layer) is valid and meets the entity design standard', () => {
  const result = validateDictionary(fixture())
  assert.deepEqual(result.errors, [])
  assert.equal(result.ok, true)
  assert.deepEqual(result.entities.map((item) => item.id), ['aid_award', 'campus_event', 'dining_account', 'dining_plan', 'health_intake', 'housing_assignment', 'organization', 'parking_permit', 'person', 'room', 'safety_incident', 'section', 'staff', 'student', 'student_id_credential', 'support_case', 'term', 'x_demo_alumnus', 'x_demo_club'])
})

test('a student resolves to the person\'s attributes first, with where each came from, a tightened email, a many-valued address and the extension', () => {
  const { ok, entity } = resolve(fixture(), 'student')
  assert.equal(ok, true)
  assert.deepEqual(entity.chain.map((item) => item.id), ['person', 'student'])
  assert.deepEqual(entity.attributes.map((item) => item.name), ['person_id', 'first_name', 'last_name', 'email', 'addresses', 'program_code', 'status', 'term_code', 'x_demo_permit'])
  const byName = Object.fromEntries(entity.attributes.map((item) => [item.name, item]))
  assert.deepEqual(byName.person_id.origin, { layer: 'delivered', entity: 'person' })
  assert.deepEqual(byName.program_code.origin, { layer: 'delivered', entity: 'student' })
  assert.deepEqual(byName.x_demo_permit.origin, { layer: 'institution', entity: 'student', extension: 'x_demo_student_ext' })
  assert.equal(byName.email.cardinality, 'one')
  assert.equal(byName.email.type, 'email')
  assert.deepEqual(byName.email.origin.tightenedBy, ['student'])
  assert.equal(isRequired(byName.email), true)
  assert.equal(byName.addresses.cardinality, 'many')
  assert.equal(byName.addresses.composite, 'address')
  assert.deepEqual(entity.types.map((item) => item.id), ['address'])
  assert.deepEqual(entity.businessKeys, ['person_id'])
  assert.equal(entity.holdsPersonalData, true)
  assert.equal(entity.owner, 'registrar')
  assert.equal(entity.module, 'student-records')
  assert.equal(entity.extends, 'person')
})

test('staff and student both descend from person and share its address model without sharing each other\'s attributes', () => {
  const staff = resolve(fixture(), 'staff').entity
  const student = resolve(fixture(), 'student').entity
  assert.ok(staff.attributes.some((item) => item.name === 'addresses') && student.attributes.some((item) => item.name === 'addresses'))
  assert.ok(staff.attributes.some((item) => item.name === 'role') && !student.attributes.some((item) => item.name === 'role'))
  assert.ok(!staff.attributes.some((item) => item.name === 'x_demo_permit'))
  assert.equal(staff.attributes.find((item) => item.name === 'email').cardinality, 'optional')
})

test('a college descendant of a delivered entity inherits it, its extension and its tightened status, and narrows the values further', () => {
  const { ok, entity } = resolve(fixture(), 'x_demo_alumnus')
  assert.equal(ok, true)
  assert.deepEqual(entity.chain.map((item) => item.id), ['person', 'student', 'x_demo_alumnus'])
  assert.deepEqual(entity.chain.map((item) => item.layer), ['delivered', 'delivered', 'institution'])
  const status = entity.attributes.find((item) => item.name === 'status')
  assert.deepEqual(status.allowedValues, ['graduated'])
  assert.deepEqual(status.origin.tightenedBy, ['x_demo_alumnus'])
  assert.ok(entity.attributes.some((item) => item.name === 'x_demo_permit'), 'the extension on student flows to its descendants')
  assert.ok(entity.attributes.some((item) => item.name === 'x_demo_class_year'))
  assert.equal(entity.kind, 'descendant')
})

test('section, aid award and housing assignment resolve with their own keys, relationships and money', () => {
  const section = resolve(fixture(), 'section').entity
  assert.deepEqual(section.businessKeys, ['section_id'])
  assert.deepEqual(section.relationships.map((item) => [item.name, item.to]), [['term', 'term']])
  const award = resolve(fixture(), 'aid_award').entity
  assert.equal(award.attributes.find((item) => item.name === 'amount').unit, 'USD')
  assert.equal(award.relationships[0].to, 'student')
  const housing = resolve(fixture(), 'housing_assignment').entity
  assert.equal(housing.relationships[0].name, 'resident')
})

test('the student-services and campus entities keep restricted health and accommodation data and resolve their many-valued composite attributes safely', () => {
  const dictionary = fixture()
  const support = resolve(dictionary, 'support_case').entity
  assert.equal(support.attributes.find((item) => item.name === 'category').vocabulary, 'support-case-category')
  assert.equal(support.attributes.find((item) => item.name === 'contact_preferences').composite, 'contact_preference')
  const intake = resolve(dictionary, 'health_intake').entity
  assert.equal(intake.attributes.find((item) => item.name === 'accommodation_need').classification, 'restricted')
  assert.equal(intake.attributes.find((item) => item.name === 'emergency_contacts').cardinality, 'many')
  const badge = resolve(dictionary, 'student_id_credential').entity
  assert.equal(badge.attributes.find((item) => item.name === 'access_systems').composite, 'access_system')
  const permit = resolve(dictionary, 'parking_permit').entity
  assert.equal(permit.relationships[0].to, 'student')
  const event = resolve(dictionary, 'campus_event').entity
  assert.equal(event.attributes.find((item) => item.name === 'status').vocabulary, 'campus-event-status')
})

test('resolution is deterministic and does not depend on the order entities, extensions or types are listed', () => {
  const a = fixture()
  const b = fixture()
  b.entities.reverse(); b.types.reverse()
  b.extensions.push({ id: 'x_demo_aaa_ext', target: 'student', attributes: [personal('x_demo_aaa', 'string', { cardinality: 'optional' })] })
  a.extensions.push({ id: 'x_demo_aaa_ext', target: 'student', attributes: [personal('x_demo_aaa', 'string', { cardinality: 'optional' })] })
  b.extensions.reverse()
  for (const id of ['person', 'student', 'staff', 'x_demo_alumnus', 'aid_award']) assert.deepEqual(resolve(a, id).entity, resolve(b, id).entity, id)
  assert.deepEqual(resolve(a, 'student').entity.attributes.slice(-2).map((item) => item.name), ['x_demo_aaa', 'x_demo_permit'], 'extensions apply in id order')
})

test('a resolved entity is a copy: changing it never changes the dictionary', () => {
  const dictionary = fixture()
  const { entity } = resolve(dictionary, 'student')
  entity.attributes[0].name = 'changed'
  entity.types[0].parts.length = 0
  assert.equal(resolve(dictionary, 'student').entity.attributes[0].name, 'person_id')
  assert.equal(entityIn(dictionary, 'person').attributes[0].name, 'person_id')
})

test('a cycle, a missing parent, a parent that is too deep and an entity that extends itself are each refused', () => {
  const loop = fixture()
  entityIn(loop, 'person').extends = 'student'
  assert.ok(codes(resolve(loop, 'student')).includes('cycle'))
  const missing = fixture()
  entityIn(missing, 'student').extends = 'nobody'
  assert.ok(codes(resolve(missing, 'student')).includes('missing_parent'))
  assert.ok(codes(resolve(fixture(), 'nothing')).includes('unknown_entity'))
  const deep = fixture()
  let parent = 'x_demo_alumnus'
  for (let i = 0; i < 4; i += 1) {
    const id = `x_demo_level${i}`
    deep.entities.push(base(id, { kind: 'descendant', extends: parent, module: 'student-records', attributes: [attr(`x_demo_extra${i}`, 'string', { cardinality: 'optional' })] }))
    parent = id
  }
  assert.ok(codes(resolve(deep, parent)).includes('too_deep'))
  const self = fixture()
  entityIn(self, 'staff').extends = 'staff'
  assert.ok(validateEntityDefinition(entityIn(self, 'staff')).some((item) => item.code === 'cycle'))
  assert.ok(codes(resolve(self, 'staff')).includes('cycle'))
})

test('an entity cannot extend a retired entity, and only a draft may extend a draft', () => {
  const retired = fixture()
  entityIn(retired, 'person').status = 'retired'
  assert.ok(codes(resolve(retired, 'student')).includes('parent_retired'))
  const draft = fixture()
  entityIn(draft, 'person').status = 'draft'
  assert.ok(codes(resolve(draft, 'student')).includes('parent_draft'))
  entityIn(draft, 'student').status = 'draft'
  assert.ok(!codes(resolve(draft, 'student')).includes('parent_draft'))
})

test('a descendant that redeclares an inherited attribute without tightens is a name collision; tightens with nothing to tighten is refused', () => {
  const clash = fixture()
  entityIn(clash, 'student').attributes.push(personal('first_name', 'string'))
  assert.ok(codes(resolve(clash, 'student')).includes('name_collision'))
  const nothing = fixture()
  entityIn(nothing, 'student').attributes.push({ name: 'no_such_attribute', tightens: true, cardinality: 'one' })
  assert.ok(codes(resolve(nothing, 'student')).includes('tightens_nothing'))
  const root = fixture()
  entityIn(root, 'section').attributes.push({ name: 'capacity', tightens: true, max: 100 })
  assert.ok(validateEntityDefinition(entityIn(root, 'section')).some((item) => item.code === 'tightens_without_parent'))
  const relationship = fixture()
  entityIn(relationship, 'aid_award').relationships.push({ name: 'student', to: 'student', cardinality: 'one', ownership: 'references' })
  assert.ok(codes(resolve(relationship, 'aid_award')).includes('name_collision'))
  const mixed = fixture()
  entityIn(mixed, 'aid_award').relationships.push({ name: 'amount', to: 'student', cardinality: 'one', ownership: 'references' })
  assert.ok(codes(resolve(mixed, 'aid_award')).includes('name_collision'), 'a relationship and an attribute cannot share a name')
})

// ---- tightening: one test line per refusal ------------------------------------------------------------------------

const person = () => resolve(fixture(), 'person').entity
const parentAttribute = (name) => person().attributes.find((item) => item.name === name)
const refusedBy = (name, change, parentOverride = {}) => {
  const parent = { ...parentAttribute(name), ...parentOverride }
  return checkTightening(parent, { name, tightens: true, ...change }).map((item) => item.code)
}

test('every way of widening, relaxing, retyping or lowering an inherited attribute is refused, and each has its own code', () => {
  const table = [
    ['relax required', 'email', { cardinality: 'optional' }, { cardinality: 'one' }, 'relaxed_required'],
    ['raise minimum count down', 'addresses', { minItems: 0 }, { minItems: 1 }, 'relaxed_required'],
    ['single becomes a list', 'email', { cardinality: 'many' }, {}, 'cardinality_shape'],
    ['a list becomes single', 'addresses', { cardinality: 'optional' }, {}, 'cardinality_shape'],
    ['count widened upward', 'addresses', { maxItems: 9 }, {}, 'widened_count'],
    ['change type', 'first_name', { type: 'text' }, {}, 'not_overridable'],
    ['change composite type', 'addresses', { composite: 'other' }, {}, 'not_overridable'],
    ['change vocabulary to a look-alike', 'role', { vocabulary: 'role-assignment-role' }, {}, 'not_overridable'],
    ['change unit', 'amount', { unit: 'EUR' }, {}, 'not_overridable'],
    ['change authority', 'first_name', { authority: 'person' }, {}, 'not_overridable'],
    ['change source of truth', 'first_name', { sourceOfTruth: 'elsewhere' }, { sourceOfTruth: 'sis' }, 'not_overridable'],
    ['change ordering', 'addresses', { ordering: 'newest-first' }, {}, 'not_overridable'],
    ['switch effective dating off', 'addresses', { effectiveDating: false }, {}, 'not_overridable'],
    ['lower the classification', 'first_name', { classification: 'public' }, {}, 'classification_lowered'],
    ['lower restricted to identity', 'first_name', { classification: 'identity' }, { classification: 'restricted' }, 'classification_lowered'],
    ['drop personalData', 'first_name', { personalData: false }, {}, 'personal_data_dropped'],
    ['raise max length', 'first_name', { maxLength: 500 }, {}, 'widened_bound'],
    ['lower min length', 'first_name', { minLength: 1 }, { minLength: 3 }, 'widened_bound'],
    ['lower a numeric minimum', 'amount', { min: -5 }, { min: 0 }, 'widened_bound'],
    ['raise a numeric maximum', 'capacity', { max: 900 }, { max: 500, min: 0 }, 'widened_bound'],
    ['change a pattern', 'first_name', { pattern: '^[A-Z]+$' }, { pattern: '^[a-z]+$' }, 'pattern_changed'],
    ['change an existing default', 'first_name', { default: 'b' }, { default: 'a' }, 'default_changed'],
    ['lengthen retention', 'first_name', { retention: 'P10Y' }, { retention: 'P7Y' }, 'widened_retention'],
    ['retain indefinitely', 'first_name', { retention: 'indefinite' }, { retention: 'P7Y' }, 'widened_retention'],
    ['an invalid retention', 'first_name', { retention: 'a long time' }, {}, 'bad_retention'],
    ['set retention the parent never set', 'first_name', { retention: 'P1Y' }, { retention: undefined }, 'retention_added_to_unset'],
    ['weaken the preferred rule', 'addresses', { preferredRule: 'none' }, {}, 'weakened_preferred_rule'],
  ]
  for (const [label, name, change, parentOverride, code] of table) {
    const found = refusedBy(name === 'amount' || name === 'capacity' || name === 'role' ? 'first_name' : name, change, name === 'amount' ? { type: 'money', unit: 'USD', ...parentOverride } : name === 'capacity' ? { type: 'integer', ...parentOverride } : name === 'role' ? { type: 'code', vocabulary: 'staff-role', ...parentOverride } : parentOverride)
    assert.ok(found.includes(code), `${label}: expected ${code}, got ${JSON.stringify(found)}`)
  }
})

test('widening a vocabulary is refused: more values, a legacy spelling, a label, or taking back a rejection of unlisted values', () => {
  const parent = { ...parentAttribute('first_name'), type: 'code', vocabulary: 'student-status', allowedValues: ['active', 'inactive'], unlisted: 'reject' }
  const run = (change) => checkTightening(parent, { name: 'first_name', tightens: true, ...change }).map((item) => item.code)
  assert.ok(run({ allowedValues: ['active', 'inactive', 'graduated'] }).includes('widened_values'))
  assert.ok(run({ allowedValues: ['Active'] }).includes('widened_values'), 'a label or a spelling is not an id')
  assert.ok(run({ allowedValues: ['withdrawn'] }).includes('widened_values'))
  assert.ok(run({ unlisted: 'accept' }).includes('widened_unlisted'))
  assert.deepEqual(run({ allowedValues: ['active'] }), [])
  const open = { ...parentAttribute('first_name'), type: 'code', vocabulary: 'program-level' }
  assert.deepEqual(checkTightening(open, { name: 'first_name', tightens: true, allowedValues: ['bachelor', 'master'], unlisted: 'reject' }), [])
  assert.ok(checkTightening(open, { name: 'first_name', tightens: true, allowedValues: ['bachelor', 'not-a-level'] }).some((item) => item.code === 'widened_values'))
})

test('every allowed tightening is accepted', () => {
  const ok = (name, change, parentOverride = {}) => assert.deepEqual(refusedBy(name, change, parentOverride), [], JSON.stringify(change))
  ok('email', { cardinality: 'one' })
  ok('addresses', { maxItems: 2 })
  ok('addresses', { minItems: 1 })
  ok('addresses', { preferredRule: 'exactly-one-when-present' })
  ok('first_name', { maxLength: 50 })
  ok('first_name', { minLength: 2 }, { minLength: 1 })
  ok('first_name', { classification: 'sensitive' })
  ok('first_name', { retention: 'P3Y' })
  ok('first_name', { pattern: '^[A-Za-z]+$' })
  ok('first_name', { default: 'unknown' })
  ok('first_name', { description: 'The first name, as the registrar records it.', label: 'First name', deprecated: true })
  ok('first_name', { retention: 'P7Y' })
})

test('through resolution a descendant\'s refused tightening is reported with the entity and attribute, and nothing resolves', () => {
  const dictionary = fixture()
  entityIn(dictionary, 'student').attributes.push({ name: 'first_name', tightens: true, maxLength: 500, classification: 'public' })
  const result = resolve(dictionary, 'student')
  assert.equal(result.ok, false)
  assert.equal(result.entity, null)
  assert.deepEqual(result.errors.map((item) => item.code).sort(), ['classification_lowered', 'public_personal', 'widened_bound'])
  assert.ok(result.errors.every((item) => item.path === 'student.first_name'))
})

test('a descendant cannot hide an inherited attribute: there is no way to remove one', () => {
  const dictionary = fixture()
  entityIn(dictionary, 'student').attributes.push({ name: 'last_name', tightens: true, remove: true })
  assert.ok(codes(resolve(dictionary, 'student')).includes('not_overridable'))
  assert.ok(validateEntityDefinition(entityIn(dictionary, 'student')).some((item) => item.code === 'not_overridable'))
})

test('inherited entity-level rules tighten only: keys never change, lifecycle never widens, personal-data and change flags never drop', () => {
  const keys = fixture()
  entityIn(keys, 'student').businessKeys = ['program_code']
  assert.ok(codes(resolve(keys, 'student')).includes('key_changed'))
  const same = fixture()
  entityIn(same, 'student').businessKeys = ['person_id']
  assert.equal(resolve(same, 'student').ok, true)
  const lifecycle = fixture()
  entityIn(lifecycle, 'student').lifecycle = { states: ['active', 'ended'] }
  assert.ok(codes(resolve(lifecycle, 'student')).includes('lifecycle_widened'))
  const narrower = fixture()
  entityIn(narrower, 'student').lifecycle = { states: ['active'] }
  assert.equal(resolve(narrower, 'student').ok, true)
  assert.deepEqual(resolve(narrower, 'student').entity.lifecycle.states, ['active'])
  const flags = fixture()
  entityIn(flags, 'student').holdsPersonalData = false
  entityIn(flags, 'student').changesOverTime = false
  assert.deepEqual(codes(resolve(flags, 'student')).filter((code) => code === 'flag_dropped').length, 2)
})

test('a relationship may narrow to a descendant of its target and shrink its count, never widen, and ownership never changes', () => {
  const dictionary = fixture()
  entityIn(dictionary, 'person').relationships = [{ name: 'guardian', to: 'person', cardinality: 'many', ownership: 'references' }]
  entityIn(dictionary, 'student').relationships = [{ name: 'guardian', tightens: true, to: 'staff', cardinality: 'optional' }]
  assert.equal(resolve(dictionary, 'student').ok, true, JSON.stringify(resolve(dictionary, 'student').errors))
  const wrongTarget = clone(dictionary)
  entityIn(wrongTarget, 'student').relationships = [{ name: 'guardian', tightens: true, to: 'section' }]
  assert.ok(codes(resolve(wrongTarget, 'student')).includes('target_widened'))
  const widened = clone(dictionary)
  entityIn(widened, 'person').relationships[0].cardinality = 'optional'
  entityIn(widened, 'student').relationships = [{ name: 'guardian', tightens: true, cardinality: 'many' }]
  assert.ok(codes(resolve(widened, 'student')).includes('widened_count'))
  const ownership = clone(dictionary)
  entityIn(ownership, 'student').relationships = [{ name: 'guardian', tightens: true, ownership: 'owns' }]
  assert.ok(codes(resolve(ownership, 'student')).includes('ownership_changed'))
  const unknownTarget = fixture()
  entityIn(unknownTarget, 'section').relationships.push({ name: 'room', to: 'no_such_entity', cardinality: 'optional', ownership: 'references' })
  assert.ok(codes(resolve(unknownTarget, 'section')).includes('unknown_relationship_target'))
})

// ---- layers, namespaces and extensions ------------------------------------------------------------------------------

test('a college\'s entities, attributes and extensions carry its namespace; delivered names never use the college prefix', () => {
  const noPrefix = fixture()
  entityIn(noPrefix, 'x_demo_club').id = 'club'
  assert.ok(validateEntityDefinition(entityIn(noPrefix, 'club'), { namespace: 'x_demo_' }).some((item) => item.code === 'namespace'))
  const attributeNoPrefix = fixture()
  entityIn(attributeNoPrefix, 'x_demo_club').attributes.push(attr('colour', 'string'))
  assert.ok(validateEntityDefinition(entityIn(attributeNoPrefix, 'x_demo_club'), { namespace: 'x_demo_' }).some((item) => item.code === 'namespace' && item.path === 'x_demo_club.colour'))
  const wrongCollege = fixture()
  entityIn(wrongCollege, 'x_demo_club').attributes.push(attr('x_other_colour', 'string'))
  assert.ok(validateEntityDefinition(entityIn(wrongCollege, 'x_demo_club'), { namespace: 'x_demo_' }).some((item) => item.code === 'namespace'))
  const deliveredWithPrefix = fixture()
  entityIn(deliveredWithPrefix, 'section').attributes.push(attr('x_demo_note', 'string'))
  assert.ok(validateEntityDefinition(entityIn(deliveredWithPrefix, 'section'), { namespace: 'x_demo_' }).some((item) => item.code === 'namespace'))
  const noNamespace = fixture()
  delete noNamespace.namespace
  assert.ok(validateDictionary(noNamespace).errors.some((item) => item.code === 'namespace'))
  const badNamespace = fixture()
  badNamespace.namespace = 'demo'
  assert.ok(validateDictionary(badNamespace).errors.some((item) => item.code === 'bad_namespace'))
  const extensionNoPrefix = fixture()
  extensionNoPrefix.extensions[0].attributes.push(personal('permit_two', 'string', { cardinality: 'optional' }))
  assert.ok(codes(resolve(extensionNoPrefix, 'student')).includes('namespace'))
  const extensionId = fixture()
  extensionId.extensions[0].id = 'student_ext'
  assert.ok(validateDictionary(extensionId).errors.some((item) => item.code === 'namespace'))
})

test('an extension adds attributes to a delivered entity without editing it, cannot tighten or collide, and must point at an entity', () => {
  const dictionary = fixture()
  assert.equal(entityIn(dictionary, 'student').attributes.some((item) => item.name === 'x_demo_permit'), false)
  const tighten = fixture()
  tighten.extensions[0].attributes.push({ name: 'first_name', tightens: true, maxLength: 10 })
  assert.ok(codes(resolve(tighten, 'student')).includes('extension_tightens'))
  const collide = fixture()
  collide.extensions.push({ id: 'x_demo_second_ext', target: 'student', attributes: [personal('x_demo_permit', 'string', { cardinality: 'optional' })] })
  assert.ok(codes(resolve(collide, 'student')).includes('name_collision'))
  const lost = fixture()
  lost.extensions[0].target = 'nothing'
  assert.ok(validateDictionary(lost).errors.some((item) => item.code === 'unknown_target'))
  const descendant = fixture()
  entityIn(descendant, 'x_demo_alumnus').attributes.push(personal('x_demo_permit', 'string', { cardinality: 'optional' }))
  assert.ok(codes(resolve(descendant, 'x_demo_alumnus')).includes('name_collision'), 'a descendant cannot reuse a name an extension of its parent added')
})

test('the same id used twice, in types, entities or extensions, is refused', () => {
  const dictionary = fixture()
  dictionary.entities.push(clone(entityIn(dictionary, 'section')))
  dictionary.types.push(addressType())
  dictionary.extensions.push(clone(dictionary.extensions[0]))
  const found = indexDictionary(dictionary).errors.map((item) => item.path).sort()
  assert.deepEqual(found, ['entity.section', 'extension.x_demo_student_ext', 'type.address'])
})

test('reserved and unsafe names are refused in attributes, parts, entities and relationships', () => {
  for (const bad of ['constructor', '__proto__', 'Prototype', 'hasownproperty']) {
    const dictionary = fixture()
    entityIn(dictionary, 'section').attributes.push(attr(bad, 'string'))
    assert.ok(validateEntityDefinition(entityIn(dictionary, 'section')).some((item) => item.code === 'bad_name'), bad)
  }
  const part2 = { ...addressType(), parts: [part('constructor', 'string', { cardinality: 'one' })] }
  assert.ok(validateCompositeType(part2).some((item) => item.code === 'bad_name'))
  const relationship = fixture()
  entityIn(relationship, 'section').relationships.push({ name: '__proto__', to: 'term', cardinality: 'one', ownership: 'references' })
  assert.ok(validateEntityDefinition(entityIn(relationship, 'section')).some((item) => item.code === 'bad_name'))
  const twice = fixture()
  entityIn(twice, 'section').attributes.push(attr('course_code', 'string'))
  assert.ok(validateEntityDefinition(entityIn(twice, 'section')).some((item) => item.code === 'duplicate_name'))
})

test('a kind and a parent must agree: a descendant extends one entity, an institution entity extends none', () => {
  const orphan = fixture()
  delete entityIn(orphan, 'x_demo_alumnus').extends
  assert.ok(validateEntityDefinition(entityIn(orphan, 'x_demo_alumnus'), { namespace: 'x_demo_' }).some((item) => item.code === 'descendant_needs_parent'))
  const institutional = fixture()
  entityIn(institutional, 'x_demo_club').extends = 'student'
  assert.ok(validateEntityDefinition(entityIn(institutional, 'x_demo_club'), { namespace: 'x_demo_' }).some((item) => item.code === 'institution_extends'))
  const standalone = fixture()
  delete entityIn(standalone, 'section').owner
  assert.ok(validateEntityDefinition(entityIn(standalone, 'section'), { namespace: 'x_demo_' }).some((item) => item.code === 'missing_owner'))
  const inherits = fixture()
  assert.equal(validateEntityDefinition(entityIn(inherits, 'student'), { namespace: 'x_demo_' }).length, 0, 'an entity that extends another may inherit owner, source, supply and flags')
  const bad = fixture()
  entityIn(bad, 'section').kind = 'mystery'
  entityIn(bad, 'section').status = 'perhaps'
  entityIn(bad, 'section').version = 0
  const found = validateEntityDefinition(entityIn(bad, 'section')).map((item) => item.code)
  assert.ok(found.includes('bad_kind') && found.includes('bad_status') && found.includes('bad_version'))
})

test('business keys must be single required scalar attributes of the entity, unless the entity is abstract', () => {
  const missing = fixture()
  entityIn(missing, 'section').businessKeys = ['no_such']
  assert.ok(codes(resolve(missing, 'section')).includes('bad_business_key'))
  const optional = fixture()
  entityIn(optional, 'section').businessKeys = ['capacity']
  assert.ok(codes(resolve(optional, 'section')).includes('bad_business_key'))
  const list = fixture()
  entityIn(list, 'person').businessKeys = ['addresses']
  assert.ok(codes(resolve(list, 'person')).includes('bad_business_key'))
  const none = fixture()
  delete entityIn(none, 'section').businessKeys
  assert.ok(codes(resolve(none, 'section')).includes('no_business_keys'))
  const abstract = fixture()
  delete entityIn(abstract, 'person').businessKeys
  entityIn(abstract, 'student').businessKeys = ['program_code']
  assert.equal(resolve(abstract, 'person').ok, true, 'an abstract entity may leave keys to its descendants')
  assert.equal(resolve(abstract, 'student').ok, true)
})

test('holdsPersonalData must be true when any resolved attribute relates to a person', () => {
  const dictionary = fixture()
  entityIn(dictionary, 'section').attributes.push(personal('contact_name', 'string', { cardinality: 'optional' }))
  assert.ok(codes(resolve(dictionary, 'section')).includes('personal_data_flag'))
})

// ---- composite types and many-valued attributes ---------------------------------------------------------------------

test('a composite holds one structured value and a person holds a list of them, each with a period and a preferred flag', () => {
  assert.deepEqual(validateCompositeType(addressType(), { types: new Map([['address', addressType()]]) }), [])
  const { entity } = resolve(fixture(), 'person')
  const addresses = entity.attributes.find((item) => item.name === 'addresses')
  assert.equal(addresses.cardinality, 'many')
  assert.equal(addresses.effectiveDating, true)
  assert.equal(addresses.preferredRule, 'at-most-one')
  assert.deepEqual(entity.types[0].parts.map((item) => item.name).slice(0, 3), ['address_type', 'line1', 'line2'])
})

test('a part is never a list, composites never loop or nest past three levels, and a composite attribute must name a defined type', () => {
  const list = { ...addressType(), parts: [part('lines', 'string', { cardinality: 'many' })] }
  assert.ok(validateCompositeType(list).some((item) => item.code === 'part_is_list'))
  const loop = fixture()
  loop.types.push({ id: 'ring', title: 'Ring', description: 'A composite that contains itself.', parts: [part('inner', 'composite', { composite: 'ring' })] })
  assert.ok(validateDictionary(loop).errors.some((item) => item.code === 'composite_cycle'))
  const deep = fixture()
  deep.types.push({ id: 'l1', title: 'L1', description: 'Level one.', parts: [part('next', 'composite', { composite: 'l2' })] })
  deep.types.push({ id: 'l2', title: 'L2', description: 'Level two.', parts: [part('next', 'composite', { composite: 'l3' })] })
  deep.types.push({ id: 'l3', title: 'L3', description: 'Level three.', parts: [part('next', 'composite', { composite: 'l4' })] })
  deep.types.push({ id: 'l4', title: 'L4', description: 'Level four.', parts: [part('leaf', 'string')] })
  assert.ok(validateDictionary(deep).errors.some((item) => item.code === 'composite_cycle'))
  const unknown = fixture()
  entityIn(unknown, 'section').attributes.push(attr('place', 'composite', { composite: 'nowhere', cardinality: 'optional' }))
  assert.ok(validateDictionary(unknown).errors.some((item) => item.code === 'unknown_composite'))
  const unnamed = attributeProblems(attr('place', 'composite', { cardinality: 'optional' }), 'p')
  assert.ok(unnamed.some((item) => item.code === 'bad_composite'))
  assert.ok(attributeProblems(attr('place', 'string', { composite: 'address' }), 'p').some((item) => item.code === 'composite_not_composite'))
})

test('effective dating, a preferred rule and an ordering need a composite that carries the period and preferred parts', () => {
  const scalar = attributeProblems(attr('nicknames', 'string', { cardinality: 'many', preferredRule: 'at-most-one' }), 'p', { types: new Map() })
  assert.ok(scalar.some((item) => item.code === 'list_rule_needs_composite'))
  const noParts = { id: 'plain', title: 'Plain', description: 'A composite with no period.', parts: [part('text', 'string', { cardinality: 'one' })] }
  const types = new Map([['plain', noParts]])
  const found = attributeProblems(attr('things', 'composite', { composite: 'plain', cardinality: 'many', effectiveDating: true, preferredRule: 'at-most-one', ordering: 'newest-first', classification: 'sensitive', personalData: true }), 'p', { types })
  assert.equal(found.filter((item) => item.code === 'missing_part').length, 4)
  assert.ok(PERIOD_PARTS.validFrom === 'valid_from' && PERIOD_PARTS.validTo === 'valid_to' && PERIOD_PARTS.preferred === 'preferred')
  assert.ok(attributeProblems(attr('one_thing', 'string', { effectiveDating: true }), 'p').some((item) => item.code === 'list_rule_not_list'))
  assert.ok(attributeProblems(attr('things', 'string', { cardinality: 'many', minItems: 3, maxItems: 2 }), 'p').some((item) => item.code === 'bad_items'))
  assert.ok(attributeProblems(attr('one_thing', 'string', { minItems: 1 }), 'p').some((item) => item.code === 'items_not_list'))
})

test('a composite attribute is at least as restrictive as its most restrictive part', () => {
  const dictionary = fixture()
  entityIn(dictionary, 'person').attributes.find((item) => item.name === 'addresses').classification = 'identity'
  assert.ok(codes(resolve(dictionary, 'person')).includes('composite_classification'))
})

test('attribute definitions are checked for type, vocabulary, unit, constraints, retention and defaults', () => {
  const bad = (extra, type = 'string') => attributeProblems(attr('field', type, extra), 'p').map((item) => item.code)
  assert.ok(bad({}, 'colour').includes('bad_type'))
  assert.ok(bad({ cardinality: 'sometimes' }).includes('bad_cardinality'))
  assert.ok(bad({ description: '' }).includes('bad_description'))
  assert.ok(bad({ classification: 'secret' }).includes('bad_classification'))
  assert.ok(bad({ personalData: 'yes' }).includes('bad_personal_data'))
  assert.ok(bad({ classification: 'public', personalData: true }).includes('public_personal'))
  assert.ok(bad({ classification: 'sensitive', personalData: false }).includes('personal_flag'))
  assert.ok(bad({ retention: 'forever' }).includes('bad_retention'))
  assert.ok(bad({}, 'code').includes('bad_vocabulary'))
  assert.ok(bad({ vocabulary: 'nope' }, 'code').includes('bad_vocabulary'))
  assert.ok(bad({ vocabulary: 'student-status' }).includes('vocabulary_not_code'))
  assert.ok(bad({}, 'money').includes('bad_unit'))
  assert.ok(bad({ unit: 'ZZZ' }, 'money').includes('bad_unit'))
  assert.ok(bad({}, 'quantity').includes('bad_unit'))
  assert.ok(bad({ unit: 'USD' }).includes('unit_not_allowed'))
  assert.ok(bad({ min: 1 }).includes('constraint_not_allowed'))
  assert.ok(bad({ minLength: 5, maxLength: 2 }).includes('bad_bound'))
  assert.ok(bad({ min: 5, max: 2 }, 'integer').includes('bad_bound'))
  assert.ok(bad({ min: 1.5 }, 'integer').includes('bad_bound'))
  assert.ok(bad({ min: 'x' }, 'date').includes('bad_bound'))
  assert.ok(bad({ pattern: '(' }).includes('bad_pattern'))
  assert.ok(bad({ pattern: 'a'.repeat(300) }).includes('bad_pattern'))
  assert.ok(bad({ vocabulary: 'student-status', allowedValues: ['Active'] }, 'code').includes('bad_allowed_values'))
  assert.ok(bad({ vocabulary: 'student-status', allowedValues: [] }, 'code').includes('bad_allowed_values'))
  assert.ok(bad({ vocabulary: 'student-status', allowedValues: ['active', 'active'] }, 'code').includes('bad_allowed_values'))
  assert.ok(bad({ vocabulary: 'student-status', unlisted: 'maybe' }, 'code').includes('bad_unlisted'))
  assert.ok(bad({ default: 7 }).includes('bad_default'))
  assert.ok(bad({ default: 'ok', maxLength: 1 }).includes('bad_default'), 'a default must itself be valid')
  assert.deepEqual(bad({ default: 'ok' }), [])
  assert.ok(bad({ deprecated: 'soon' }).includes('bad_deprecated'))
  assert.ok(attributeProblems(null, 'p').some((item) => item.code === 'not_object'))
  assert.ok(attributeProblems(attr('field', 'composite', { composite: 'address', cardinality: 'many', default: 'x' }), 'p').some((item) => item.code === 'bad_default'))
})

// ---- child entities -------------------------------------------------------------------------------------------------

test('a many-valued attribute loads as a child entity keyed to its parent, with one column per part and the list rules', () => {
  const { entity } = resolve(fixture(), 'student')
  assert.equal(childEntityId('person', 'addresses'), 'person_addresses')
  const child = describeChildEntity(entity, 'addresses')
  assert.equal(child.id, 'student_addresses')
  assert.equal(child.parent, 'student')
  assert.deepEqual(child.parentKeys, [{ name: 'person_id', type: 'string', parentKey: true }])
  assert.deepEqual(child.columns.map((item) => item.name), ['address_type', 'line1', 'line2', 'locality', 'region', 'postal_code', 'country', 'valid_from', 'valid_to', 'preferred', 'verified'])
  assert.equal(child.columns.find((item) => item.name === 'line1').required, true)
  assert.equal(child.columns.find((item) => item.name === 'line2').required, false)
  assert.deepEqual(child.rules, { minItems: 0, maxItems: 5, effectiveDating: true, preferredRule: 'at-most-one', ordering: 'preferred-first' })
  assert.equal(child.classification, 'sensitive')
  assert.equal(child.personalData, true)
  assert.throws(() => describeChildEntity(entity, 'email'), /many-valued/)
  assert.throws(() => describeChildEntity(entity, 'nothing'), /many-valued/)
})

test('a list of scalars loads as a child entity with a single value column', () => {
  const dictionary = fixture()
  entityIn(dictionary, 'section').attributes.push(attr('tags', 'string', { cardinality: 'many', maxItems: 10 }))
  const { entity } = resolve(dictionary, 'section')
  const child = describeChildEntity(entity, 'tags')
  assert.deepEqual(child.columns.map((item) => item.name), ['value'])
  assert.equal(child.rules.preferredRule, 'none')
})

// ---- records --------------------------------------------------------------------------------------------------------

const goodStudent = () => ({
  person_id: 'S1000001', first_name: 'Aaliyah', last_name: 'Okafor', email: 'aaliyah@students.example.edu', program_code: 'CS-BS', status: 'active',
  addresses: [
    { address_type: 'mailing', line1: '1 College Way', locality: 'Pittsburgh', region: 'PA', postal_code: '15213', country: 'US', valid_from: '2026-08-01', preferred: true },
    { address_type: 'permanent', line1: '9 Home Road', locality: 'Lagos', country: 'NG', valid_from: '2020-01-01', valid_to: '2026-07-31' },
  ],
})

test('a good record is valid; a record with two addresses of different types and one preferred passes', () => {
  const { entity } = resolve(fixture(), 'student')
  assert.deepEqual(validateRecord(entity, goodStudent()), { ok: true, reasons: [] })
  assert.deepEqual(validateRecord(entity, { ...goodStudent(), addresses: [] }), { ok: true, reasons: [] })
})

test('validateRecord checks cardinality, type, vocabulary, bounds, patterns, money and composites, and reports a path and code only', () => {
  const { entity } = resolve(fixture(), 'student')
  const check = (change) => validateRecord(entity, { ...goodStudent(), ...change }).reasons
  const has2 = (reasons, path, code) => reasons.some((item) => item.path === path && item.code === code)
  assert.ok(has2(check({ person_id: undefined }), 'person_id', 'required'))
  assert.ok(has2(check({ email: null }), 'email', 'required'), 'the tightened email is now required')
  assert.ok(has2(check({ first_name: 5 }), 'first_name', 'wrong_type'))
  assert.ok(has2(check({ first_name: 'x'.repeat(101) }), 'first_name', 'too_long'))
  assert.ok(has2(check({ email: 'not-an-email' }), 'email', 'bad_email'))
  assert.ok(has2(check({ status: 'missing' }), 'status', 'unrecognised'))
  assert.ok(has2(check({ status: 'withdrawn' }), 'status', 'not_allowed'), 'a value in the vocabulary that the attribute does not allow')
  assert.ok(has2(check({ status: 'Active ' }), 'status', 'unrecognised') === false, 'matching ignores case and surrounding space')
  assert.ok(has2(check({ addresses: 'one street' }), 'addresses', 'not_a_list'))
  assert.ok(has2(check({ addresses: Array.from({ length: 6 }, () => ({ address_type: 'mailing', line1: 'a', locality: 'b', country: 'US' })) }), 'addresses', 'too_many'))
  assert.ok(has2(check({ addresses: [{ address_type: 'mailing', locality: 'b', country: 'US' }] }), 'addresses[0].line1', 'required'))
  assert.ok(has2(check({ addresses: [{ address_type: 'mailing', line1: 'a', locality: 'b', country: 'usa' }] }), 'addresses[0].country', 'pattern'))
  assert.ok(has2(check({ addresses: [{ address_type: 'mailing', line1: 'a', locality: 'b', country: 'US', valid_from: '2026-02-30' }] }), 'addresses[0].valid_from', 'bad_date'))
  assert.ok(has2(check({ addresses: [{ address_type: 'mailing', line1: 'a', locality: 'b', country: 'US', surprise: 1 }] }), 'addresses[0]', 'unknown_part'))
  assert.ok(has2(check({ addresses: [{ address_type: 'mailing', line1: 'a', locality: 'b', country: 'US', valid_from: '2026-09-01', valid_to: '2026-01-01' }] }), 'addresses[0]', 'period_inverted'))
  const twoPreferred = [1, 2].map(() => ({ address_type: 'mailing', line1: 'a', locality: 'b', country: 'US', preferred: true }))
  assert.ok(has2(check({ addresses: twoPreferred }), 'addresses', 'too_many_preferred'))
  assert.ok(has2(check({ nonsense: 1, another: 2 }), '', 'unknown_attribute'))
  assert.equal(validateRecord(entity, 'a string').reasons[0].code, 'not_object')
  assert.equal(validateRecord(entity, [goodStudent()]).reasons[0].code, 'not_object')
  for (const item of check({ first_name: 5, status: 'missing' })) assert.deepEqual(Object.keys(item).sort(), ['code', 'message', 'path'])
})

test('a preferred rule of exactly-one-when-present asks for a preferred item whenever there are items; money checks currency and bounds', () => {
  const dictionary = fixture()
  entityIn(dictionary, 'person').attributes.find((item) => item.name === 'addresses').preferredRule = 'exactly-one-when-present'
  const { entity } = resolve(dictionary, 'student')
  const none = [{ address_type: 'mailing', line1: 'a', locality: 'b', country: 'US' }]
  assert.ok(validateRecord(entity, { ...goodStudent(), addresses: none }).reasons.some((item) => item.code === 'no_preferred'))
  assert.deepEqual(validateRecord(entity, { ...goodStudent(), addresses: [] }).reasons, [])
  const award = resolve(fixture(), 'aid_award').entity
  const base2 = { award_id: 'A1', award_type: 'grant', status: 'offered', amount: { minor: 150000, currency: 'USD' } }
  assert.deepEqual(validateRecord(award, base2).reasons, [])
  const reasons = (amount) => validateRecord(award, { ...base2, amount }).reasons.map((item) => item.code)
  assert.deepEqual(reasons({ minor: 150000, currency: 'EUR' }), ['wrong_currency'])
  assert.deepEqual(reasons({ minor: -1, currency: 'USD' }), ['below_min'])
  assert.deepEqual(reasons({ minor: 1.5, currency: 'USD' }), ['bad_money'])
  assert.deepEqual(reasons(150), ['bad_money'])
  assert.deepEqual(reasons({ minor: 1, currency: 'ZZZ' }), ['bad_money'])
  assert.deepEqual(reasons({ minor: Number.MAX_SAFE_INTEGER + 2, currency: 'USD' }), ['bad_money'])
})

test('an open vocabulary accepts an unlisted value unless the attribute rejects unlisted values or limits the allowed ones', () => {
  const dictionary = fixture()
  entityIn(dictionary, 'student').attributes.push(restricted('level', 'code', { vocabulary: 'program-level', cardinality: 'optional' }))
  let { entity } = resolve(dictionary, 'student')
  assert.deepEqual(validateRecord(entity, { ...goodStudent(), level: 'Bachelor' }).reasons, [])
  assert.deepEqual(validateRecord(entity, { ...goodStudent(), level: 'Undergraduate' }).reasons, [])
  entityIn(dictionary, 'student').attributes.find((item) => item.name === 'level').unlisted = 'reject'
  entity = resolve(dictionary, 'student').entity
  assert.deepEqual(validateRecord(entity, { ...goodStudent(), level: 'Undergraduate' }).reasons.map((item) => item.code), ['not_allowed'])
  assert.deepEqual(validateRecord(entity, { ...goodStudent(), level: 'bachelors' }).reasons, [], 'a legacy spelling resolves to its id')
})

test('an attribute with a default is satisfied when absent', () => {
  const dictionary = fixture()
  entityIn(dictionary, 'section').attributes.push(attr('credits', 'integer', { default: 3, min: 0, max: 20 }))
  const { entity } = resolve(dictionary, 'section')
  assert.deepEqual(validateRecord(entity, { section_id: 's', course_code: 'c', delivery_mode: 'online' }).reasons, [])
})

test('reasons never contain a value from the record or a key it invented, and prototype keys are only counted', () => {
  const { entity } = resolve(fixture(), 'student')
  const secret = 'SECRET-VALUE-4417'
  const record = JSON.parse(`{"person_id": 7, "first_name": "${secret}", "last_name": ["${secret}"], "email": "${secret}", "status": "${secret}", "program_code": {"x": "${secret}"}, "${secret}": "${secret}", "__proto__": {"polluted": "${secret}"}, "constructor": "${secret}", "addresses": [{"line1": "${secret}", "country": "${secret}", "valid_from": "${secret}", "extra_${secret}": "${secret}"}]}`)
  const result = validateRecord(entity, record)
  assert.equal(result.ok, false)
  const text = JSON.stringify(result.reasons)
  assert.equal(text.includes(secret), false)
  assert.equal(text.includes('polluted'), false)
  assert.equal(text.includes('extra_'), false)
  const unknown = result.reasons.find((item) => item.code === 'unknown_attribute')
  assert.match(unknown.message, /\(3\)/, 'the three invented keys are counted, not named')
  assert.equal(({}).polluted, undefined)
  const same = checkValue(attr('field', 'string', { pattern: '^[a-z]+$' }), secret)
  assert.equal(JSON.stringify(same).includes(secret), false)
})

test('a pattern on a very long value is not run, so a hostile pattern cannot be fed an unbounded string', () => {
  const field = attr('field', 'string', { pattern: '^(a+)+$', maxLength: 5000 })
  const started = Date.now()
  checkValue(field, `${'a'.repeat(5000)}!`)
  assert.ok(Date.now() - started < 1000)
  assert.ok(checkValue(field, 'x'.repeat(201)).some((item) => item.code === 'too_long'), 'a string is limited to 200 characters unless text')
})

test('checkValue covers every attribute type', () => {
  const types = new Map([['address', addressType()]])
  const one = (type, extra, value) => checkValue(attr('f', type, extra), value, types).map((item) => item.code)
  assert.deepEqual(one('boolean', {}, true), [])
  assert.deepEqual(one('boolean', {}, 'true'), ['wrong_type'])
  assert.deepEqual(one('number', { min: 0, max: 1 }, 0.5), [])
  assert.deepEqual(one('number', { min: 0, max: 1 }, 2), ['above_max'])
  assert.deepEqual(one('number', {}, Number.NaN), ['wrong_type'])
  assert.deepEqual(one('integer', {}, 1.5), ['not_integer'])
  assert.deepEqual(one('quantity', { unit: 'credits' }, 3.5), [])
  assert.deepEqual(one('date', { min: '2020-01-01' }, '2019-12-31'), ['below_min'])
  assert.deepEqual(one('date', {}, '2026-02-29'), ['bad_date'])
  assert.deepEqual(one('datetime', {}, '2026-11-08T10:00:00Z'), [])
  assert.deepEqual(one('datetime', {}, '2026-11-08T10:00:00'), ['bad_moment'])
  assert.deepEqual(one('text', { maxLength: 10 }, 'x'.repeat(11)), ['too_long'])
  assert.deepEqual(one('string', { minLength: 3 }, 'ab'), ['too_short'])
  assert.deepEqual(one('email', {}, 'a@b.co'), [])
  assert.deepEqual(one('composite', { composite: 'address', cardinality: 'optional' }, 'not an object'), ['wrong_type'])
  assert.deepEqual(one('composite', { composite: 'missing' }, {}), ['wrong_type'])
  assert.deepEqual(one('code', { vocabulary: 'student-status' }, 7), ['wrong_type'])
  assert.deepEqual(one('code', { vocabulary: 'student-status' }, ''), ['wrong_type'])
})

// ---- classifying change ---------------------------------------------------------------------------------------------

const definition = () => clone(entityIn(fixture(), 'section'))
const level = (mutate, options) => { const after = definition(); mutate(after); return classifyChange(definition(), after, options) }
const attrOf = (entity, name) => entity.attributes.find((item) => item.name === name)

test('an identical definition is no change; a new optional attribute, a deprecation or new text is additive', () => {
  assert.equal(classifyChange(definition(), definition()).level, 'none')
  assert.equal(level((e) => e.attributes.push(attr('room', 'string', { cardinality: 'optional' }))).level, 'additive')
  assert.equal(level((e) => { attrOf(e, 'capacity').deprecated = true }).level, 'additive')
  assert.equal(level((e) => { e.description = 'Reworded.'; attrOf(e, 'capacity').description = 'Reworded.' }).level, 'additive')
  assert.equal(level((e) => { e.status = 'deprecated' }).level, 'additive')
  assert.equal(level((e) => e.relationships.push({ name: 'room', to: 'term', cardinality: 'optional', ownership: 'references' })).level, 'additive')
})

test('a new required attribute with no default is breaking; with a default it is additive', () => {
  assert.equal(level((e) => e.attributes.push(attr('room', 'string'))).level, 'breaking')
  assert.equal(level((e) => e.attributes.push(attr('room', 'string', { default: 'tbd' }))).level, 'additive')
  assert.equal(level((e) => e.attributes.push(attr('rooms', 'string', { cardinality: 'many', minItems: 1 }))).level, 'breaking')
  assert.equal(level((e) => e.relationships.push({ name: 'room', to: 'term', cardinality: 'one', ownership: 'references' })).level, 'breaking')
})

test('removing or retyping an attribute, changing its shape, key, vocabulary, unit or authority, or lowering a classification is refused', () => {
  const refused = [
    ['remove an attribute', (e) => { e.attributes = e.attributes.filter((item) => item.name !== 'capacity') }, 'attribute_removed'],
    ['retype', (e) => { attrOf(e, 'capacity').type = 'number' }, 'retyped'],
    ['list to single', (e) => { attrOf(e, 'course_code').cardinality = 'many' }, 'cardinality_shape'],
    ['change vocabulary', (e) => { attrOf(e, 'delivery_mode').vocabulary = 'enrollment-status' }, 'vocabulary_changed'],
    ['change authority', (e) => { attrOf(e, 'capacity').authority = 'department' }, 'authority_changed'],
    ['change source of truth', (e) => { attrOf(e, 'capacity').sourceOfTruth = 'elsewhere' }, 'source_changed'],
    ['change key', (e) => { e.businessKeys = ['course_code'] }, 'key_changed'],
    ['change id', (e) => { e.id = 'sections' }, 'id_changed'],
    ['change kind', (e) => { e.kind = 'institution' }, 'kind_changed'],
    ['change parent', (e) => { e.extends = 'term' }, 'extends_changed'],
    ['change module', (e) => { e.module = 'elsewhere' }, 'module_changed'],
    ['drop changesOverTime', (e) => { e.changesOverTime = false }, 'flag_dropped'],
    ['switch effective dating', (e) => { attrOf(e, 'capacity').effectiveDating = true }, 'list_rule_not_list'],
    ['remove a relationship', (e) => { e.relationships = [] }, 'relationship_removed'],
    ['retarget a relationship', (e) => { e.relationships[0].to = 'section' }, 'target_changed'],
    ['change ownership', (e) => { e.relationships[0].ownership = 'owns' }, 'ownership_changed'],
  ]
  for (const [label, mutate, code] of refused) {
    const result = level(mutate)
    if (code === 'list_rule_not_list') { assert.notEqual(result.level, 'additive', label); continue }
    assert.equal(result.level, 'refused', label)
    assert.ok(result.reasons.some((item) => item.code === code), `${label}: ${JSON.stringify(result.reasons.map((item) => item.code))}`)
  }
  const personalData = clone(entityIn(fixture(), 'student'))
  const lowered = clone(personalData)
  attrOf(lowered, 'status').classification = 'identity'
  assert.equal(classifyChange(personalData, lowered).level, 'refused')
  assert.ok(classifyChange(personalData, lowered).reasons.some((item) => item.code === 'classification_lowered'))
  const dropped = clone(personalData)
  attrOf(dropped, 'status').personalData = false
  assert.ok(classifyChange(personalData, dropped).reasons.some((item) => item.code === 'personal_data_dropped'))
})

test('tightening is breaking: stricter count, bounds, allowed values, retention, a raised classification, a new pattern or a new default', () => {
  const dictionary = fixture()
  const before = clone(entityIn(dictionary, 'section'))
  const breaking = [
    ['raise a minimum', (e) => { attrOf(e, 'capacity').min = 10 }],
    ['lower a maximum', (e) => { attrOf(e, 'capacity').max = 100 }],
    ['optional to one', (e) => { attrOf(e, 'capacity').cardinality = 'one' }],
    ['limit allowed values', (e) => { attrOf(e, 'delivery_mode').allowedValues = ['online'] }],
    ['reject unlisted', (e) => { attrOf(e, 'delivery_mode').unlisted = 'reject' }],
    ['shorter retention', (e) => { attrOf(e, 'capacity').retention = 'P3Y' }],
    ['raise classification', (e) => { attrOf(e, 'course_code').classification = 'identity'; attrOf(e, 'course_code').personalData = true }],
    ['add a pattern', (e) => { attrOf(e, 'course_code').pattern = '^[A-Z]{2,4}-[0-9]{3}$' }],
    ['change a default', (e) => { attrOf(e, 'capacity').default = 40 }],
    ['retire the entity', (e) => { e.status = 'retired' }],
    ['narrow lifecycle', (e) => { e.lifecycle = { states: ['active'] } }],
  ]
  const withLifecycle = clone(before)
  withLifecycle.lifecycle = { states: ['active', 'superseded', 'voided'] }
  for (const [label, mutate] of breaking) {
    const start = clone(label === 'narrow lifecycle' ? withLifecycle : before)
    const after = clone(start)
    mutate(after)
    const result = classifyChange(start, after)
    assert.equal(result.level, 'breaking', `${label}: ${JSON.stringify(result.reasons)}`)
  }
})

test('widening is refused for a college and breaking for a delivered release', () => {
  const widen = [
    ['lower a minimum', (e) => { attrOf(e, 'capacity').min = -1 }],
    ['raise a maximum', (e) => { attrOf(e, 'capacity').max = 900 }],
    ['one to optional', (e) => { attrOf(e, 'course_code').cardinality = 'optional' }],
    ['remove a bound', (e) => { delete attrOf(e, 'capacity').max }],
    ['longer retention', (e) => { attrOf(e, 'capacity').retention = 'P10Y' }],
    ['remove retention', (e) => { delete attrOf(e, 'capacity').retention }],
  ]
  for (const [label, mutate] of widen) {
    const institution = level(mutate, { actor: 'institution' })
    const upstream = level(mutate, { actor: 'upstream' })
    assert.equal(institution.level, 'refused', `${label} (institution)`)
    assert.equal(upstream.level, 'breaking', `${label} (upstream)`)
  }
  const a = clone(entityIn(fixture(), 'student'))
  const b = clone(a)
  attrOf(a, 'status').allowedValues = ['active']
  assert.equal(classifyChange(a, b).level, 'refused', 'removing the allowed-values limit widens it')
  assert.equal(classifyChange(b, a).level, 'breaking', 'adding the limit narrows it')
  const states = clone(entityIn(fixture(), 'person'))
  const more = clone(states)
  more.lifecycle.states = ['active', 'superseded', 'voided', 'ended']
  assert.equal(classifyChange(states, more).level, 'refused')
  assert.equal(classifyChange(states, more, { actor: 'upstream' }).level, 'breaking')
})

test('classifyChange reports each reason with its level, code and the path of the attribute', () => {
  const result = level((e) => { e.attributes = e.attributes.filter((item) => item.name !== 'capacity'); e.attributes.push(attr('room', 'string')) })
  assert.equal(result.level, 'refused')
  assert.deepEqual(result.reasons.map((item) => [item.level, item.code, item.path]).sort(), [['breaking', 'required_added', 'section.room'], ['refused', 'attribute_removed', 'section.capacity']])
  assert.equal(classifyChange(null, definition()).level, 'refused')
})

// ---- the standard, the entity browser and the whole dictionary ----------------------------------------------------

test('a resolved entity maps to the entity design standard, with a composite described as one structured value', () => {
  const { entity } = resolve(fixture(), 'student')
  const descriptor = toEntityDesign(entity)
  assert.equal(descriptor.fields.find((item) => item.id === 'addresses').type, 'text')
  assert.equal(descriptor.fields.find((item) => item.id === 'status').vocabulary, 'student-status')
  assert.equal(validateEntityDesign(descriptor).ok, true)
  const missing = clone(descriptor)
  delete missing.fields[0].description
  assert.equal(validateEntityDesign(missing).ok, false)
  assert.equal(validateEntityDesign(toEntityDesign(entity, { envelope: [] })).ok, false, 'without the platform envelope the standard is not met')
})

test('a dictionary whose entity lacks a description, classification or vocabulary fails the standard through validateDictionary', () => {
  const dictionary = fixture()
  delete entityIn(dictionary, 'section').attributes.find((item) => item.name === 'capacity').description
  const result = validateDictionary(dictionary)
  assert.equal(result.ok, false)
  assert.ok(result.errors.some((item) => item.code === 'bad_description'))
})

test('the entity browser class follows the standard\'s ceiling and is the most restrictive across attributes, never wider', () => {
  const student = resolve(fixture(), 'student').entity
  const section = resolve(fixture(), 'section').entity
  assert.equal(entityPrivacyClass(student), 'sensitive-schema')
  assert.equal(entityPrivacyClass(section), 'public-metadata')
  for (const classification of CLASSIFICATIONS) assert.equal(attributePrivacyClass({ classification }), pmoClassCeiling(classification))
  assert.equal(attributePrivacyClass({ classification: 'invented' }), 'unknown')
  assert.equal(attributePrivacyClass(undefined), 'unknown')
  assert.equal(entityPrivacyClass({ attributes: [] }), 'unknown')
  const mixed = { attributes: [{ classification: 'public' }, { classification: 'restricted' }, { classification: 'identity' }] }
  assert.equal(entityPrivacyClass(mixed), 'sensitive-schema')
})

test('validateDictionary reports a malformed dictionary without throwing', () => {
  assert.equal(validateDictionary(null).ok, false)
  assert.equal(validateDictionary('x').ok, false)
  const empty = validateDictionary({ version: DATA_DICTIONARY_VERSION })
  assert.equal(empty.ok, true)
  assert.deepEqual(empty.entities, [])
  const broken = fixture()
  broken.entities.push({ id: 7 }, 'not an entity')
  broken.types.push({ id: 'noparts', title: 'No parts', description: 'A composite with no parts.', parts: [] })
  const result = validateDictionary(broken)
  assert.equal(result.ok, false)
  assert.ok(result.errors.some((item) => item.code === 'bad_id'))
  assert.ok(result.errors.some((item) => item.code === 'bad_parts'))
  const unique = validateDictionary(fixture())
  assert.equal(unique.errors.length, 0)
  assert.equal(new Set(result.errors.map((item) => `${item.code}|${item.path}|${item.message}`)).size, result.errors.length, 'no problem is reported twice')
})

test('inheritanceChain returns the chain root first and the problem that broke it', () => {
  const index = indexDictionary(fixture())
  assert.deepEqual(inheritanceChain(index.entities, 'x_demo_alumnus').chain.map((item) => item.id), ['person', 'student', 'x_demo_alumnus'])
  assert.equal(inheritanceChain(index.entities, 'person').chain.length, 1)
  assert.equal(inheritanceChain(index.entities, 'ghost').error.code, 'unknown_entity')
})

test('the contract is itself described with the standard\'s discipline: frozen constants and one version string', () => {
  assert.match(DATA_DICTIONARY_VERSION, /^\d{4}-\d{2}-\d{2}\.data-dictionary\.v\d+$/)
  for (const list of [ENTITY_KINDS, ENTITY_STATUSES, CARDINALITIES, ATTRIBUTE_TYPES, PREFERRED_RULES, ORDERINGS, CHANGE_LEVELS]) assert.ok(Object.isFrozen(list))
})

// ---- self-review: loopholes found and closed ---------------------------------------------------------------------

test('a pattern that can take exponential time is refused when defined and never run, even on a value at the length limit', () => {
  for (const hostile of ['^(a+)+$', '^(\\w+\\s?)*$', '^([a-z]*)*$', '^(a|b*){2,}$', '^(.)\\1$']) {
    assert.equal(unsafePattern(hostile), true, hostile)
    assert.ok(attributeProblems(attr('field', 'string', { pattern: hostile }), 'p').some((item) => item.code === 'unsafe_pattern'), hostile)
  }
  for (const fine of ['^[A-Z]{2}$', '^[A-Za-z]+$', '^[A-Z]{2,4}-[0-9]{3}$', '^(\\d{3})-(\\d{4})$']) {
    assert.equal(unsafePattern(fine), false, fine)
    assert.deepEqual(attributeProblems(attr('field', 'string', { pattern: fine }), 'p'), [], fine)
  }
  const started = Date.now()
  const result = checkValue(attr('field', 'string', { pattern: '^(a+)+$' }), `${'a'.repeat(199)}!`)
  assert.ok(Date.now() - started < 500, 'the hostile pattern was not executed')
  assert.deepEqual(result.map((item) => item.code), ['pattern'], 'an unsafe pattern fails closed')
  assert.equal(unsafePattern(7), true)
})

test('a descendant cannot give a single-valued attribute list rules, and a delivered entity cannot extend a college\'s entity', () => {
  const items = fixture()
  entityIn(items, 'student').attributes.push({ name: 'term_code', tightens: true, minItems: 1 })
  assert.ok(codes(resolve(items, 'student')).includes('items_not_list'))
  const inverted = fixture()
  entityIn(inverted, 'section').extends = 'x_demo_club'
  assert.ok(codes(resolve(inverted, 'section')).includes('layer_inversion'))
  const upward = fixture()
  entityIn(upward, 'x_demo_alumnus').extends = 'student'
  assert.equal(resolve(upward, 'x_demo_alumnus').ok, true, 'a college entity may extend a delivered one')
})

test('a descendant that tightens through a legacy alias, a different case or a Unicode look-alike gains nothing', () => {
  const parent = { ...parentAttribute('first_name'), type: 'code', vocabulary: 'student-status', allowedValues: ['active'] }
  for (const sneaky of ['Active', 'ACTIVE', 'ａctive', 'active ', 'withdrawn']) {
    assert.ok(checkTightening(parent, { name: 'first_name', tightens: true, allowedValues: [sneaky] }).some((item) => item.code === 'widened_values'), JSON.stringify(sneaky))
  }
  const dictionary = fixture()
  entityIn(dictionary, 'student').attributes.push(personal('First_Name', 'string'), personal('ｆirst_name', 'string'))
  const found = validateEntityDefinition(entityIn(dictionary, 'student')).filter((item) => item.code === 'bad_name')
  assert.equal(found.length, 2, 'a name that only differs by case or width is not a name')
})

test('a change to a composite type is classified: removing or retyping a part is refused, a required part is breaking, an optional part is additive', () => {
  const before = addressType()
  assert.equal(classifyTypeChange(before, addressType()).level, 'none')
  const change = (mutate, options) => { const after = addressType(); mutate(after); return classifyTypeChange(before, after, options) }
  assert.equal(change((t) => t.parts.push(part('building', 'string'))).level, 'additive')
  assert.equal(change((t) => t.parts.push(part('building', 'string', { cardinality: 'one' }))).level, 'breaking')
  assert.equal(change((t) => t.parts.push(part('building', 'string', { cardinality: 'one', default: 'main' }))).level, 'additive')
  const removed = change((t) => { t.parts = t.parts.filter((item) => item.name !== 'line2') })
  assert.equal(removed.level, 'refused')
  assert.deepEqual(removed.reasons.map((item) => item.code), ['part_removed'])
  assert.equal(change((t) => { t.parts.find((item) => item.name === 'region').type = 'integer' }).level, 'refused')
  assert.equal(change((t) => { t.parts.find((item) => item.name === 'line1').classification = 'identity' }).level, 'refused')
  assert.equal(change((t) => { t.parts.find((item) => item.name === 'line1').maxLength = 40 }).level, 'breaking')
  assert.equal(change((t) => { t.parts.find((item) => item.name === 'address_type').maxLength = 50 }).level, 'refused')
  assert.equal(change((t) => { t.parts.find((item) => item.name === 'address_type').maxLength = 50 }, { actor: 'upstream' }).level, 'breaking')
  assert.equal(change((t) => { t.id = 'mailing' }).level, 'refused')
  assert.equal(classifyTypeChange(null, before).level, 'refused')
})

test('the dictionary is not mutated by validation, resolution, record checks or change classification', () => {
  const dictionary = fixture()
  const snapshot = JSON.stringify(dictionary)
  validateDictionary(dictionary)
  const { entity } = resolve(dictionary, 'student')
  validateRecord(entity, goodStudent())
  classifyChange(entityIn(dictionary, 'section'), entityIn(dictionary, 'section'))
  describeChildEntity(entity, 'addresses')
  assert.equal(JSON.stringify(dictionary), snapshot)
  assert.throws(() => validateRecord(null, {}), TypeError)
})

test('each field is reported once, at the entity that declares it, and a vocabulary is only suggested for a field that looks like a code', () => {
  const dictionary = fixture()
  const result = validateDictionary(dictionary)
  const paths = result.warnings.map((item) => item.path)
  assert.equal(new Set(paths.map((path, index) => `${path}|${result.warnings[index].message}`)).size, paths.length, 'no warning repeats')
  assert.ok(!paths.some((path) => /^student\.fields\.(person_id|first_name|last_name|addresses)$/.test(path)), 'inherited fields are reported at their parent, not again at the child')
  assert.ok(!paths.some((path) => /^x_demo_alumnus\.fields\.(person_id|status|program_code)$/.test(path)))
  assert.ok(result.warnings.every((item) => item.message.split(' ')[0] !== 'vocabulary' || /(status|kind|type|level|role|mode)$/.test(item.path)), 'no vocabulary suggestion for plain strings')
  const missing = fixture()
  delete entityIn(missing, 'person').attributes.find((item) => item.name === 'first_name').description
  const failed = validateDictionary(missing)
  assert.equal(failed.errors.filter((item) => item.code === 'bad_description' && /first_name/.test(item.path)).length, 1, 'a missing description on an inherited field is one error, at the parent')
  assert.deepEqual(failed.errors.filter((item) => /first_name/.test(item.path)).map((item) => item.path), ['person.first_name'])
  const abstract = fixture()
  delete entityIn(abstract, 'person').owner
  assert.equal(validateDictionary(abstract).errors.some((item) => item.path === 'person' && item.code === 'standard'), false, 'an abstract entity is not held to the entity declarations')
})

// ---- physical storage: CSV layouts and relational tables (step 3.10.15) --------------------------------------------

/** A small stored dictionary: terms, and sections that reference a term by its key. */
const storedDictionary = (sectionExtra = {}, termExtra = {}) => ({
  version: DATA_DICTIONARY_VERSION, namespace: 'x_demo_', types: [addressType()], extensions: [],
  entities: [
    base('term', {
      module: 'catalog', workspace: 'academic', owner: 'registrar', source: 'student information system', supply: 'import', holdsPersonalData: false, changesOverTime: false,
      businessKeys: ['term_code'], attributes: [attr('term_code', 'string', { maxLength: 12 }), attr('start_date', 'date'), attr('end_date', 'date')], ...termExtra,
    }),
    base('section', {
      module: 'catalog', workspace: 'academic', owner: 'registrar', source: 'student information system', supply: 'import', holdsPersonalData: true, changesOverTime: true,
      businessKeys: ['section_id'],
      attributes: [attr('section_id', 'string'), attr('term_code', 'string'), attr('capacity', 'integer', { cardinality: 'optional', min: 0 }), attr('fee', 'money', { unit: 'USD', cardinality: 'optional' }),
        attr('mailing', 'composite', { composite: 'address', cardinality: 'optional', classification: 'sensitive', personalData: true }),
        attr('rooms', 'string', { cardinality: 'many', maxItems: 4 })],
      relationships: [{ name: 'term', to: 'term', cardinality: 'one', ownership: 'references' }],
      ...sectionExtra,
    }),
  ],
})
const sectionOf = (dictionary) => {
  const result = resolveEntity(dictionary, 'section')
  if (!result.ok) throw new Error(`the test dictionary does not resolve: ${result.errors.map((e) => `${e.code} ${e.path}`).join('; ')}`)
  return result.entity
}

test('layouts are derived from the logical model: columns, single composites flattened, lists as child files and tables', () => {
  const dictionary = storedDictionary()
  const csv = csvLayout(sectionOf(dictionary))
  assert.deepEqual(csv.dialect, DEFAULT_CSV_DIALECT)
  assert.equal(csv.fileName, 'section.csv')
  assert.deepEqual(csv.columns.slice(0, 4).map((c) => c.column), ['section_id', 'term_code', 'capacity', 'fee'])
  assert.ok(csv.columns.some((c) => c.column === 'mailing_line1' && c.attribute === 'mailing' && c.part === 'line1'))
  assert.ok(!csv.columns.some((c) => c.attribute === 'rooms'), 'a list is not a column of the parent file')
  assert.deepEqual(csv.children.map((c) => [c.fileName, c.columns.map((x) => x.column)]), [['section_rooms.csv', ['section_id', 'value']]])

  const table = relationalLayout(dictionary, sectionOf(dictionary))
  assert.deepEqual([table.schema, table.table, table.primaryKey], ['highered', 'section', ['section_id']])
  const column = (name) => table.columns.find((c) => c.column === name)
  assert.deepEqual([column('section_id').sqlType, column('section_id').nullable], ['text', false])
  assert.deepEqual([column('capacity').sqlType, column('capacity').nullable], ['bigint', true])
  assert.equal(column('fee').sqlType, 'numeric(19,4)')
  assert.deepEqual(table.foreignKeys.map((k) => [k.columns, k.references.table, k.references.columns]), [[['term_code'], 'term', ['term_code']]], 'the key is taken from attributes named like the target business keys')
  assert.deepEqual(table.children[0].primaryKey, ['section_id', 'ordinal'])
  assert.equal(table.children[0].foreignKeys[0].onDelete, 'cascade')
  const term = relationalLayout(dictionary, resolveEntity(dictionary, 'term').entity)
  assert.equal(term.columns.find((c) => c.column === 'term_code').sqlType, 'varchar(12)', 'maxLength becomes the column length')
})

test('a stored dictionary validates its layouts; an abstract entity has none', () => {
  assert.deepEqual(validateDictionary(storedDictionary()).errors, [])
  assert.deepEqual(resolveStorage(fixture(), 'person'), { ok: true, csv: null, relational: null, problems: [], warnings: [] })
  const unkeyed = resolveStorage(fixture(), 'section')
  assert.ok(unkeyed.warnings.some((w) => w.code === 'relationship_unkeyed' && w.path === 'section.term'), 'no term_code attribute, so no foreign key and a warning')
  assert.ok(validateEntityDefinition({ ...fixture().entities[0], storage: { csv: {} } }).some((p) => p.code === 'abstract_storage'))
  assert.ok(validateEntityDefinition({ ...fixture().entities[3], storage: { parquet: {} } }).some((p) => p.code === 'bad_storage'))
})

test('overrides rename, reorder, retype and add keys; explicit relationship keys are used', () => {
  const dictionary = storedDictionary({
    relationships: [{ name: 'term', to: 'term', cardinality: 'one', ownership: 'references', keys: [{ attribute: 'term_code', targetAttribute: 'term_code' }] }],
    storage: {
      csv: { fileName: 'class_sections.csv', dialect: { delimiter: ';' }, columns: [{ attribute: 'term_code', column: 'term' }, { attribute: 'section_id', column: 'section' }, { attribute: 'capacity', column: 'capacity' }, { attribute: 'fee', column: 'fee' },
        ...csvLayout(sectionOf(storedDictionary())).columns.filter((c) => c.attribute === 'mailing').map(({ attribute, part, column }) => ({ attribute, part, column }))] },
      relational: { schema: 'academic', table: 'class_sections', columns: [{ attribute: 'capacity', sqlType: 'integer' }, { attribute: 'fee', sqlType: 'bigint', column: 'fee_cents' }], uniqueKeys: [['term_code', 'section_id']] },
    },
  })
  const storage = resolveStorage(dictionary, 'section')
  assert.deepEqual(storage.problems, [])
  assert.equal(csvHeader(storage.csv).split(';').slice(0, 2).join(), 'term,section')
  assert.deepEqual([storage.relational.schema, storage.relational.table], ['academic', 'class_sections'])
  assert.equal(storage.relational.columns.find((c) => c.attribute === 'fee').column, 'fee_cents')
  assert.deepEqual(storage.relational.uniqueKeys, [['term_code', 'section_id']])
})

test('mapping, naming, type, dialect and key mistakes are named problems', () => {
  const codes = (sectionExtra) => resolveStorage(storedDictionary(sectionExtra), 'section').problems.map((p) => p.code)
  const csvColumns = csvLayout(sectionOf(storedDictionary())).columns.map(({ attribute, part, column }) => ({ attribute, ...(part ? { part } : {}), column }))
  assert.ok(codes({ storage: { csv: { columns: csvColumns.slice(1) } } }).includes('csv_unmapped'))
  assert.ok(codes({ storage: { csv: { columns: [...csvColumns, { attribute: 'nope', column: 'nope' }] } } }).includes('csv_unknown_attribute'))
  assert.ok(codes({ storage: { csv: { columns: [...csvColumns, { attribute: 'capacity', column: 'capacity_again' }] } } }).includes('csv_mapped_twice'))
  assert.ok(codes({ storage: { csv: { columns: csvColumns.map((c) => (c.attribute === 'fee' ? { ...c, column: 'capacity' } : c)) } } }).includes('csv_duplicate_column'))
  assert.ok(codes({ storage: { csv: { dialect: { delimiter: '"' } } } }).includes('csv_dialect'))
  assert.ok(codes({ storage: { csv: { fileName: 'Sections.txt' } } }).includes('csv_file'))
  assert.ok(codes({ storage: { relational: { columns: [{ attribute: 'capacity', sqlType: 'date' }] } } }).includes('relational_type'))
  assert.ok(codes({ storage: { relational: { table: 'Bad-Name' } } }).includes('relational_name'))
  assert.ok(codes({ storage: { relational: { columns: [{ attribute: 'section_id', nullable: true }] } } }).includes('relational_primary_key'))
  assert.ok(codes({ storage: { relational: { uniqueKeys: [['missing']] } } }).includes('relational_unique_key'))
  assert.ok(codes({ relationships: [{ name: 'term', to: 'term', cardinality: 'one', ownership: 'references', keys: [{ attribute: 'term_code', targetAttribute: 'start_date' }] }] }).includes('relational_foreign_key'))
  const college = storedDictionary()
  college.entities.push({ ...college.entities[0], id: 'x_demo_room', kind: 'institution', businessKeys: ['term_code'], storage: { relational: { table: 'rooms' } } })
  assert.ok(resolveStorage(college, 'x_demo_room').problems.some((p) => p.code === 'namespace'), 'a college table carries its namespace')
  assert.equal(sqlTypeFits('money', 'numeric(12,2)'), true)
  assert.equal(sqlTypeFits('date', 'text'), false)
})

test('layout changes are classified as additive or breaking', () => {
  const layouts = (dictionary) => { const s = resolveStorage(dictionary, 'section'); return { csv: s.csv, relational: s.relational } }
  const before = layouts(storedDictionary())
  const more = storedDictionary()
  more.entities[1].attributes.push(attr('note', 'string', { cardinality: 'optional' }))
  assert.equal(classifyLayoutChange(before, layouts(more)).level, 'additive')
  const required = storedDictionary()
  required.entities[1].attributes.push(attr('campus', 'string'))
  assert.equal(classifyLayoutChange(before, layouts(required)).level, 'breaking')
  const renamed = storedDictionary({ storage: { relational: { columns: [{ attribute: 'capacity', column: 'seats' }] } } })
  assert.ok(classifyLayoutChange(before, layouts(renamed)).reasons.some((r) => r.code === 'relational_column_renamed' && r.level === 'breaking'))
  const retyped = storedDictionary({ storage: { relational: { columns: [{ attribute: 'capacity', sqlType: 'integer' }] } } })
  assert.equal(classifyLayoutChange(before, layouts(retyped)).level, 'breaking')
  assert.equal(classifyLayoutChange(before, layouts(storedDictionary())).level, 'none')
})

test('templates and PostgreSQL DDL are generated from the layouts', () => {
  const storage = resolveStorage(storedDictionary(), 'section')
  const template = csvTemplate(storage.csv).split('\n')
  assert.equal(template[0], csvHeader(storage.csv))
  assert.equal(template[0].split(',').length, template[1].split(',').length)
  const ddl = postgresDdl(storage.relational)
  assert.match(ddl, /CREATE TABLE "highered"\."section" \(/)
  assert.match(ddl, /PRIMARY KEY \("section_id"\)/)
  assert.match(ddl, /FOREIGN KEY \("term_code"\) REFERENCES "highered"\."term" \("term_code"\)/)
  assert.match(ddl, /CREATE TABLE "highered"\."section_rooms" \([\s\S]*PRIMARY KEY \("section_id", "ordinal"\)[\s\S]*ON DELETE CASCADE/)
  assert.match(ddl, /CREATE INDEX "section_term_idx"/)
  assert.ok(!/'/.test(ddl.replace(/DEFAULT '[^']*'/g, '')), 'identifiers are quoted, never spliced as literals')
})

// ---- security definitions (step 3.10.16) ---------------------------------------------------------------------------

const KEY = 'vault://demo/column-keys/aid'
const ROLES = ['registrar', 'financial_aid_reviewer', 'aid-director']
const securedDictionary = (awardExtra = {}, attributeExtra = {}) => ({
  version: DATA_DICTIONARY_VERSION, namespace: 'x_demo_', types: [], extensions: [],
  entities: [base('award', {
    module: 'student-aid', workspace: 'money', owner: 'financial aid office', source: 'aid system', supply: 'import', holdsPersonalData: true, changesOverTime: true,
    businessKeys: ['award_id'],
    security: { steward: 'data-steward', custodian: 'platform-operations', encryptionAtRest: { required: true, keyRef: 'vault://demo/at-rest/money' } },
    attributes: [
      restricted('award_id', 'string', { protection: { kind: 'mask', mask: { rule: 'last-four', unmaskedFor: ['financial_aid_reviewer'] } } }),
      personal('email', 'email', { protection: { kind: 'mask', mask: { rule: 'partial-email', unmaskedFor: ['registrar'] } } }),
      restricted('amount', 'money', { unit: 'USD', protection: { kind: 'encrypt', algorithm: 'AES-256-GCM', keyRef: KEY, mask: { rule: 'range-bucket', size: 100000, unmaskedFor: ['aid-director'] } } }),
      restricted('ssn_lookup', 'string', { protection: { kind: 'hash', algorithm: 'HMAC-SHA-256', keyRef: KEY, purpose: 'lookup' } }),
      restricted('tax_id', 'string', { protection: { kind: 'encrypt', algorithm: 'AES-256-SIV', deterministic: true, purpose: 'lookup', keyRef: KEY } }),
      restricted('awarded_on', 'date', { protection: { kind: 'mask', mask: { rule: 'year-only', unmaskedFor: [] } } }),
      ...Object.entries(attributeExtra).map(([name, extra]) => restricted(name, 'string', extra)),
    ],
    ...awardExtra,
  })],
})
const award = (dictionary = securedDictionary()) => {
  const result = resolveEntity(dictionary, 'award')
  if (!result.ok) throw new Error(result.errors.map((e) => `${e.code} ${e.path}`).join('; '))
  return result.entity
}
const securityCodes = (dictionary, options) => validateDictionary(dictionary, { roles: ROLES, ...options }).errors.map((e) => e.code)

test('the dictionary accepts entity security and attribute protection; the owner defaults to the entity owner', () => {
  const result = validateDictionary(securedDictionary(), { roles: ROLES })
  assert.deepEqual(result.errors, [])
  assert.deepEqual(effectiveSecurity(award()), { owner: 'financial aid office', steward: 'data-steward', custodian: 'platform-operations', encryptionAtRest: { required: true, keyRef: 'vault://demo/at-rest/money' } })
  assert.equal(award().attributes.find((a) => a.name === 'amount').protection.kind, 'encrypt')
  assert.deepEqual(PROTECTION_KINDS, ['none', 'mask', 'encrypt', 'hash'])
  assert.ok(TIGHTENING_RULES.protection)
})

test('validation refuses an unprotected sensitive or restricted personal attribute (a draft is warned) and data held without encryption at rest', () => {
  const bare = securedDictionary({}, { notes: { protection: undefined } })
  bare.entities[0].attributes.at(-1).protection = undefined
  delete bare.entities[0].attributes.at(-1).protection
  assert.ok(securityCodes(bare).includes('unprotected'))
  const none = securedDictionary({}, { notes: { protection: { kind: 'none' } } })
  assert.ok(securityCodes(none).includes('unprotected'))
  const draft = securedDictionary({ status: 'draft' }, { notes: { protection: { kind: 'none' } } })
  const drafted = validateDictionary(draft, { roles: ROLES })
  assert.ok(!drafted.errors.some((e) => e.code === 'unprotected'))
  assert.ok(drafted.warnings.some((e) => e.code === 'unprotected'))
  assert.ok(securityCodes(securedDictionary({ security: { owner: 'bursar' } })).includes('at_rest_required'))
  assert.ok(securityCodes(securedDictionary({ security: { encryptionAtRest: { required: true } } })).includes('bad_key_ref'))
  // The identity-class email needs no protection, but has one; a public attribute needs none.
  assert.deepEqual(securityProblems(award(), { roles: ROLES }).errors, [])
})

test('validation refuses a displayed or masked hash, an unknown unmask role and key material in keyRef', () => {
  assert.ok(securityCodes(securedDictionary({}, { digest: { protection: { kind: 'hash', keyRef: KEY, mask: { rule: 'full' } } } })).includes('hash_masked'))
  assert.ok(securityCodes(securedDictionary({}, { digest: { protection: { kind: 'hash', keyRef: KEY, display: true } } })).includes('bad_protection'))
  assert.ok(securityCodes(securedDictionary({}, { notes: { protection: { kind: 'mask', mask: { rule: 'full', unmaskedFor: ['janitor'] } } } })).includes('unknown_role'))
  const material = [
    '-----BEGIN PRIVATE KEY-----MIIEvQ',
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    'vault://demo/keys/q2Fv9XbLk3Wm8PzR1tYc7NsD4eHu6JiA',
    'Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MEFCQ0RFRkdISUpL==',
  ]
  for (const keyRef of material) {
    assert.ok(looksLikeKeyMaterial(keyRef), keyRef)
    assert.ok(securityCodes(securedDictionary({}, { notes: { protection: { kind: 'encrypt', keyRef } } })).includes('key_material'), keyRef)
  }
  assert.ok(securityCodes(securedDictionary({ security: { encryptionAtRest: { required: true, keyRef: material[1] } } })).includes('key_material'))
  for (const keyRef of ['vault://highered/column-keys/student-records', 'vault://demo/at-rest/money', 'vault://college/keys/records-2026-rotation-b']) {
    assert.equal(keyRefProblem(keyRef), null, keyRef)
    assert.ok(KEY_REFERENCE.test(keyRef))
  }
  assert.match(keyRefProblem('env:COLUMN_KEY'), /vault:\/\//)
})

test('deterministic encryption only for a declared lookup; keys only masked; mask rules fit the type; protection shape is checked', () => {
  const codesFor = (protection, type = 'string') => protectionProblems({ name: 'x', type, protection }, 'x').map((e) => e.code)
  assert.ok(codesFor({ kind: 'encrypt', keyRef: KEY, algorithm: 'AES-256-SIV', deterministic: true }).includes('deterministic_without_lookup'))
  assert.ok(codesFor({ kind: 'encrypt', keyRef: KEY, algorithm: 'AES-256-GCM', deterministic: true, purpose: 'lookup' }).includes('deterministic_algorithm'))
  assert.ok(codesFor({ kind: 'encrypt', keyRef: KEY, algorithm: 'AES-256-SIV' }).includes('deterministic_algorithm'))
  assert.ok(codesFor({ kind: 'encrypt', keyRef: KEY, purpose: 'lookup' }).includes('bad_purpose'))
  assert.ok(codesFor({ kind: 'encrypt', keyRef: KEY, algorithm: 'DES' }).includes('bad_algorithm'))
  assert.ok(codesFor({ kind: 'encrypt' }).includes('bad_key_ref'))
  assert.ok(codesFor({ kind: 'mask' }).includes('bad_mask'))
  assert.ok(codesFor({ kind: 'mask', mask: { rule: 'year-only' } }).includes('mask_type'))
  assert.ok(codesFor({ kind: 'mask', mask: { rule: 'range-bucket' } }, 'integer').includes('bad_mask'))
  assert.ok(codesFor({ kind: 'mask', mask: { rule: 'full', unmaskedFor: ['a', 'a'] } }).includes('bad_unmasked_for'))
  assert.ok(codesFor({ kind: 'mask', keyRef: KEY, mask: { rule: 'full' } }).includes('bad_protection'))
  assert.ok(codesFor({ kind: 'secret' }).includes('bad_protection'))
  assert.deepEqual(codesFor({ kind: 'encrypt', keyRef: KEY, algorithm: 'AES-256-SIV', deterministic: true, purpose: 'lookup' }), [])
  const keyed = securedDictionary()
  keyed.entities[0].attributes[0].protection = { kind: 'encrypt', keyRef: KEY }
  assert.ok(securityCodes(keyed).includes('key_protected'))
  for (const rule of MASK_RULES) assert.ok(MASK_RULE_TYPES[rule].length > 0)
})

test('mask rules are pure and never reveal more than the rule allows', () => {
  const secret = 'S1234567890'
  assert.equal(applyMask('full', secret), MASKED)
  assert.equal(applyMask('full', 12345), MASKED)
  assert.equal(applyMask('last-four', secret), `${MASKED}7890`)
  for (const short of ['1234', '12345', 'abcdefg']) assert.equal(applyMask('last-four', short), MASKED, 'a short value reveals nothing')
  assert.equal(LAST_FOUR_MIN_LENGTH, 8)
  assert.equal(applyMask('last-four', 12345678), MASKED)
  assert.equal(applyMask('first-initial', 'ada lovelace'), 'A.')
  assert.equal(applyMask('first-initial', '  Émile'), 'É.')
  assert.equal(applyMask('first-initial', '42 Main'), MASKED)
  assert.equal(applyMask('partial-email', 'ada.lovelace@pitt.edu'), `a${MASKED}@pitt.edu`)
  assert.equal(applyMask('partial-email', 'not-an-email'), MASKED)
  assert.equal(applyMask('year-only', '2004-03-17'), '2004')
  assert.equal(applyMask('year-only', '2004-03-17T10:00:00-05:00'), '2004')
  assert.equal(applyMask('year-only', 'March 2004'), MASKED)
  assert.equal(applyMask('range-bucket', 1234, { size: 1000 }), '1000 to 2000')
  assert.equal(applyMask('range-bucket', { minor: 1234567, currency: 'USD' }, { size: 100000 }), '1200000 to 1300000 USD minor units')
  assert.equal(applyMask('range-bucket', 1234), MASKED, 'no bucket size reveals nothing')
  assert.equal(applyMask('range-bucket', 'lots', { size: 10 }), MASKED)
  assert.equal(applyMask('full', null), null)
  assert.throws(() => applyMask('reverse', secret), /Unknown mask rule/)
  // No rule's output contains the whole value or more than its allowance of it.
  for (const rule of MASK_RULES) {
    const out = applyMask(rule, secret, { size: 10 })
    assert.ok(!String(out).includes(secret), rule)
    assert.ok(String(out).replaceAll('*', '').length <= 4 || rule === 'range-bucket', rule)
  }
  const input = { minor: 5, currency: 'USD' }
  applyMask('range-bucket', input, { size: 10 })
  assert.deepEqual(input, { minor: 5, currency: 'USD' }, 'the value is not changed')
})

test('displayValue shows a value only to the unmask roles, masks it for everyone else and never shows a hash', () => {
  const attributes = Object.fromEntries(award().attributes.map((a) => [a.name, a]))
  assert.equal(displayValue(attributes.award_id, 'AWD-2026-000123', ['student']), `${MASKED}0123`)
  assert.equal(displayValue(attributes.award_id, 'AWD-2026-000123', ['financial_aid_reviewer']), 'AWD-2026-000123')
  assert.equal(displayValue(attributes.amount, { minor: 250000, currency: 'USD' }, ['registrar']), '200000 to 300000 USD minor units')
  assert.equal(displayValue(attributes.ssn_lookup, 'digest', ROLES), MASKED)
  assert.equal(displayValue(attributes.tax_id, '123-45-6789', ['registrar']), MASKED, 'an encrypted value with no mask is fully masked')
  assert.equal(displayValue({ name: 'open', type: 'string' }, 'value', []), 'value')
})

test('weakening a protection is breaking and a descendant may not do it; strengthening is additive', () => {
  const mask = { kind: 'mask', mask: { rule: 'full', unmaskedFor: ['registrar'] } }
  const encrypt = { kind: 'encrypt', keyRef: KEY, mask: { rule: 'full', unmaskedFor: ['registrar'] } }
  assert.equal(classifyProtectionChange(encrypt, mask).level, 'breaking')
  assert.equal(classifyProtectionChange(mask, undefined).level, 'breaking')
  assert.match(classifyProtectionChange(mask, undefined).reasons[0].message, /data owner approves/)
  assert.equal(classifyProtectionChange(mask, { ...mask, mask: { ...mask.mask, unmaskedFor: ['registrar', 'advisor'] } }).reasons[0].code, 'unmask_widened')
  assert.equal(classifyProtectionChange(mask, { ...mask, mask: { rule: 'last-four', unmaskedFor: ['registrar'] } }).reasons[0].code, 'mask_weakened')
  assert.equal(classifyProtectionChange(mask, encrypt).level, 'additive')
  assert.equal(classifyProtectionChange(mask, { ...mask, mask: { rule: 'full', unmaskedFor: [] } }).reasons[0].code, 'unmask_narrowed')
  assert.equal(classifyProtectionChange(mask, structuredClone(mask)).level, 'none')

  const before = securedDictionary().entities[0]
  const after = structuredClone(before)
  after.attributes.find((a) => a.name === 'amount').protection = { kind: 'mask', mask: { rule: 'full' } }
  const change = classifyChange(before, after)
  assert.equal(change.level, 'breaking')
  assert.ok(change.reasons.some((r) => r.code === 'protection_weakened' && r.path === 'award.amount'))
  const atRest = structuredClone(before)
  atRest.security = { encryptionAtRest: { required: false } }
  assert.ok(classifyChange(before, atRest).reasons.some((r) => r.code === 'at_rest_removed' && r.level === 'breaking'))
  const stronger = structuredClone(before)
  stronger.attributes.find((a) => a.name === 'awarded_on').protection = { kind: 'encrypt', keyRef: KEY, mask: { rule: 'year-only' } }
  assert.equal(classifyChange(before, stronger).level, 'additive')

  assert.ok(checkTightening({ ...attr('x', 'string'), protection: encrypt }, { name: 'x', tightens: true, protection: mask }).some((v) => v.code === 'protection_weakened'))
  assert.deepEqual(checkTightening({ ...attr('x', 'string'), protection: mask }, { name: 'x', tightens: true, protection: encrypt }), [])
  const dictionary = securedDictionary()
  dictionary.entities.push({ id: 'x_demo_award', kind: 'descendant', extends: 'award', module: 'student-aid', workspace: 'money', title: 'College award', description: 'A college award.', status: 'approved', version: 1,
    security: { encryptionAtRest: { required: false } }, attributes: [{ name: 'amount', tightens: true, protection: { kind: 'mask', mask: { rule: 'full' } } }] })
  const codes = validateDictionary(dictionary, { roles: ROLES }).errors.map((e) => e.code)
  assert.ok(codes.includes('protection_weakened'))
  assert.ok(codes.includes('at_rest_dropped'))
})

test('encrypted and hashed columns store bytes; a declared column type that cannot hold ciphertext is refused', () => {
  const storage = resolveStorage(securedDictionary(), 'award')
  assert.deepEqual(storage.problems, [])
  const types = Object.fromEntries(storage.relational.columns.map((c) => [c.column, [c.sqlType, c.protection ?? 'none']]))
  assert.deepEqual(types.amount, ['bytea', 'encrypt'])
  assert.deepEqual(types.ssn_lookup, ['bytea', 'hash'])
  assert.deepEqual(types.award_id, ['text', 'mask'])
  assert.match(postgresDdl(storage.relational), /"amount" bytea NOT NULL/)
  assert.equal(sqlTypeFits('money', 'bytea', { kind: 'encrypt' }), true)
  assert.equal(sqlTypeFits('money', 'numeric(19,4)', { kind: 'encrypt' }), false)
  const declared = securedDictionary({ storage: { relational: { columns: [{ attribute: 'amount', sqlType: 'numeric(19,4)' }] } } })
  const refused = resolveStorage(declared, 'award')
  assert.ok(refused.problems.some((p) => p.code === 'relational_type' && /bytea/.test(p.message)))
})

// ---- free-text masking rules derived from personal-data attributes (step 7.10.48) ---------------------------------------

test('a college\'s personal-data pattern attribute yields a free-text masking rule with no code change', () => {
  const dictionary = fixture()
  dictionary.extensions[0].attributes[0] = personal('x_demo_permit', 'string', { cardinality: 'optional', pattern: '^PRM-\\d{5}$' })
  const { rules, problems } = maskingRulesFromDictionary(dictionary)
  assert.deepEqual(problems, [])
  const found = rules.filter((rule) => rule.source === 'PRM-\\d{5}')
  assert.equal(found.length, 1, 'the same pattern held by several entities is one rule')
  assert.equal(found[0].placeholder, '[id]')
  assert.ok(found.every((rule) => !/PRM-/.test(rule.description)), 'a rule names the attribute, never a value')
})

test('only personal-data string attributes with a safe pattern make a rule', () => {
  const attributes = [
    personal('badge', 'string', { pattern: '^B\\d{6}$' }),
    attr('room_code', 'string', { pattern: '^R\\d{4}$' }),
    personal('no_pattern', 'string'),
    personal('birth_year', 'integer'),
    personal('nested', 'string', { pattern: '^(a+)+$' }),
    personal('broken', 'string', { pattern: '^(' }),
    personal('code', 'string', { pattern: '^[A-Z]{2}$' }),
  ]
  const { rules, problems } = maskingRulesFromAttributes(attributes, { exempt: { code: 'two capital letters would mask ordinary words' } })
  assert.deepEqual(rules.map((rule) => rule.id), ['attribute:badge'])
  assert.deepEqual(problems.map((item) => [item.path, item.reason]), [['nested', 'unsafe_or_empty_pattern'], ['broken', 'invalid_pattern']])
})

// ---- every personal-data attribute needs a protection (guardrail G-038, step 7.10.52) ------------------------------------

test('by default only sensitive and restricted personal data need a protection; allPersonalData holds identity-class data to it too', () => {
  const dictionary = fixture()
  const plain = validateDictionary(dictionary)
  assert.equal(plain.errors.some((item) => item.code === 'unprotected'), false, 'the long-standing rule leaves identity-class personal data alone')
  const strict = validateDictionary(dictionary, { allPersonalData: true })
  const unprotected = strict.errors.filter((item) => item.code === 'unprotected')
  assert.ok(unprotected.length > 0, 'an identity-class personal attribute with no protection is refused')
  assert.ok(unprotected.some((item) => /first_name|person_id|email/.test(item.path)), unprotected.map((item) => item.path).join(', '))
})

test('a personal-data attribute with a mask, an encryption or a hash passes the strict rule, and a non-personal one is never held to it', () => {
  const protect = (attribute) => (attribute.personalData === true && (!attribute.protection || attribute.protection.kind === 'none') ? { ...attribute, protection: structuredClone(MASK_FULL) } : attribute)
  const dictionary = fixture()
  dictionary.entities = dictionary.entities.map((entity) => ({ ...entity, attributes: (entity.attributes || []).map(protect) }))
  dictionary.extensions = (dictionary.extensions || []).map((extension) => ({ ...extension, attributes: (extension.attributes || []).map(protect) }))
  const strict = validateDictionary(dictionary, { allPersonalData: true })
  assert.deepEqual(strict.errors.filter((item) => item.code === 'unprotected'), [])
  const section = fixture().entities.find((entity) => entity.id === 'section')
  assert.equal(section.attributes.some((attribute) => attribute.personalData === true), false, 'the public entity has no personal data and needs nothing')
})

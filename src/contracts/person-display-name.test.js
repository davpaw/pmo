import test from 'node:test'
import assert from 'node:assert/strict'
import { generatePersonProfileFixtures } from '@highered/synthetic-data'
import { NAME_USE_RULES, mayView, VIEWER_KINDS } from './person-profile.js'
import {
  PERSON_DISPLAY_NAME_VERSION,
  DISPLAY_NAME_CONTEXTS,
  DisplayNameError,
  resolveDisplayName,
  searchableNames,
  nameMatches,
  validateDisplayNameResolver,
} from './person-display-name.js'

const profileWith = (visibility) => ({
  personId: 'SYN-TEST-00001',
  names: {
    legal: { full: 'Zoë Legal', given: 'Zoë', family: 'Legal' },
    former: [{ full: 'Zoë Previous', until: '2019-05-01' }],
    chosen: { state: 'provided', value: '秘密 Chosen' },
    pronunciation: { text: 'ZOH-ee' },
  },
  pronouns: { state: 'provided', value: { kind: 'listed', sets: ['they-them'] } },
  visibility,
})

const WIDE_OPEN = { chosenName: 'everyone', pronouns: 'everyone', pronunciation: 'everyone', shareWithProxy: true }
const PRIVATE = { chosenName: 'only-me', pronouns: 'only-me', pronunciation: 'only-me', shareWithProxy: false }

test('the version is tagged and the resolver knows exactly the name-use rule surfaces', () => {
  assert.match(PERSON_DISPLAY_NAME_VERSION, /^\d{4}-\d{2}-\d{2}\.person-display-name\.v\d+$/)
  assert.deepEqual([...DISPLAY_NAME_CONTEXTS].sort(), Object.keys(NAME_USE_RULES).sort())
})

test('the resolver honours every name-use rule (legal documents, chosen-name surfaces, pronoun exposure)', () => {
  assert.deepEqual(validateDisplayNameResolver(), [])
})

test('legal documents always use the legal name and never carry pronouns, whatever the person shows', () => {
  for (const context of ['transcript', 'diploma', 'federal-aid', 'tax-form', 'immigration']) {
    const resolved = resolveDisplayName({ profile: profileWith(WIDE_OPEN), context })
    assert.equal(resolved.nameKind, 'legal', context)
    assert.equal(resolved.displayName, 'Zoë Legal', context)
    assert.equal(resolved.pronouns, undefined, context)
    assert.equal(resolved.pronunciation, undefined, context)
  }
})

test('email addresses the person by their chosen name and never assumes a gender', () => {
  const resolved = resolveDisplayName({ profile: profileWith(PRIVATE), context: 'email' })
  // audience is `self`: the person always sees their own chosen name, even when it is otherwise private.
  assert.equal(resolved.nameKind, 'chosen')
  assert.equal(resolved.displayName, '秘密 Chosen')
  assert.equal(resolved.pronouns, undefined, 'email does not show pronouns')
})

test('every surface and audience: the chosen name and pronouns appear only where visibility reaches the viewer', () => {
  const chosenSurfaces = DISPLAY_NAME_CONTEXTS.filter((context) => !NAME_USE_RULES[context].legalOnly)
  for (const context of chosenSurfaces) {
    const rule = NAME_USE_RULES[context]
    for (const viewer of VIEWER_KINDS) {
      for (const visibility of [WIDE_OPEN, PRIVATE, { chosenName: 'staff-with-need', pronouns: 'staff-with-need', shareWithProxy: false }]) {
        const resolved = resolveDisplayName({ profile: profileWith(visibility), context, viewer })
        const chosenAllowed = mayView({ viewer, visibility: visibility.chosenName, shareWithProxy: visibility.shareWithProxy }) && true
        assert.equal(resolved.nameKind, chosenAllowed ? 'chosen' : 'legal', `${context}/${viewer}/${visibility.chosenName}`)
        const pronounsAllowed = rule.showsPronouns && mayView({ viewer, visibility: visibility.pronouns, shareWithProxy: visibility.shareWithProxy })
        assert.equal(Boolean(resolved.pronouns), Boolean(pronounsAllowed), `pronouns ${context}/${viewer}/${visibility.pronouns}`)
      }
    }
  }
})

test('the surface audience is the default viewer: the ID card and directory need the widest visibility', () => {
  assert.equal(resolveDisplayName({ profile: profileWith(WIDE_OPEN), context: 'id-card' }).nameKind, 'chosen')
  assert.equal(resolveDisplayName({ profile: profileWith({ chosenName: 'staff-with-need' }), context: 'id-card' }).nameKind, 'legal')
  assert.equal(resolveDisplayName({ profile: profileWith(WIDE_OPEN), context: 'directory' }).nameKind, 'chosen')
})

test('a proxy sees the legal name until the person turns on sharing, and then the chosen name and pronouns', () => {
  assert.equal(resolveDisplayName({ profile: profileWith({ ...PRIVATE, chosenName: 'everyone' }), context: 'proxy-portal' }).nameKind, 'legal')
  const shared = resolveDisplayName({ profile: profileWith({ chosenName: 'everyone', pronouns: 'everyone', shareWithProxy: true }), context: 'proxy-portal' })
  assert.equal(shared.nameKind, 'chosen')
  assert.ok(shared.pronouns)
})

test('search finds a person by legal, former and chosen name for a staff member who may see all three', () => {
  const profile = profileWith({ chosenName: 'staff-with-need', shareWithProxy: false })
  assert.deepEqual(searchableNames({ profile, viewer: 'staff-with-need' }), ['Zoë Legal', 'Zoë Previous', '秘密 Chosen'])
  assert.ok(nameMatches({ profile, query: 'previous', viewer: 'staff-with-need' }))
  assert.ok(nameMatches({ profile, query: '秘密', viewer: 'staff-with-need' }))
  assert.ok(nameMatches({ profile, query: 'zoë legal', viewer: 'staff-with-need' }))
})

test('search does not expose a former or a private chosen name to a viewer who may not see them', () => {
  const profile = profileWith({ chosenName: 'staff-with-need', shareWithProxy: false })
  assert.deepEqual(searchableNames({ profile, viewer: 'campus' }), ['Zoë Legal'])
  assert.equal(nameMatches({ profile, query: 'previous', viewer: 'campus' }), false)
  assert.equal(nameMatches({ profile, query: '秘密', viewer: 'campus' }), false)
  assert.equal(nameMatches({ profile, query: '', viewer: 'staff-with-need' }), false)
})

test('the resolver refuses an unknown surface, an unknown viewer and a profile with no legal name', () => {
  assert.throws(() => resolveDisplayName({ profile: profileWith(WIDE_OPEN), context: 'not-a-surface' }), (error) => error instanceof DisplayNameError && error.code === 'UNKNOWN_CONTEXT')
  assert.throws(() => resolveDisplayName({ profile: profileWith(WIDE_OPEN), context: 'advising', viewer: 'stranger' }), (error) => error.code === 'UNKNOWN_VIEWER')
  assert.throws(() => resolveDisplayName({ profile: { names: { legal: {} } }, context: 'advising' }), (error) => error.code === 'NO_LEGAL_NAME')
})

test('the resolver names the deterministic synthetic people from the fixtures', () => {
  const fixtures = generatePersonProfileFixtures({ counts: { student: 24, staff: 0, applicant: 0, proxy: 0 } })
  assert.ok(fixtures.length >= 24)
  for (const { profile } of fixtures) {
    // A transcript is a legal document for every person, no matter what they chose.
    const official = resolveDisplayName({ profile, context: 'transcript' })
    assert.equal(official.nameKind, 'legal')
    assert.equal(official.displayName, profile.names.legal.full)
    assert.equal(official.pronouns, undefined)

    // Advising shows the chosen name exactly when the person set one and let a staff member with a need see it.
    const advising = resolveDisplayName({ profile, context: 'advising', viewer: 'staff-with-need' })
    const chosenToStaff = profile.names.chosen?.state === 'provided' && mayView({ viewer: 'staff-with-need', visibility: profile.visibility?.chosenName, shareWithProxy: profile.visibility?.shareWithProxy })
    assert.equal(advising.nameKind, chosenToStaff ? 'chosen' : 'legal', profile.personId)
  }
  // At least one synthetic student keeps a chosen name, so the chosen-name path is actually exercised.
  assert.ok(fixtures.some(({ profile }) => profile.names.chosen?.state === 'provided'))
})

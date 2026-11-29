import { createRandom, pad } from './prng.js'
import { validatePersonProfile } from '../../../src/contracts/person-profile.js'

const DEFAULT_SEED = 2026

const NAME_PARTS = [
  ['Aaliyah', 'Abara'], ['Sofía', 'Fernández'], ['Nguyễn An', null], ['Aiko', 'Tanaka'],
  ['Māia', 'de la Cruz'], ['Renée', 'D’Aubray'], ['李明', null], ['Amara-Jo', 'O’Neill'],
  ['Søren', 'van der Meer'], ['Noé', 'Müller'], ['Björk', 'Sørensen'], ['Mina', 'Al-Hassan'],
  ['Joaquin', 'da Silva'], ['Zuri', 'Adeyemi'], ['Kōji', 'Nakamura'], ['Leonie', 'Bianchi'],
  ['Amina', 'Nguyễn'], ['Rhea', 'Kowalczyk'], ['Hana', 'Park'], ['Ibrahim', 'Diallo'],
  ['Ximena', 'López'], ['Tariq', 'Haddad'], ['Ming', 'Xu'], ['Grace', 'Bennett'],
]

const CHOSEN_NAMES = ['Ari', 'Luna', 'Milo', 'Noor', 'Sage', 'Jules', 'Em', 'Rae', 'Nico', 'Zuri']
const LANGUAGES = ['en', 'es', 'fr', 'ar', 'zh-Hans', 'hi', 'am', 'pt', 'ko', 'ja']
const PRONOUN_SETS = ['she-her', 'he-him', 'they-them']
const GENDER_IDENTITIES = ['woman', 'man', 'non-binary', 'another']
const RACES = ['american-indian-alaska-native', 'asian', 'black-african-american', 'native-hawaiian-pacific-islander', 'white']
const ADULT_AGES = ['18-24', '25-34', '35-49', '50-plus']
const YOUNG_PERSON_AGES = ['under-18', '18-24', '25-34']
const RELATIONSHIPS = ['parent', 'guardian', 'spouse-partner', 'sibling', 'friend', 'other']
const KINDS = ['staff', 'student', 'applicant', 'proxy']
const EMAIL_DOMAINS = Object.freeze({ staff: 'staff.example.org', student: 'students.example.org', applicant: 'applicants.example.org', proxy: 'proxies.example.org' })

/** Documented population rates used by the seeded fixture generator. */
export const PERSON_PROFILE_RATES = Object.freeze({
  formerName: 0.08,
  chosenName: 0.22,
  pronounsProvided: 0.62,
  pronounsFreeText: 0.08,
  pronounsNameOnly: 0.06,
  preferredLanguage: 0.78,
  alternateEmail: 0.12,
  phone: 0.72,
  address: 0.64,
  emergencyContact: 0.58,
  raceProvided: 0.82,
  genderIdentityProvided: 0.35,
})

const valueState = (random, value, { provided = 0.78, declined = 0.05, unknown = 0.05 } = {}) => {
  const roll = random.next()
  if (roll < provided) return { state: 'provided', value }
  if (roll < provided + declined) return { state: 'declined' }
  if (roll < provided + declined + unknown) return { state: 'unknown' }
  return { state: 'not-asked' }
}

const optionalState = (random, value, providedRate) => valueState(random, value, {
  provided: providedRate,
  declined: 0.025,
  unknown: 0.025,
})

const nameFor = (random, serial) => {
  const [given, family] = NAME_PARTS[random.int(0, NAME_PARTS.length - 1)]
  const singleName = serial === 0 || (serial > 0 && serial % 83 === 0)
  const longName = serial === 1 || (serial > 1 && serial % 97 === 1)
  const parts = longName
    ? ['Amina María José-Leonie', 'de la Cruz O’Neill van der Meer']
    : singleName ? [given, null] : [given, family]
  const [first, last] = parts
  const familyNameFirst = Boolean(last) && random.chance(0.18)
  const full = !last ? first : familyNameFirst ? `${last}, ${first}` : `${first} ${last}`
  return {
    legal: {
      full,
      given: first,
      ...(last ? { family: last } : {}),
    },
    familyNameFirst,
  }
}

const formerNamesFor = (random, legal) => {
  if (!random.chance(PERSON_PROFILE_RATES.formerName)) return undefined
  const replacement = NAME_PARTS[random.int(0, NAME_PARTS.length - 1)]
  const oldName = legal.family ? `${replacement[0]} ${replacement[1]}` : replacement[0]
  return [{ full: oldName, until: '2021-06-30' }]
}

const pronounsFor = (random) => {
  const roll = random.next()
  if (roll < PERSON_PROFILE_RATES.pronounsProvided) {
    const listedRate = PERSON_PROFILE_RATES.pronounsProvided - PERSON_PROFILE_RATES.pronounsFreeText - PERSON_PROFILE_RATES.pronounsNameOnly
    if (roll < listedRate) return { state: 'provided', value: { kind: 'listed', sets: [random.pick(PRONOUN_SETS)] } }
    if (roll < listedRate + PERSON_PROFILE_RATES.pronounsFreeText) {
      return { state: 'provided', value: { kind: 'free-text', text: random.pick(['xe/xem', 'she/they', 'they/she', 'fae/faer']) } }
    }
    return { state: 'provided', value: { kind: 'name-only' } }
  }
  if (roll < 0.67) return { state: 'declined' }
  if (roll < 0.72) return { state: 'unknown' }
  return { state: 'not-asked' }
}

const phoneFor = (random, serial) => ({
  type: random.pick(['mobile', 'home', 'work']),
  number: `+1 (202) 555-01${String(serial % 100).padStart(2, '0')}`,
  effectiveFrom: '2024-01-01',
})

const addressFor = (random, serial) => ({
  type: random.pick(['mailing', 'permanent', 'term']),
  lines: [`${100 + serial} Fictional ${random.pick(['Way', 'Street', 'Road', 'Lane'])}`],
  locality: random.pick(['Example City', 'Sampleton', 'Fictional Bay', 'Demo Falls']),
  region: 'EX',
  postalCode: String(10000 + (serial % 89999)),
  country: 'US',
  effectiveFrom: '2024-01-01',
})

const demographicValues = (random, kind) => {
  const races = random.chance(0.2) ? random.sample(RACES, 2) : [random.pick(RACES)]
  const genderCode = random.pick(GENDER_IDENTITIES)
  const ageBand = random.pick(kind === 'staff' || kind === 'proxy' ? ADULT_AGES : kind === 'student' ? ADULT_AGES : YOUNG_PERSON_AGES)
  const ageOfMajority = ageBand !== 'under-18'
  return {
    sexRecorded: valueState(random, random.pick(['female', 'male', 'not-specified']), { provided: 0.88, declined: 0, unknown: 0.04 }),
    genderIdentity: optionalState(random,
      genderCode === 'another' ? { code: 'another', text: random.pick(['agender', 'genderqueer', 'two-spirit']) } : genderCode,
      PERSON_PROFILE_RATES.genderIdentityProvided),
    hispanicLatino: valueState(random, random.chance(0.2), { provided: 0.76, declined: 0.08, unknown: 0.06 }),
    races: optionalState(random, races, PERSON_PROFILE_RATES.raceProvided),
    citizenship: valueState(random, random.pick(['us-citizen-or-national', 'permanent-resident', 'nonresident', 'other']), { provided: 0.9, declined: 0, unknown: 0.04 }),
    residency: valueState(random, random.pick(['in_state', 'out_of_state', 'not-determined']), { provided: 0.9, declined: 0, unknown: 0.04 }),
    veteranStatus: valueState(random, random.pick(['veteran', 'service-member', 'military-dependent', 'none']), { provided: 0.75, declined: 0.08, unknown: 0.06 }),
    firstGeneration: valueState(random, random.chance(0.32), { provided: 0.62, declined: 0.12, unknown: 0.08 }),
    ageBand: valueState(random, ageBand, { provided: 0.92, declined: 0, unknown: 0.04 }),
    ageOfMajority: valueState(random, ageOfMajority, { provided: 0.92, declined: 0, unknown: 0.04 }),
  }
}

const makeProfile = (kind, index, serial, random) => {
  const { legal, familyNameFirst } = nameFor(random, serial)
  const profileId = `SYN-${kind.toUpperCase()}-${pad(index + 1, 5)}`
  const email = `${kind}-${pad(index + 1, 5)}@${EMAIL_DOMAINS[kind]}`
  const chosen = valueState(random, random.pick(CHOSEN_NAMES), {
    provided: PERSON_PROFILE_RATES.chosenName,
    declined: 0.025,
    unknown: 0.025,
  })
  const contacts = {}
  if (random.chance(PERSON_PROFILE_RATES.phone)) contacts.phones = [phoneFor(random, serial)]
  if (random.chance(PERSON_PROFILE_RATES.address)) contacts.addresses = [addressFor(random, serial)]
  contacts.alternateEmail = optionalState(random, email, PERSON_PROFILE_RATES.alternateEmail)
  contacts.preferredLanguage = optionalState(random, random.pick(LANGUAGES), PERSON_PROFILE_RATES.preferredLanguage)
  contacts.preferredChannel = valueState(random, random.pick(['email', 'sms', 'phone', 'mail', 'in-app']), { provided: 0.68, declined: 0.08, unknown: 0.04 })

  const former = formerNamesFor(random, legal)
  const profile = {
    personId: profileId,
    names: {
      legal,
      ...(former ? { former } : {}),
      chosen,
    },
    pronouns: pronounsFor(random),
    visibility: {
      chosenName: chosen.state === 'provided' ? random.pick(['only-me', 'staff-with-need', 'instructors-of-my-courses', 'everyone']) : 'only-me',
      pronouns: 'only-me',
      shareWithProxy: false,
    },
    contact: contacts,
    demographics: demographicValues(random, kind),
    identifiers: [{ system: kind === 'staff' ? 'hr' : kind === 'applicant' || kind === 'proxy' ? 'state' : 'sis', value: `${kind.toUpperCase()}-${pad(index + 1, 5)}` }],
  }

  if (random.chance(PERSON_PROFILE_RATES.emergencyContact)) {
    profile.emergencyContacts = [{
      name: `${random.pick(NAME_PARTS)[0]} ${random.pick(NAME_PARTS)[1] || ''}`.trim(),
      relationship: random.pick(RELATIONSHIPS),
      phone: `+1 (202) 555-01${String((serial + 37) % 100).padStart(2, '0')}`,
      email: `emergency-${pad(index + 1, 5)}@contacts.example.org`,
      consentedOn: '2026-01-15',
    }]
  }

  return { kind, synthetic: true, profile, email, familyNameFirst }
}

/**
 * Create deterministic, explicitly synthetic person-profile fixtures for every people-data role.
 * All contact domains use example.org and all telephone numbers use a reserved fictional range.
 * @param {{ seed?: number|string, counts?: Partial<Record<'staff'|'student'|'applicant'|'proxy', number>> }} [options]
 * @returns {{ kind: string, synthetic: true, profile: object, email: string, familyNameFirst: boolean }[]}
 */
export const generatePersonProfileFixtures = ({ seed = DEFAULT_SEED, counts = {} } = {}) => {
  for (const [kind, count] of Object.entries(counts)) {
    if (!KINDS.includes(kind)) throw new TypeError(`Unknown synthetic person kind: ${kind}`)
    if (!Number.isSafeInteger(count) || count < 0 || count > 10000) throw new RangeError(`${kind} fixture count must be an integer from 0 to 10000`)
  }
  const random = createRandom(seed)
  let serial = 0
  const fixtures = KINDS.flatMap((kind) => Array.from({ length: counts[kind] ?? (kind === 'student' ? 24 : kind === 'staff' ? 12 : kind === 'applicant' ? 12 : 8) }, (_, index) => {
    const fixture = makeProfile(kind, index, serial, random)
    serial += 1
    return fixture
  }))
  for (const fixture of fixtures) {
    const result = validatePersonProfile(fixture.profile)
    if (!result.ok) throw new Error(`Invalid generated ${fixture.kind} profile: ${result.errors.map(({ path, code }) => `${path} (${code})`).join(', ')}`)
  }
  return fixtures
}

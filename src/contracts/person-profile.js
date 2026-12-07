/**
 * Person profile contract (step 7.9.1). One agreed shape for what the platform holds about a person's names,
 * pronouns, contact details, demographics and identifiers, whether the person is a student, an applicant, staff or a
 * proxy. Defined before any storage or screen (G-001); the profile store and self-service are step 7.9.2, the
 * display-name resolver is 7.9.3, the loaders are 7.9.4, and sensitive-field policy is 7.9.5.
 *
 * Rules the contract fixes:
 *  - A name is held as written. The platform never splits, reorders or "fixes" a name: `legal.full` is the name as the
 *    source gave it, and the optional parts are held only for forms that ask for them. A person with one name is valid,
 *    and so are accents, other scripts, apostrophes, hyphens and a name of any length up to the limits below.
 *  - Every optional value has a state: provided, declined, unknown or not-asked. "Declined" (the person chose not to
 *    say) and "not provided" (nobody has asked or the source did not know) are different and are never merged.
 *  - Each field has one authority. The person owns chosen name, pronouns, pronunciation and visibility; the institution
 *    (registrar for students, HR for staff) owns the legal name; a source system owns recorded demographics. A write by
 *    anyone else is refused, and an import never overwrites a person-owned value (see `writeDecision`).
 *  - Chosen name and pronouns are shown only where the person's visibility allows. The default is the most private
 *    option, and a proxy sees them only if the person turns that on. A legal document always uses the legal name.
 *  - Date of birth, social security, tax and passport numbers, and sexual orientation are not fields. The platform holds
 *    an age band and an age-of-majority flag from the source instead, and demographic values are reporting-only.
 *  - Every field carries the entity design standard's metadata (label, description, classification, personal-data
 *    flag, authority, retention), and no person field is ever classified public, so none reaches a model without a policy.
 *
 * This file holds no behaviour beyond pure validation and the pure write and visibility rules.
 */
import { validateEntityDesign } from './entity-design.js'
import { validateRegistry } from './vocabularies.js'

export const PERSON_PROFILE_VERSION = '2026-11-08.person-profile.v1'

/** The state of an optional value. `value` exists only when the state is `provided`. */
export const VALUE_STATES = Object.freeze({
  provided: 'The person or the source gave a value.',
  declined: 'The person chose not to say. Asked, and the answer is "prefer not to say".',
  unknown: 'Asked of a source that did not know, or the person said they do not know.',
  'not-asked': 'Nobody has asked yet. Different from declined: it can still be asked.',
})

/** Who sees a person-owned display value, most private first. Each level includes every level before it. */
export const VISIBILITY_LEVELS = Object.freeze(['only-me', 'staff-with-need', 'instructors-of-my-courses', 'everyone'])
/** Used until the person chooses. The most private option; the screen that sets a value asks before widening it. */
export const DEFAULT_VISIBILITY = 'only-me'
/** Who is looking. `proxy` is a parent, guardian or sponsor the person has authorised (see proxy-identity.js). */
export const VIEWER_KINDS = Object.freeze(['self', 'staff-with-need', 'instructor-of-my-courses', 'campus', 'proxy'])
const VIEWER_REACH = Object.freeze({ self: 0, 'staff-with-need': 1, 'instructor-of-my-courses': 2, campus: 3 })

/** Who may write a field. */
export const WRITER_KINDS = Object.freeze(['person', 'registrar', 'hr', 'import', 'staff', 'admin', 'proxy', 'agent'])
export const AUTHORITIES = Object.freeze({
  person: 'Only the person sets or changes it. An import, a registrar edit or an administrator never does.',
  institution: 'The institution\'s record: the registrar for a student, applicant or proxy, the HR office for staff. The person asks for a correction, which is a proposal.',
  'source-system': 'The system of record supplies it (the SIS, for recorded demographics). The person asks for a correction through the registrar.',
  'person-over-source': 'A source may supply a value until the person sets their own; after that the person\'s value wins and a load skips it.',
})
/** The office that owns an `institution` field, by the role the person holds. */
export const INSTITUTION_OWNERS = Object.freeze({ student: 'registrar', applicant: 'admissions', staff: 'hr-office', proxy: 'registrar' })

/** What a field may be used for. */
export const FIELD_USES = Object.freeze({
  display: 'Shown to people who are allowed to see it, as visibility says.',
  'legal-document': 'Printed on a record the institution is bound to issue (transcript, diploma, aid and tax forms, immigration documents).',
  communication: 'Used to reach the person: a message address, a language or a channel.',
  matching: 'Used to match a signed-in or loaded person to a record; never shown.',
  safety: 'Used to reach someone on the person\'s behalf in an emergency, by roles a policy names, with every read audited.',
  'reporting-only': 'Counted in reports with small-cell suppression and an approved purpose. Never shown for a person, never used to select who gets outreach or a decision.',
})
/** `never`: no model may be given it. `consent-only`: a model may be given it only with the person's consent (policy in step 7.9.5). */
export const MODEL_USES = Object.freeze(['never', 'consent-only'])

/** Date of birth and the numbers that identify a person to other systems are not held. */
export const NOT_HELD = Object.freeze({
  dateOfBirth: 'Not held. The source supplies an age band and an age-of-majority flag; a college that needs the date adds it through a later decision.',
  birthDate: 'Not held; see dateOfBirth.',
  dob: 'Not held; see dateOfBirth.',
  socialSecurityNumber: 'Not held. A tax or social security number never enters the platform.',
  ssn: 'Not held; see socialSecurityNumber.',
  taxIdentifier: 'Not held; see socialSecurityNumber.',
  taxId: 'Not held; see socialSecurityNumber.',
  passportNumber: 'Not held. Immigration documents are the institution\'s paper record, not a platform field.',
  nationalId: 'Not held; see socialSecurityNumber.',
})
export const NOT_COLLECTED = Object.freeze({
  sexualOrientation: 'Not collected. The first-adoption default collects pronouns and chosen name for everyone, sex as recorded for federal reporting, and an optional self-reported gender identity, and nothing about orientation.',
  religion: 'Not collected.',
  maritalStatus: 'Not collected.',
})
/** What the platform holds in place of a date of birth. */
export const HELD_INSTEAD = Object.freeze({
  ageBand: 'The person\'s age band as the source computed it on its as-of date.',
  ageOfMajority: 'Whether the person has reached the age of majority, as the source computed it; used for FERPA rights and consent.',
})

const ALL_BANNED = Object.freeze({ ...NOT_HELD, ...NOT_COLLECTED })

// ---- code sets (registry shape from vocabularies.js) ----------------------------------------------------------------

const code = (id, label, definition, extra = {}) => Object.freeze({
  id, label, definition, deprecated: false, legacy: Object.freeze([...(extra.legacy || [])]), external: Object.freeze({ ...(extra.external || {}) }),
})
const codeSet = (id, title, definition, values, extra = {}) => Object.freeze({
  id, title, mode: extra.mode || 'closed', definition, version: 1, values: Object.freeze(values),
  source: extra.source || 'college-configurable', note: extra.note,
})
const DEFAULTS = 'Seed values are defaults, not a published standard: a college maps them to its SIS and its reporting categories in setup.'

const SETS = [
  codeSet('pronoun-set', 'Pronoun sets', 'Listed pronoun sets a person can choose. More than one may be chosen. A person can also write their own or ask that only their name is used.', [
    code('she-her', 'she/her/hers', 'She, her, hers.'),
    code('he-him', 'he/him/his', 'He, him, his.'),
    code('they-them', 'they/them/theirs', 'They, them, theirs.'),
  ], { note: `${DEFAULTS} The free-text option and "use my name only" cover everything else.` }),
  codeSet('pronoun-kind', 'Kind of pronoun choice', 'How a pronoun value was given.', [
    code('listed', 'Chosen from the list', 'One or more listed pronoun sets.'),
    code('free-text', 'Written by the person', 'Pronouns the person wrote, in their own words.'),
    code('name-only', 'Use my name only', 'Refer to the person by name and never by a pronoun.'),
  ], { source: 'contract' }),
  codeSet('name-use-context', 'Where a name is used', 'The surfaces and documents that print or show a name.', [
    code('transcript', 'Transcript', 'The official academic record.'),
    code('diploma', 'Diploma', 'The conferred credential.'),
    code('federal-aid', 'Federal aid records', 'Aid applications, awards and reporting.'),
    code('tax-form', 'Tax forms', 'Forms the institution files for the person (for example tuition statements).'),
    code('immigration', 'Immigration documents', 'Documents for visa and status reporting.'),
    code('classroom-roster', 'Class roster', 'The list an instructor sees for a course.'),
    code('lms-roster', 'LMS roster', 'The roster shared with a learning management system.'),
    code('email', 'Email and messages to the person', 'A message addressed to the person.'),
    code('advising', 'Advising', 'What an advisor sees and says.'),
    code('id-card', 'ID card', 'The printed or mobile card, which anyone may see.'),
    code('directory', 'Directory', 'The campus directory, subject to directory-information designation.'),
    code('proxy-portal', 'Proxy view', 'What a parent, guardian or sponsor the person authorised sees.'),
  ], { source: 'contract' }),
  codeSet('sex-recorded', 'Sex as recorded', 'The sex the source system records, used for federal and state reporting only.', [
    code('female', 'Female', 'Recorded as female.'),
    code('male', 'Male', 'Recorded as male.'),
    code('not-specified', 'Not specified', 'The source records no value.'),
  ], { note: `${DEFAULTS} Check against the descriptors the college's SIS exposes (Ed-Fi Data Standard 4.x) and the categories its reports use.` }),
  codeSet('gender-identity', 'Gender identity (self-reported, optional)', 'How the person describes their gender, if they choose to say.', [
    code('woman', 'Woman', 'The person describes themselves as a woman.'),
    code('man', 'Man', 'The person describes themselves as a man.'),
    code('non-binary', 'Non-binary', 'The person describes themselves as non-binary.'),
    code('another', 'Another description', 'The person described it in their own words (held with the value, not as a list entry).'),
  ], { note: `${DEFAULTS} Reporting-only; never used to choose who is contacted or decided about.` }),
  codeSet('race-category', 'Race (select all that apply)', 'The five race categories of the two-part race and ethnicity question, as the IPEDS reporting instructions publish them.', [
    code('american-indian-alaska-native', 'American Indian or Alaska Native', 'IPEDS race category.', { external: { ipeds: 'American Indian or Alaska Native' } }),
    code('asian', 'Asian', 'IPEDS race category.', { external: { ipeds: 'Asian' } }),
    code('black-african-american', 'Black or African American', 'IPEDS race category.', { external: { ipeds: 'Black or African American' } }),
    code('native-hawaiian-pacific-islander', 'Native Hawaiian or Other Pacific Islander', 'IPEDS race category.', { external: { ipeds: 'Native Hawaiian or Other Pacific Islander' } }),
    code('white', 'White', 'IPEDS race category.', { external: { ipeds: 'White' } }),
  ], { source: 'IPEDS race and ethnicity categories (as published)', note: 'Asked after the ethnicity question, and the person may select more than one.' }),
  codeSet('ipeds-reporting-category', 'IPEDS race and ethnicity reporting category', 'The nine categories a college reports, derived from the two-part question and citizenship (see ipedsCategory).', [
    code('hispanic-latino', 'Hispanic/Latino', 'IPEDS reporting category.', { external: { ipeds: 'Hispanic/Latino' } }),
    code('american-indian-alaska-native', 'American Indian or Alaska Native', 'IPEDS reporting category.', { external: { ipeds: 'American Indian or Alaska Native' } }),
    code('asian', 'Asian', 'IPEDS reporting category.', { external: { ipeds: 'Asian' } }),
    code('black-african-american', 'Black or African American', 'IPEDS reporting category.', { external: { ipeds: 'Black or African American' } }),
    code('native-hawaiian-pacific-islander', 'Native Hawaiian or Other Pacific Islander', 'IPEDS reporting category.', { external: { ipeds: 'Native Hawaiian or Other Pacific Islander' } }),
    code('white', 'White', 'IPEDS reporting category.', { external: { ipeds: 'White' } }),
    code('two-or-more-races', 'Two or more races', 'IPEDS reporting category.', { external: { ipeds: 'Two or more races' } }),
    code('race-ethnicity-unknown', 'Race and ethnicity unknown', 'IPEDS reporting category.', { external: { ipeds: 'Race and ethnicity unknown' } }),
    code('us-nonresident', 'U.S. nonresident', 'IPEDS reporting category.', { external: { ipeds: 'U.S. nonresident' } }),
  ], { source: 'IPEDS race and ethnicity categories (as published)', note: 'Derived, never entered.' }),
  codeSet('citizenship-status', 'Citizenship status', 'Citizenship for aid eligibility and reporting.', [
    code('us-citizen-or-national', 'U.S. citizen or national', 'A citizen or national of the United States.'),
    code('permanent-resident', 'Permanent resident', 'Holds the right to remain indefinitely.'),
    code('nonresident', 'Nonresident', 'Not a citizen or national and in the country on a visa or temporary basis.'),
    code('other', 'Other', 'Another status the college records.'),
  ], { note: DEFAULTS }),
  codeSet('residency-status', 'Residency for tuition', 'The residency the college assigns for tuition.', [
    code('in_state', 'In state', 'Pays the in-state rate.'),
    code('out_of_state', 'Out of state', 'Pays the out-of-state rate.'),
    code('not-determined', 'Not determined', 'No determination made yet.'),
  ], { note: `${DEFAULTS} The two ids match the aid profile.` }),
  codeSet('veteran-status', 'Veteran and military status', 'Military connection for benefits and reporting.', [
    code('veteran', 'Veteran', 'Served and has left service.'),
    code('service-member', 'Service member', 'Serving on active duty, in the reserve or in the guard.'),
    code('military-dependent', 'Military dependent', 'A spouse or child of a service member or veteran.'),
    code('none', 'None', 'No military connection.'),
  ], { note: DEFAULTS }),
  codeSet('age-band', 'Age band', 'The person\'s age band on the source\'s as-of date, held in place of a date of birth.', [
    code('under-18', 'Under 18', 'Younger than 18.'),
    code('18-24', '18 to 24', 'Aged 18 to 24.'),
    code('25-34', '25 to 34', 'Aged 25 to 34.'),
    code('35-49', '35 to 49', 'Aged 35 to 49.'),
    code('50-plus', '50 or older', 'Aged 50 or older.'),
  ], { note: DEFAULTS }),
  codeSet('phone-type', 'Phone type', 'What a phone number reaches.', [
    code('mobile', 'Mobile', 'A mobile phone, which can receive text messages.'),
    code('home', 'Home', 'A home phone.'),
    code('work', 'Work', 'A work phone.'),
  ], { note: DEFAULTS }),
  codeSet('address-type', 'Address type', 'What an address is for.', [
    code('mailing', 'Mailing', 'Where mail is sent.'),
    code('permanent', 'Permanent', 'The home address of record.'),
    code('term', 'Term', 'Where the person lives during a term.'),
  ], { note: DEFAULTS }),
  codeSet('preferred-channel', 'Preferred channel', 'How the person prefers to be reached.', [
    code('email', 'Email', 'An email message.'),
    code('sms', 'Text message', 'A text message, which needs the person\'s consent.'),
    code('phone', 'Phone call', 'A voice call, which needs the person\'s consent.'),
    code('mail', 'Postal mail', 'A letter.'),
    code('in-app', 'In the app', 'A notice in the student experience.'),
  ], { note: DEFAULTS }),
  codeSet('emergency-relationship', 'Relationship of an emergency contact', 'Who the emergency contact is to the person.', [
    code('parent', 'Parent', 'A parent.'),
    code('guardian', 'Guardian', 'A legal guardian.'),
    code('spouse-partner', 'Spouse or partner', 'A spouse or partner.'),
    code('sibling', 'Sibling', 'A brother or sister.'),
    code('friend', 'Friend', 'A friend.'),
    code('other', 'Other', 'Another person.'),
  ], { note: DEFAULTS }),
  codeSet('identifier-system', 'Identifier systems', 'The systems whose ids the platform links to one person. Never a tax or social security number.', [
    code('sis', 'Student information system', 'The id in the SIS.'),
    code('lms', 'Learning management system', 'The user id the LMS issued (with its issuer).'),
    code('state', 'State student id', 'The id a state assigns.'),
    code('hr', 'HR system', 'The id in the HR system.'),
  ], { source: 'contract', note: 'More systems are added through the identifier crosswalk in step 7.9.10.' }),
  codeSet('text-size', 'Text size', 'How large the person wants text shown in the application, as the shell\'s four steps.', [
    code('normal', 'Normal', 'The default size (100 percent).'),
    code('large', 'Large', 'One step larger (125 percent).'),
    code('larger', 'Larger', 'Two steps larger (150 percent).'),
    code('largest', 'Largest', 'The largest step (200 percent).'),
  ], { source: 'contract', note: 'The ids map one to one to the shell\'s TEXT_SIZES; a test keeps them equal.' }),
  codeSet('display-theme', 'Display theme', 'The visual theme the person chooses for the application.', [
    code('daylight', 'Daylight', 'The default light theme.'),
    code('midnight', 'Midnight', 'A dark theme.'),
    code('access', 'High contrast', 'A high-contrast theme.'),
  ], { source: 'contract', note: 'The ids are the shell\'s THEME_IDS; a test keeps them equal.' }),
  codeSet('visibility-level', 'Visibility', 'Who a person allows to see a display value, most private first.', [
    code('only-me', 'Only me', 'Only the person.'),
    code('staff-with-need', 'Staff who need it', 'The person and staff whose work needs it (advisors, the registrar).'),
    code('instructors-of-my-courses', 'My instructors', 'The above, and the instructors of the courses the person is in.'),
    code('everyone', 'Everyone on campus', 'Anyone who can see the surface.'),
  ], { source: 'contract' }),
]

/** The person code sets, in the registry shape of vocabularies.js. The main registry is not edited here. */
export const PERSON_VOCABULARIES = Object.freeze(Object.fromEntries(SETS.map((set) => [set.id, set])))
const setIds = (id) => PERSON_VOCABULARIES[id].values.map((item) => item.id)

// ---- name-use rules as data -----------------------------------------------------------------------------------------

/**
 * Which name each surface uses and who is looking. `name` is the name the surface prints when the person allows it;
 * `fallback` is what it prints otherwise (the legal name). `audience` is the least-private viewer the surface shows it
 * to, and the person's visibility must reach at least that far (`self` always may). `explicit` means the person has to
 * opt in for this surface (the ID card is seen by anyone). `subjectTo` names a policy that also applies.
 * The resolver that applies them is step 7.9.3; this table is the one source it reads.
 */
export const NAME_USE_RULES = Object.freeze({
  transcript: { name: 'legal', legalOnly: true, audience: 'campus', showsPronouns: false, reason: 'An official record is issued in the legal name.' },
  diploma: { name: 'legal', legalOnly: true, audience: 'campus', showsPronouns: false, reason: 'The conferred credential carries the legal name.' },
  'federal-aid': { name: 'legal', legalOnly: true, audience: 'staff-with-need', showsPronouns: false, reason: 'Federal records must match the legal name.' },
  'tax-form': { name: 'legal', legalOnly: true, audience: 'staff-with-need', showsPronouns: false, reason: 'Tax forms must match the name on file with the tax authority.' },
  immigration: { name: 'legal', legalOnly: true, audience: 'staff-with-need', showsPronouns: false, reason: 'Immigration records must match the passport and visa.' },
  'classroom-roster': { name: 'chosen', fallback: 'legal', audience: 'instructor-of-my-courses', showsPronouns: true, reason: 'Instructors address students in class.' },
  'lms-roster': { name: 'chosen', fallback: 'legal', audience: 'instructor-of-my-courses', showsPronouns: true, reason: 'The roster shared with an LMS is read by instructors.' },
  email: { name: 'chosen', fallback: 'legal', audience: 'self', showsPronouns: false, reason: 'A message to the person addresses them as they asked; it never assumes a gender.' },
  advising: { name: 'chosen', fallback: 'legal', audience: 'staff-with-need', showsPronouns: true, reason: 'Advisors address students.' },
  'id-card': { name: 'chosen', fallback: 'legal', audience: 'campus', explicit: true, showsPronouns: false, reason: 'Anyone may see a card, so the person opts in for it.' },
  directory: { name: 'chosen', fallback: 'legal', audience: 'campus', subjectTo: ['directory-information'], showsPronouns: false, reason: 'The directory is public and subject to directory-information designation (step 3.5.6).' },
  'proxy-portal': { name: 'chosen', fallback: 'legal', audience: 'proxy', requiresProxyShare: true, showsPronouns: true, reason: 'A proxy sees the legal name unless the person turned sharing on.' },
})
export const LEGAL_ONLY_CONTEXTS = Object.freeze(Object.keys(NAME_USE_RULES).filter((id) => NAME_USE_RULES[id].legalOnly))

// ---- text rules -----------------------------------------------------------------------------------------------------

export const LIMITS = Object.freeze({
  namePart: 120, fullName: 300, formerNames: 10, pronounText: 40, pronounSets: 3, pronunciation: 120, audioRef: 200,
  phones: 5, addresses: 5, addressLine: 120, emergencyContacts: 5, identifiers: 10, identifierValue: 80,
})
// Control characters, line and paragraph separators, bidirectional overrides, isolates and marks, invisible characters that
// let two identical-looking names differ or hide text (soft hyphen, zero-width space, word joiner, tag characters), the byte
// order mark, and the characters that begin markup. Letters of every script, combining marks, apostrophes (straight and curly), hyphens,
// periods, spaces and the joiners some scripts need (U+200C, U+200D) are all allowed.
const UNSAFE_TEXT = new RegExp(String.raw`[\u0000-\u001F\u007F-\u009F\u00AD\u180E\u200B\u200E\u200F\u2028\u2029\u202A-\u202E\u2060\u2066-\u2069\uFEFF\u{E0000}-\u{E007F}<>]`, 'u')
const PRONOUN_TEXT = new RegExp(String.raw`^[\p{L}\p{M}][\p{L}\p{M}\u200C\u200D '’\-./,]*$`, 'u')
const PHONE = /^\+?[0-9][0-9 ().\-]{5,23}[0-9]$/
const LANGUAGE_TAG = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/
const COUNTRY = /^[A-Z]{2}$/
const POSTAL = /^[A-Za-z0-9][A-Za-z0-9 \-]{1,14}$/
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/
const ID_VALUE = /^[A-Za-z0-9][A-Za-z0-9._:\/-]*$/
const PERSON_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
// A file store reference: up to four path segments of letters, digits . _ - and never a scheme, a host or a parent path.
const FILE_REF = /^[A-Za-z0-9][A-Za-z0-9._-]*(?:\/[A-Za-z0-9][A-Za-z0-9._-]*){0,3}$/

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isText = (value) => typeof value === 'string' && value.trim() !== ''

/** Whether text is a name as written: not empty, within the limit, and free of control and markup characters. */
export const isSafeNameText = (value, max = LIMITS.namePart) => isText(value) && value.length <= max && !UNSAFE_TEXT.test(value)
/** Pronouns written by the person: letters, marks, spaces and the separators a pronoun uses; no digits or markup. */
export const isSafePronounText = (value) => typeof value === 'string' && value.trim() !== '' && value.length <= LIMITS.pronounText && PRONOUN_TEXT.test(value) && !UNSAFE_TEXT.test(value)

// ---- the fields -----------------------------------------------------------------------------------------------------

const RETENTION = Object.freeze({
  record: 'Kept while the person has a role at the institution, then under the institution\'s records retention schedule; earlier versions are kept as history under the versioning rule.',
  person: 'Kept until the person removes it or the person has no role at the institution; earlier versions are kept as history for the audit trail only.',
  contact: 'Kept while the person has a role at the institution and for the period the records schedule names, then deleted; effective-dated entries are kept as history.',
  report: 'Kept with the record and used only for aggregate reporting under an approved purpose; never shown for a person.',
})

const field = (id, label, description, type, classification, authority, retention, extra = {}) => Object.freeze({
  id, label, description, type, classification, personalData: true, authority, retention,
  uses: Object.freeze([...(extra.uses || ['display'])]),
  modelUse: extra.modelUse || 'never',
  ...(extra.vocabulary ? { vocabulary: extra.vocabulary } : {}),
  ...(extra.multiple ? { multiple: true } : {}),
  ...(extra.visibilityConfigurable ? { visibilityConfigurable: true } : {}),
  ...(extra.format ? { format: extra.format } : {}),
  ...(extra.states === false ? {} : { states: true }),
})

export const PERSON_FIELDS = Object.freeze([
  field('personId', 'Person id', 'The platform\'s stable id for the person, which never carries meaning and is never reused.', 'string', 'identity', 'source-system', RETENTION.record, { uses: ['matching'], states: false, format: 'opaque id' }),
  field('names.legal.full', 'Legal name', 'The legal name exactly as the institution records it: one string, never split or reordered by the platform. A person with one name is valid.', 'string', 'identity', 'institution', RETENTION.record, { uses: ['legal-document', 'matching', 'display'], states: false, format: 'free text, up to 300 characters' }),
  field('names.legal.given', 'Given name', 'The legal given name, held only for forms that ask for it; never derived from the full name.', 'string', 'identity', 'institution', RETENTION.record, { format: 'free text, up to 120 characters', uses: ['legal-document', 'matching'] }),
  field('names.legal.middle', 'Middle name', 'The legal middle name or names, held only for forms that ask for them.', 'string', 'identity', 'institution', RETENTION.record, { format: 'free text, up to 120 characters', uses: ['legal-document', 'matching'] }),
  field('names.legal.family', 'Family name', 'The legal family name, held only for forms that ask for it; never derived from the full name.', 'string', 'identity', 'institution', RETENTION.record, { format: 'free text, up to 120 characters', uses: ['legal-document', 'matching'] }),
  field('names.legal.suffix', 'Name suffix', 'A generation or title suffix such as Jr. or III.', 'string', 'identity', 'institution', RETENTION.record, { format: 'free text, up to 120 characters', uses: ['legal-document'] }),
  field('names.legal.prefix', 'Name prefix', 'A title in front of the name such as Dr.', 'string', 'identity', 'institution', RETENTION.record, { format: 'free text, up to 120 characters', uses: ['legal-document'] }),
  field('names.former', 'Former names', 'Names the person was known by before a legal change, kept so records, search and matching still find them; shown only to roles a policy names.', 'text', 'identity', 'institution', RETENTION.record, { uses: ['matching', 'legal-document'], multiple: true, format: 'list of names with an optional end date' }),
  field('names.chosen', 'Chosen name', 'The name the person asks to be called. Shown only where the person\'s visibility allows, and never on a legal document.', 'string', 'identity', 'person', RETENTION.person, { format: 'free text, up to 120 characters', uses: ['display', 'communication'], modelUse: 'consent-only', visibilityConfigurable: true }),
  field('names.pronunciation.text', 'Name pronunciation', 'How to say the person\'s name, in the person\'s own spelling of the sounds.', 'string', 'identity', 'person', RETENTION.person, { format: 'free text, up to 120 characters', uses: ['display'], modelUse: 'consent-only', visibilityConfigurable: true }),
  field('names.pronunciation.audioRef', 'Name pronunciation recording', 'A reference to a recording the person made of their name; the recording itself is held in the file store, never in the profile.', 'string', 'identity', 'person', RETENTION.person, { uses: ['display'], visibilityConfigurable: true, format: 'file store reference' }),
  field('pronouns', 'Pronouns', 'How the person asks to be referred to: one to three listed sets, words of their own, or "use my name only". Shown only where visibility allows; no text the platform writes assumes a gender.', 'code', 'identity', 'person', RETENTION.person, { uses: ['display'], modelUse: 'consent-only', visibilityConfigurable: true, vocabulary: 'pronoun-kind' }),
  field('visibility.chosenName', 'Who sees my chosen name', 'The audience the person allows to see their chosen name. The default is the most private, only the person.', 'code', 'identity', 'person', RETENTION.person, { uses: ['display'], states: false, vocabulary: 'visibility-level' }),
  field('visibility.pronouns', 'Who sees my pronouns', 'The audience the person allows to see their pronouns.', 'code', 'identity', 'person', RETENTION.person, { uses: ['display'], states: false, vocabulary: 'visibility-level' }),
  field('visibility.pronunciation', 'Who sees my name pronunciation', 'The audience the person allows to see their pronunciation and recording.', 'code', 'identity', 'person', RETENTION.person, { uses: ['display'], states: false, vocabulary: 'visibility-level' }),
  field('visibility.shareWithProxy', 'Share chosen name and pronouns with my proxy', 'Whether a parent, guardian or sponsor the person authorised may see the chosen name and pronouns. Off until the person turns it on.', 'boolean', 'identity', 'person', RETENTION.person, { uses: ['display'], states: false }),
  field('display.language', 'Display language', 'The language the person wants the application shown in, as a language tag. Separate from the language they want messages in.', 'string', 'identity', 'person', RETENTION.person, { uses: ['display'], format: 'language tag (for example en-US or es-US)' }),
  field('display.textSize', 'Text size', 'How large the person wants text shown. A need for larger text can reveal an accommodation, so it is sensitive: never shown to others and never given to a model.', 'code', 'sensitive', 'person', RETENTION.person, { uses: ['display'], vocabulary: 'text-size' }),
  field('display.reducedMotion', 'Reduce motion', 'Whether the person wants animation reduced. A need for less motion can reveal an accommodation, so it is sensitive: never shown to others and never given to a model.', 'boolean', 'sensitive', 'person', RETENTION.person, { uses: ['display'] }),
  field('display.theme', 'Display theme', 'The visual theme the person chose, including the high-contrast theme, which can reveal an accommodation; treated as identity data and never shown to others.', 'code', 'identity', 'person', RETENTION.person, { uses: ['display'], vocabulary: 'display-theme' }),
  field('contact.phones', 'Phone numbers', 'Typed, effective-dated phone numbers the person can be reached on.', 'text', 'sensitive', 'person-over-source', RETENTION.contact, { uses: ['communication'], multiple: true, format: 'list of type, number and effective dates' }),
  field('contact.addresses', 'Addresses', 'Typed, effective-dated postal addresses (mailing, permanent, term).', 'text', 'sensitive', 'person-over-source', RETENTION.contact, { uses: ['communication', 'legal-document'], multiple: true, format: 'list of type, address lines, locality, region, postal code, country and effective dates' }),
  field('contact.alternateEmail', 'Alternate email', 'A second email address the person can be reached on.', 'email', 'sensitive', 'person', RETENTION.contact, { uses: ['communication'] }),
  field('contact.preferredLanguage', 'Preferred language', 'The language the person wants messages in, as a language tag.', 'string', 'sensitive', 'person-over-source', RETENTION.contact, { uses: ['communication'], format: 'language tag (for example es or zh-Hans)' }),
  field('contact.preferredChannel', 'Preferred channel', 'How the person prefers to be reached; text and voice need the person\'s consent.', 'code', 'sensitive', 'person', RETENTION.contact, { uses: ['communication'], vocabulary: 'preferred-channel' }),
  field('emergencyContacts', 'Emergency contacts', 'People the person asks the institution to reach in an emergency. Third-party data: read only by roles a policy names, with a stated reason and an audit entry for each read.', 'text', 'sensitive', 'person', RETENTION.contact, { uses: ['safety'], multiple: true, format: 'list of name, relationship, phone, optional email and the date the person consented' }),
  field('demographics.sexRecorded', 'Sex as recorded', 'The sex the source system records, for federal and state reporting only.', 'code', 'sensitive', 'source-system', RETENTION.report, { uses: ['reporting-only'], vocabulary: 'sex-recorded' }),
  field('demographics.genderIdentity', 'Gender identity', 'How the person describes their gender, if they choose to say. Optional and self-reported; reporting only.', 'code', 'sensitive', 'person', RETENTION.report, { uses: ['reporting-only'], vocabulary: 'gender-identity' }),
  field('demographics.hispanicLatino', 'Hispanic or Latino', 'The first part of the two-part race and ethnicity question: whether the person is Hispanic or Latino.', 'boolean', 'sensitive', 'source-system', RETENTION.report, { uses: ['reporting-only'] }),
  field('demographics.races', 'Race', 'The second part of the question: the race categories the person selects, one or more.', 'code', 'sensitive', 'source-system', RETENTION.report, { uses: ['reporting-only'], vocabulary: 'race-category', multiple: true }),
  field('demographics.citizenship', 'Citizenship status', 'Citizenship for aid eligibility and reporting.', 'code', 'sensitive', 'source-system', RETENTION.report, { uses: ['reporting-only', 'legal-document'], vocabulary: 'citizenship-status' }),
  field('demographics.residency', 'Residency for tuition', 'The residency the college assigns for tuition.', 'code', 'sensitive', 'source-system', RETENTION.record, { uses: ['legal-document', 'reporting-only'], vocabulary: 'residency-status' }),
  field('demographics.veteranStatus', 'Veteran and military status', 'Military connection, for benefits and reporting.', 'code', 'sensitive', 'source-system', RETENTION.report, { uses: ['reporting-only'], vocabulary: 'veteran-status' }),
  field('demographics.firstGeneration', 'First-generation student', 'Whether the person is the first in their family to attend college, as self-reported on application.', 'boolean', 'sensitive', 'source-system', RETENTION.report, { uses: ['reporting-only'] }),
  field('demographics.ageBand', 'Age band', 'The person\'s age band on the source\'s as-of date, held instead of a date of birth.', 'code', 'sensitive', 'source-system', RETENTION.report, { uses: ['reporting-only'], vocabulary: 'age-band' }),
  field('demographics.ageOfMajority', 'Reached the age of majority', 'Whether the person has reached the age of majority, as the source computed it; used for FERPA rights and consent.', 'boolean', 'sensitive', 'source-system', RETENTION.record, { uses: ['legal-document', 'reporting-only'] }),
  field('identifiers', 'External identifiers', 'The ids other systems use for this person (SIS, LMS with its issuer, state, HR). Never a tax or social security number.', 'text', 'identity', 'source-system', RETENTION.record, { uses: ['matching'], multiple: true, states: false, format: 'list of system and value' }),
])
export const PERSON_FIELD_IDS = Object.freeze(PERSON_FIELDS.map((item) => item.id))
const FIELD_BY_ID = new Map(PERSON_FIELDS.map((item) => [item.id, item]))
export const personField = (id) => FIELD_BY_ID.get(id) || null

/** Fields the person owns, and fields no write other than the person's may touch. */
export const PERSON_OWNED_FIELDS = Object.freeze(PERSON_FIELDS.filter((item) => item.authority === 'person').map((item) => item.id))

/** The entity descriptor for the entity design standard (3.9.1). The platform adds the whole envelope when it stores a record. */
export const PERSON_PROFILE_ENTITY = Object.freeze({
  id: 'person_profiles',
  owner: 'registrar',
  source: 'the person (self-service), the institution\'s records and the SIS',
  supply: 'authored',
  businessKeys: ['personId'],
  holdsPersonalData: true,
  changesOverTime: true,
  lifecycle: Object.freeze({ states: Object.freeze(['draft', 'active', 'superseded', 'ended', 'voided']) }),
  envelope: Object.freeze(['internalId', 'businessKeys', 'createdAt', 'updatedAt', 'sourceSystem', 'loadId', 'version', 'effectiveFrom', 'effectiveTo', 'lifecycle', 'supersedes']),
  fields: PERSON_FIELDS,
})

// ---- who may write --------------------------------------------------------------------------------------------------

/**
 * Whether a writer may set a field. A person-owned field is never written by anyone else, including an import, a
 * registrar, an administrator, a proxy or an automated agent (G-003: automated actors propose and a person adopts).
 * An institution field is written by the registrar, HR or an import of the institution's record; the person asks for a
 * correction as a proposal. `hasPersonValue` says whether the person has already set a value (for person-over-source); it must be given as true or false.
 * @returns {{ allowed: boolean, code: string, reason: string }}
 */
export const writeDecision = ({ field: fieldId, writer, hasPersonValue } = {}) => {
  const item = personField(fieldId)
  if (!item) return { allowed: false, code: 'unknown_field', reason: 'That is not a field of the person profile.' }
  if (!WRITER_KINDS.includes(writer)) return { allowed: false, code: 'unknown_writer', reason: 'That writer is not recognised.' }
  if (writer === 'agent') return { allowed: false, code: 'proposal_only', reason: 'An automated actor may only propose; a person adopts.' }
  const refuse = (code, reason) => ({ allowed: false, code, reason })
  const ok = (reason) => ({ allowed: true, code: 'allowed', reason })
  switch (item.authority) {
    case 'person':
      return writer === 'person' ? ok('The person owns this value.') : refuse('person_owned', 'Only the person sets this value; an import or an edit by anyone else is refused and recorded.')
    case 'institution':
      if (['registrar', 'hr', 'import'].includes(writer)) return ok('The institution\'s record.')
      return writer === 'person' ? refuse('institution_owned', 'The institution owns this value; the person asks for a correction, which is a proposal.') : refuse('not_authorised', 'That writer may not change the institution\'s record.')
    case 'source-system':
      if (['import', 'registrar'].includes(writer)) return ok('The system of record supplies it.')
      return writer === 'person' ? refuse('institution_owned', 'The system of record owns this value; the person asks for a correction through the registrar.') : refuse('not_authorised', 'That writer may not change a recorded value.')
    case 'person-over-source':
      if (writer === 'person') return ok('The person\'s own value always wins.')
      if (writer !== 'import') return refuse('not_authorised', 'Only an import of the source or the person may set this value.')
      // Fail closed: a caller that does not say whether the person has set a value is refused, never allowed.
      if (typeof hasPersonValue !== 'boolean') return refuse('provenance_unknown', 'Whether the person has set their own value is not known, so a load skips it.')
      return hasPersonValue ? refuse('person_owned', 'The person has set their own value, so a load skips it.') : ok('A source may supply a value until the person sets their own.')
    default:
      return refuse('unknown_authority', 'The field has no recognised authority.')
  }
}

// ---- who may see ----------------------------------------------------------------------------------------------------

/**
 * Whether a viewer may see a person-owned display value. The person always sees their own. Everyone else needs the
 * person's visibility to reach them. A proxy needs the person to have turned on sharing and is never reached by a
 * visibility level alone. An unknown visibility, viewer or missing value is refused.
 */
export const mayView = ({ visibility = DEFAULT_VISIBILITY, viewer, shareWithProxy = false } = {}) => {
  if (!VIEWER_KINDS.includes(viewer)) return false
  if (viewer === 'self') return true
  if (viewer === 'proxy') return shareWithProxy === true
  const level = VISIBILITY_LEVELS.indexOf(visibility)
  if (level < 0) return false
  return VIEWER_REACH[viewer] <= level
}

// ---- the profile shape ----------------------------------------------------------------------------------------------

const STATE_NAMES = Object.keys(VALUE_STATES)

/** The IPEDS reporting category. The hierarchy is the one the instructions publish: nonresident, then Hispanic/Latino, then races. */
export const ipedsCategory = (demographics = {}) => {
  const citizenship = demographics.citizenship
  if (citizenship?.state === 'provided' && citizenship.value === 'nonresident') return 'us-nonresident'
  const hispanic = demographics.hispanicLatino
  if (hispanic?.state === 'provided' && hispanic.value === true) return 'hispanic-latino'
  const races = demographics.races?.state === 'provided' && Array.isArray(demographics.races.value) ? [...new Set(demographics.races.value)] : []
  if (races.length > 1) return 'two-or-more-races'
  if (races.length === 1) return races[0]
  return 'race-ethnicity-unknown'
}

const checkState = (errors, path, entry, validate) => {
  if (!isObject(entry)) { errors.push({ path, code: 'shape', message: `${path} is an object with a state.` }); return }
  if (!STATE_NAMES.includes(entry.state)) { errors.push({ path, code: 'state', message: `${path}.state must be one of ${STATE_NAMES.join(', ')}.` }); return }
  if (entry.state === 'provided') {
    if (entry.value === undefined || entry.value === null || entry.value === '') errors.push({ path, code: 'value_missing', message: `${path} says provided but has no value.` })
    else validate(entry.value)
  } else if (entry.value !== undefined) errors.push({ path, code: 'value_present', message: `${path} is ${entry.state} and must carry no value.` })
}
const checkCode = (errors, path, set, value, { multiple = false } = {}) => {
  const ids = setIds(set)
  const list = multiple ? (Array.isArray(value) ? value : null) : [value]
  if (!list || (multiple && list.length === 0)) { errors.push({ path, code: 'code', message: `${path} is a list of ${set} values.` }); return }
  for (const item of list) if (typeof item !== 'string' || !ids.includes(item)) errors.push({ path, code: 'code', message: `${path} has a value that is not in ${set}.` })
  if (multiple && new Set(list).size !== list.length) errors.push({ path, code: 'duplicate', message: `${path} lists a value twice.` })
}
const checkDate = (errors, path, value, optional = true) => {
  if (value === undefined && optional) return
  if (typeof value !== 'string' || !DATE.test(value)) errors.push({ path, code: 'date', message: `${path} is an ISO date (YYYY-MM-DD).` })
}
const checkNoUnknown = (errors, path, object, allowed) => {
  for (const key of Object.keys(object)) {
    if (allowed.includes(key)) continue
    const banned = Object.hasOwn(ALL_BANNED, key)
    errors.push({ path: `${path}.${key}`, code: banned ? 'not_held' : 'unsupported', message: banned ? ALL_BANNED[key] : `${key} is not a field of the person profile.` })
  }
}
const checkEffective = (errors, path, entry) => {
  checkDate(errors, `${path}.effectiveFrom`, entry.effectiveFrom, false)
  checkDate(errors, `${path}.effectiveTo`, entry.effectiveTo)
  if (typeof entry.effectiveFrom === 'string' && typeof entry.effectiveTo === 'string' && entry.effectiveTo < entry.effectiveFrom) errors.push({ path, code: 'period', message: `${path} ends before it starts.` })
}

/**
 * Check a profile. The shape:
 * { personId, names: { legal: { full, given?, middle?, family?, suffix?, prefix? }, former?: [{ full, until? }],
 *     chosen?: state, pronunciation?: state({ text, audioRef? }) },
 *   pronouns?: state({ kind, sets?, text? }),
 *   visibility?: { chosenName?, pronouns?, pronunciation?, shareWithProxy? },
 *   contact?: { phones?, addresses?, alternateEmail?: state, preferredLanguage?: state, preferredChannel?: state },
 *   emergencyContacts?: [...], demographics?: { ... each a state }, identifiers?: [{ system, value }] }
 * where `state` is { state: provided|declined|unknown|not-asked, value? }.
 * @returns {{ ok: boolean, errors: { path: string, code: string, message: string }[] }}
 */
export const validatePersonProfile = (profile) => {
  const errors = []
  if (!isObject(profile)) return { ok: false, errors: [{ path: '', code: 'shape', message: 'A profile is an object.' }] }
  checkNoUnknown(errors, 'profile', profile, ['personId', 'names', 'pronouns', 'visibility', 'display', 'contact', 'emergencyContacts', 'demographics', 'identifiers'])
  if (!isText(profile.personId) || !PERSON_ID.test(profile.personId) || profile.personId.length > 80) errors.push({ path: 'personId', code: 'id', message: 'personId is the platform\'s opaque person id.' })

  // names
  const names = profile.names
  if (!isObject(names)) errors.push({ path: 'names', code: 'shape', message: 'names is required, with the legal name.' })
  else {
    checkNoUnknown(errors, 'names', names, ['legal', 'former', 'chosen', 'pronunciation'])
    const legal = names.legal
    if (!isObject(legal)) errors.push({ path: 'names.legal', code: 'shape', message: 'names.legal is required.' })
    else {
      checkNoUnknown(errors, 'names.legal', legal, ['full', 'given', 'middle', 'family', 'suffix', 'prefix'])
      if (!isSafeNameText(legal.full, LIMITS.fullName)) errors.push({ path: 'names.legal.full', code: 'name', message: 'The legal name is required, as written, up to 300 characters, with no control or markup characters.' })
      for (const part of ['given', 'middle', 'family', 'suffix', 'prefix']) {
        if (legal[part] !== undefined && !isSafeNameText(legal[part])) errors.push({ path: `names.legal.${part}`, code: 'name', message: `${part} is up to 120 characters with no control or markup characters.` })
      }
    }
    if (names.former !== undefined) {
      if (!Array.isArray(names.former) || names.former.length > LIMITS.formerNames) errors.push({ path: 'names.former', code: 'list', message: `names.former is a list of at most ${LIMITS.formerNames} names.` })
      else names.former.forEach((entry, index) => {
        const path = `names.former[${index}]`
        if (!isObject(entry)) { errors.push({ path, code: 'shape', message: `${path} is an object.` }); return }
        checkNoUnknown(errors, path, entry, ['full', 'until'])
        if (!isSafeNameText(entry.full, LIMITS.fullName)) errors.push({ path: `${path}.full`, code: 'name', message: 'A former name is written as it was.' })
        checkDate(errors, `${path}.until`, entry.until)
      })
    }
    if (names.chosen !== undefined) checkState(errors, 'names.chosen', names.chosen, (value) => {
      if (!isSafeNameText(value, LIMITS.fullName)) errors.push({ path: 'names.chosen', code: 'name', message: 'The chosen name is written as the person wants it, with no control or markup characters.' })
    })
    if (names.pronunciation !== undefined) checkState(errors, 'names.pronunciation', names.pronunciation, (value) => {
      if (!isObject(value)) { errors.push({ path: 'names.pronunciation', code: 'shape', message: 'A pronunciation has text and an optional recording reference.' }); return }
      checkNoUnknown(errors, 'names.pronunciation', value, ['text', 'audioRef'])
      if (!isSafeNameText(value.text, LIMITS.pronunciation)) errors.push({ path: 'names.pronunciation.text', code: 'name', message: 'The pronunciation is text up to 120 characters with no control or markup characters.' })
      if (value.audioRef !== undefined && (!isText(value.audioRef) || value.audioRef.length > LIMITS.audioRef || !FILE_REF.test(value.audioRef) || value.audioRef.includes('..'))) errors.push({ path: 'names.pronunciation.audioRef', code: 'reference', message: 'A recording is a file store reference, never the recording or a link.' })
    })
  }

  // pronouns
  if (profile.pronouns !== undefined) checkState(errors, 'pronouns', profile.pronouns, (value) => {
    if (!isObject(value)) { errors.push({ path: 'pronouns', code: 'shape', message: 'A pronoun choice has a kind.' }); return }
    checkNoUnknown(errors, 'pronouns', value, ['kind', 'sets', 'text'])
    if (!setIds('pronoun-kind').includes(value.kind)) { errors.push({ path: 'pronouns.kind', code: 'code', message: 'kind is listed, free-text or name-only.' }); return }
    if (value.kind === 'listed') {
      checkCode(errors, 'pronouns.sets', 'pronoun-set', value.sets, { multiple: true })
      if (Array.isArray(value.sets) && value.sets.length > LIMITS.pronounSets) errors.push({ path: 'pronouns.sets', code: 'limit', message: `Choose at most ${LIMITS.pronounSets} sets.` })
      if (value.text !== undefined) errors.push({ path: 'pronouns.text', code: 'value_present', message: 'A listed choice carries no free text.' })
    } else if (value.kind === 'free-text') {
      if (!isSafePronounText(value.text)) errors.push({ path: 'pronouns.text', code: 'text', message: 'Pronouns written by the person are 1 to 40 letters, spaces and the separators / - . , with no digits or markup.' })
      if (value.sets !== undefined) errors.push({ path: 'pronouns.sets', code: 'value_present', message: 'A free-text choice carries no listed sets.' })
    } else if (value.sets !== undefined || value.text !== undefined) errors.push({ path: 'pronouns', code: 'value_present', message: '"Use my name only" carries no pronouns.' })
  })

  // visibility
  if (profile.visibility !== undefined) {
    if (!isObject(profile.visibility)) errors.push({ path: 'visibility', code: 'shape', message: 'visibility is an object.' })
    else {
      checkNoUnknown(errors, 'visibility', profile.visibility, ['chosenName', 'pronouns', 'pronunciation', 'shareWithProxy'])
      for (const key of ['chosenName', 'pronouns', 'pronunciation']) {
        if (profile.visibility[key] !== undefined && !VISIBILITY_LEVELS.includes(profile.visibility[key])) errors.push({ path: `visibility.${key}`, code: 'code', message: `${key} is one of ${VISIBILITY_LEVELS.join(', ')}.` })
      }
      if (profile.visibility.shareWithProxy !== undefined && typeof profile.visibility.shareWithProxy !== 'boolean') errors.push({ path: 'visibility.shareWithProxy', code: 'boolean', message: 'shareWithProxy is true or false.' })
    }
  }

  // display (step 7.10.58): how the person wants the application shown, each with a state like any person-owned value
  const display = profile.display
  if (display !== undefined) {
    if (!isObject(display)) errors.push({ path: 'display', code: 'shape', message: 'display is an object.' })
    else {
      checkNoUnknown(errors, 'display', display, ['language', 'textSize', 'reducedMotion', 'theme'])
      if (display.language !== undefined) checkState(errors, 'display.language', display.language, (value) => {
        if (typeof value !== 'string' || !LANGUAGE_TAG.test(value)) errors.push({ path: 'display.language', code: 'language', message: 'A language tag such as en-US or es-US.' })
      })
      if (display.textSize !== undefined) checkState(errors, 'display.textSize', display.textSize, (value) => checkCode(errors, 'display.textSize', 'text-size', value))
      if (display.reducedMotion !== undefined) checkState(errors, 'display.reducedMotion', display.reducedMotion, (value) => { if (typeof value !== 'boolean') errors.push({ path: 'display.reducedMotion', code: 'boolean', message: 'reducedMotion is true or false.' }) })
      if (display.theme !== undefined) checkState(errors, 'display.theme', display.theme, (value) => checkCode(errors, 'display.theme', 'display-theme', value))
    }
  }

  // contact
  const contact = profile.contact
  if (contact !== undefined) {
    if (!isObject(contact)) errors.push({ path: 'contact', code: 'shape', message: 'contact is an object.' })
    else {
      checkNoUnknown(errors, 'contact', contact, ['phones', 'addresses', 'alternateEmail', 'preferredLanguage', 'preferredChannel'])
      if (contact.phones !== undefined) {
        if (!Array.isArray(contact.phones) || contact.phones.length > LIMITS.phones) errors.push({ path: 'contact.phones', code: 'list', message: `phones is a list of at most ${LIMITS.phones}.` })
        else contact.phones.forEach((entry, index) => {
          const path = `contact.phones[${index}]`
          if (!isObject(entry)) { errors.push({ path, code: 'shape', message: `${path} is an object.` }); return }
          checkNoUnknown(errors, path, entry, ['type', 'number', 'effectiveFrom', 'effectiveTo'])
          checkCode(errors, `${path}.type`, 'phone-type', entry.type)
          if (typeof entry.number !== 'string' || !PHONE.test(entry.number)) errors.push({ path: `${path}.number`, code: 'phone', message: 'A phone number is digits with an optional leading + and the separators space ( ) . -.' })
          checkEffective(errors, path, entry)
        })
      }
      if (contact.addresses !== undefined) {
        if (!Array.isArray(contact.addresses) || contact.addresses.length > LIMITS.addresses) errors.push({ path: 'contact.addresses', code: 'list', message: `addresses is a list of at most ${LIMITS.addresses}.` })
        else contact.addresses.forEach((entry, index) => {
          const path = `contact.addresses[${index}]`
          if (!isObject(entry)) { errors.push({ path, code: 'shape', message: `${path} is an object.` }); return }
          checkNoUnknown(errors, path, entry, ['type', 'lines', 'locality', 'region', 'postalCode', 'country', 'effectiveFrom', 'effectiveTo'])
          checkCode(errors, `${path}.type`, 'address-type', entry.type)
          if (!Array.isArray(entry.lines) || entry.lines.length < 1 || entry.lines.length > 4 || !entry.lines.every((line) => isSafeNameText(line, LIMITS.addressLine))) errors.push({ path: `${path}.lines`, code: 'address', message: 'An address has one to four lines of up to 120 characters with no control or markup characters.' })
          for (const part of ['locality', 'region']) if (entry[part] !== undefined && !isSafeNameText(entry[part], LIMITS.addressLine)) errors.push({ path: `${path}.${part}`, code: 'address', message: `${part} is text up to 120 characters.` })
          if (entry.postalCode !== undefined && (typeof entry.postalCode !== 'string' || !POSTAL.test(entry.postalCode))) errors.push({ path: `${path}.postalCode`, code: 'address', message: 'A postal code is letters, digits, space or hyphen.' })
          if (typeof entry.country !== 'string' || !COUNTRY.test(entry.country)) errors.push({ path: `${path}.country`, code: 'address', message: 'country is an ISO 3166 alpha-2 code in capitals.' })
          checkEffective(errors, path, entry)
        })
      }
      if (contact.alternateEmail !== undefined) checkState(errors, 'contact.alternateEmail', contact.alternateEmail, (value) => {
        if (typeof value !== 'string' || value.length > 254 || !EMAIL.test(value)) errors.push({ path: 'contact.alternateEmail', code: 'email', message: 'An email address.' })
      })
      if (contact.preferredLanguage !== undefined) checkState(errors, 'contact.preferredLanguage', contact.preferredLanguage, (value) => {
        if (typeof value !== 'string' || !LANGUAGE_TAG.test(value)) errors.push({ path: 'contact.preferredLanguage', code: 'language', message: 'A language tag such as es or zh-Hans.' })
      })
      if (contact.preferredChannel !== undefined) checkState(errors, 'contact.preferredChannel', contact.preferredChannel, (value) => checkCode(errors, 'contact.preferredChannel', 'preferred-channel', value))
    }
  }

  // emergency contacts
  if (profile.emergencyContacts !== undefined) {
    if (!Array.isArray(profile.emergencyContacts) || profile.emergencyContacts.length > LIMITS.emergencyContacts) errors.push({ path: 'emergencyContacts', code: 'list', message: `emergencyContacts is a list of at most ${LIMITS.emergencyContacts}.` })
    else profile.emergencyContacts.forEach((entry, index) => {
      const path = `emergencyContacts[${index}]`
      if (!isObject(entry)) { errors.push({ path, code: 'shape', message: `${path} is an object.` }); return }
      checkNoUnknown(errors, path, entry, ['name', 'relationship', 'phone', 'email', 'consentedOn'])
      if (!isSafeNameText(entry.name, LIMITS.fullName)) errors.push({ path: `${path}.name`, code: 'name', message: 'An emergency contact\'s name is required, as written.' })
      checkCode(errors, `${path}.relationship`, 'emergency-relationship', entry.relationship)
      if (typeof entry.phone !== 'string' || !PHONE.test(entry.phone)) errors.push({ path: `${path}.phone`, code: 'phone', message: 'An emergency contact has a phone number.' })
      if (entry.email !== undefined && (typeof entry.email !== 'string' || !EMAIL.test(entry.email))) errors.push({ path: `${path}.email`, code: 'email', message: 'An email address.' })
      checkDate(errors, `${path}.consentedOn`, entry.consentedOn, false)
    })
  }

  // demographics
  const demographics = profile.demographics
  if (demographics !== undefined) {
    if (!isObject(demographics)) errors.push({ path: 'demographics', code: 'shape', message: 'demographics is an object.' })
    else {
      checkNoUnknown(errors, 'demographics', demographics, ['sexRecorded', 'genderIdentity', 'hispanicLatino', 'races', 'citizenship', 'residency', 'veteranStatus', 'firstGeneration', 'ageBand', 'ageOfMajority'])
      const codes = { sexRecorded: 'sex-recorded', citizenship: 'citizenship-status', residency: 'residency-status', veteranStatus: 'veteran-status', ageBand: 'age-band' }
      for (const [key, set] of Object.entries(codes)) {
        if (demographics[key] !== undefined) checkState(errors, `demographics.${key}`, demographics[key], (value) => checkCode(errors, `demographics.${key}`, set, value))
      }
      if (demographics.genderIdentity !== undefined) checkState(errors, 'demographics.genderIdentity', demographics.genderIdentity, (value) => {
        if (isObject(value)) {
          checkNoUnknown(errors, 'demographics.genderIdentity', value, ['code', 'text'])
          checkCode(errors, 'demographics.genderIdentity', 'gender-identity', value.code)
          if (value.code === 'another' && !isSafePronounText(value.text)) errors.push({ path: 'demographics.genderIdentity.text', code: 'text', message: 'A description in the person\'s own words is 1 to 40 letters, spaces and separators, with no digits or markup.' })
          if (value.code !== 'another' && value.text !== undefined) errors.push({ path: 'demographics.genderIdentity.text', code: 'value_present', message: 'Free text goes only with "another".' })
        } else {
          checkCode(errors, 'demographics.genderIdentity', 'gender-identity', value)
          if (value === 'another') errors.push({ path: 'demographics.genderIdentity', code: 'text', message: '"Another description" is given with the person\'s own words.' })
        }
      })
      if (demographics.races !== undefined) checkState(errors, 'demographics.races', demographics.races, (value) => checkCode(errors, 'demographics.races', 'race-category', value, { multiple: true }))
      for (const key of ['hispanicLatino', 'firstGeneration', 'ageOfMajority']) {
        if (demographics[key] !== undefined) checkState(errors, `demographics.${key}`, demographics[key], (value) => { if (typeof value !== 'boolean') errors.push({ path: `demographics.${key}`, code: 'boolean', message: `${key} is true or false.` }) })
      }
    }
  }

  // identifiers
  if (profile.identifiers !== undefined) {
    if (!Array.isArray(profile.identifiers) || profile.identifiers.length > LIMITS.identifiers) errors.push({ path: 'identifiers', code: 'list', message: `identifiers is a list of at most ${LIMITS.identifiers}.` })
    else {
      const seen = new Set()
      profile.identifiers.forEach((entry, index) => {
        const path = `identifiers[${index}]`
        if (!isObject(entry)) { errors.push({ path, code: 'shape', message: `${path} is an object.` }); return }
        checkNoUnknown(errors, path, entry, ['system', 'value', 'issuer'])
        checkCode(errors, `${path}.system`, 'identifier-system', entry.system)
        if (typeof entry.value !== 'string' || entry.value.length > LIMITS.identifierValue || !ID_VALUE.test(entry.value)) errors.push({ path: `${path}.value`, code: 'identifier', message: 'An identifier is letters, digits and . _ : / - only.' })
        if (entry.system === 'lms' && (typeof entry.issuer !== 'string' || !/^https:\/\//.test(entry.issuer))) errors.push({ path: `${path}.issuer`, code: 'identifier', message: 'An LMS id names its issuer, an https address.' })
        if (entry.system !== 'lms' && entry.issuer !== undefined) errors.push({ path: `${path}.issuer`, code: 'value_present', message: 'Only an LMS id has an issuer.' })
        const key = `${entry.system}|${entry.issuer || ''}|${entry.value}`
        if (seen.has(key)) errors.push({ path, code: 'duplicate', message: 'The same identifier is listed twice.' })
        seen.add(key)
      })
    }
  }
  return { ok: errors.length === 0, errors }
}

// ---- checking the contract itself -----------------------------------------------------------------------------------

/** Terms the AI-egress protected-name list (src/contracts/ai-context.js) must cover for each sensitive person field; step 7.9.5 closes the gaps. */
export const PROTECTED_NAME_TERMS = Object.freeze({
  'pronouns': 'pronoun', 'demographics.sexRecorded': 'sex', 'demographics.genderIdentity': 'gender',
  'demographics.hispanicLatino': 'hispanic', 'demographics.races': 'race', 'demographics.citizenship': 'citizen',
  'demographics.residency': 'residency', 'demographics.veteranStatus': 'veteran', 'demographics.firstGeneration': 'firstgen',
  'demographics.ageBand': 'age', 'demographics.ageOfMajority': 'age', 'contact.preferredLanguage': 'language',
  'display.textSize': 'textsize', 'display.reducedMotion': 'motion',
})

/**
 * Check the contract: the entity descriptor against the entity design standard, the code sets against the registry rules,
 * every vocabulary a field names exists, no person field is public or model-eligible without a policy, every use is known,
 * and the name-use rules are consistent.
 * @returns {string[]} problems; empty when the contract is sound
 */
export const validatePersonProfileContract = () => {
  const problems = []
  const design = validateEntityDesign(PERSON_PROFILE_ENTITY)
  for (const entry of design.errors) problems.push(`entity design: ${entry.path} ${entry.item}: ${entry.message}`)
  problems.push(...validateRegistry(PERSON_VOCABULARIES).map((entry) => `code sets: ${entry}`))
  for (const item of PERSON_FIELDS) {
    if (item.vocabulary && !Object.hasOwn(PERSON_VOCABULARIES, item.vocabulary)) problems.push(`${item.id}: vocabulary ${item.vocabulary} is not defined`)
    if (item.classification === 'public') problems.push(`${item.id}: a person field is never public`)
    if (!MODEL_USES.includes(item.modelUse)) problems.push(`${item.id}: modelUse must be one of ${MODEL_USES.join(', ')}`)
    if (item.modelUse === 'consent-only' && item.classification !== 'identity') problems.push(`${item.id}: only identity display data may be offered to a model, and only with consent`)
    for (const use of item.uses) if (!Object.hasOwn(FIELD_USES, use)) problems.push(`${item.id}: unknown use ${use}`)
    if (!Object.hasOwn(AUTHORITIES, item.authority)) problems.push(`${item.id}: unknown authority ${item.authority}`)
    if (item.uses.includes('reporting-only') && item.uses.includes('display')) problems.push(`${item.id}: a reporting-only field is never displayed`)
    if (item.classification === 'sensitive' && item.modelUse !== 'never') problems.push(`${item.id}: a sensitive field never reaches a model`)
    if (item.visibilityConfigurable && item.authority !== 'person') problems.push(`${item.id}: only the person sets visibility`)
    if (/(^|\.)(dateOfBirth|birthDate|dob|ssn|socialSecurityNumber|taxId|taxIdentifier|passportNumber|nationalId|sexualOrientation)$/i.test(item.id)) problems.push(`${item.id}: not held or not collected`)
  }
  for (const [context, rule] of Object.entries(NAME_USE_RULES)) {
    if (!setIds('name-use-context').includes(context)) problems.push(`name use: ${context} is not a name-use context`)
    if (!['legal', 'chosen'].includes(rule.name)) problems.push(`name use: ${context} names neither the legal nor the chosen name`)
    if (rule.legalOnly && (rule.name !== 'legal' || rule.showsPronouns)) problems.push(`name use: ${context} is legal-only and never shows pronouns`)
    if (rule.name === 'chosen' && rule.fallback !== 'legal') problems.push(`name use: ${context} falls back to the legal name`)
    if (!VIEWER_KINDS.includes(rule.audience)) problems.push(`name use: ${context} has an unknown audience`)
  }
  for (const id of setIds('name-use-context')) if (!NAME_USE_RULES[id]) problems.push(`name use: ${id} has no rule`)
  for (const key of Object.keys(PROTECTED_NAME_TERMS)) if (!personField(key)) problems.push(`protected name terms: ${key} is not a field`)
  if (PERSON_FIELDS.some((item) => Object.hasOwn(ALL_BANNED, item.id.split('.').pop()))) problems.push('a field the contract says is not held is defined')
  if (DEFAULT_VISIBILITY !== VISIBILITY_LEVELS[0]) problems.push('the default visibility is the most private level')
  return problems
}

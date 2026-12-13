/**
 * The people the simulated Google sign-in knows (step 3.4.5), and the role map that turns them into platform roles.
 *
 * The college's real identity provider is not known until pilot or beta delivery, so demos and acceptance tests sign in
 * through a simulation of Google OAuth. Roles come from the same google-workspace role map real Google would use: a
 * verified email address, or a verified address inside a hosted domain. Nothing here is a real address: the domain is
 * reserved for examples and the picture addresses cannot resolve.
 *
 * Like a real provider's, every subject is an opaque number that is no one's record id. The platform links each person to
 * their record by verified email (person-match.js): GOOGLE_SEED_RECORDS lists the record each seed person has, with the ids
 * of the first people in the demonstration data (S1000001, S1000002), so a demo shows a student their own records. People
 * with no entry there (the proxy, and the people who must be refused) sign in with no record.
 */
import { createHash } from 'node:crypto'

export const GOOGLE_HOSTED_DOMAIN = 'northstar.example.edu'
export const GOOGLE_STUDENT_DOMAIN = 'students.northstar.example.edu'

/** A Google-style subject: a long number, stable for the login and equal to nothing in the college's records. */
const opaque = (login) => `1${BigInt(`0x${createHash('sha256').update(`simulated-google:${login}`).digest('hex').slice(0, 15)}`).toString().padStart(20, '0').slice(-20)}`
const person = (login, record, email, name, roles, label, extra = {}) => ({ login, record, sub: opaque(login), email, name, roles, label, hd: GOOGLE_HOSTED_DOMAIN, ...extra })

/** People who sign in, with the roles the role map gives them. */
const PEOPLE = [
  person('student', 'S1000001', `maya.student@${GOOGLE_HOSTED_DOMAIN}`, 'Maya Student', ['student'], 'Student'),
  person('student-2', 'S1000002', `lee.student@${GOOGLE_HOSTED_DOMAIN}`, 'Lee Student', ['student'], 'A second student, to test own versus another\'s records'),
  person('both', 'E90010', `jo.both@${GOOGLE_HOSTED_DOMAIN}`, 'Jo Both', ['student', 'advisor'], 'A student who is also an advisor'),
  person('domain-student', 'S1000003', `new.student@${GOOGLE_STUDENT_DOMAIN}`, 'Noor Newstudent', ['student'], 'Student given the role by hosted domain', { hd: GOOGLE_STUDENT_DOMAIN }),
  person('advisor', 'E90001', `sam.advisor@${GOOGLE_HOSTED_DOMAIN}`, 'Sam Advisor', ['advisor'], 'Advisor'),
  person('registrar', 'E90002', `rosa.registrar@${GOOGLE_HOSTED_DOMAIN}`, 'Rosa Registrar', ['registrar'], 'Registrar'),
  person('bursar', 'E90003', `bea.bursar@${GOOGLE_HOSTED_DOMAIN}`, 'Bea Bursar', ['student-accounts'], 'Student accounts'),
  person('aid-reviewer', 'E90004', `ari.aid@${GOOGLE_HOSTED_DOMAIN}`, 'Ari Aid', ['financial_aid_reviewer'], 'Financial aid reviewer'),
  person('aid-director', 'E90005', `dana.aiddirector@${GOOGLE_HOSTED_DOMAIN}`, 'Dana Aiddirector', ['aid-director'], 'Aid director'),
  person('dept-admin', 'E90006', `dee.dept@${GOOGLE_HOSTED_DOMAIN}`, 'Dee Dept', ['department-admin'], 'Department administrator'),
  person('admin', 'E90007', `ian.admin@${GOOGLE_HOSTED_DOMAIN}`, 'Ian Admin', ['institution-admin'], 'Institution administrator'),
  person('auditor', 'E90008', `ada.auditor@${GOOGLE_HOSTED_DOMAIN}`, 'Ada Auditor', ['auditor'], 'Auditor'),
  person('steward', 'E90009', `dax.steward@${GOOGLE_HOSTED_DOMAIN}`, 'Dax Steward', ['data-steward'], 'Data steward'),
  person('author', 'E90011', `pat.author@${GOOGLE_HOSTED_DOMAIN}`, 'Pat Author', ['policy-author'], 'Policy author'),
  person('reviewer-1', 'E90012', `rev.one@${GOOGLE_HOSTED_DOMAIN}`, 'Rev One', ['policy-reviewer'], 'Policy reviewer'),
  person('reviewer-2', 'E90013', `rev.two@${GOOGLE_HOSTED_DOMAIN}`, 'Rev Two', ['policy-reviewer'], 'A second policy reviewer'),
  person('research', 'E90014', `ira.research@${GOOGLE_HOSTED_DOMAIN}`, 'Ira Research', ['institutional-research'], 'Institutional research'),
  person('exec', 'E90015', `eli.exec@${GOOGLE_HOSTED_DOMAIN}`, 'Eli Exec', ['executive'], 'Executive'),
  person('provost', 'E90017', `pia.provost@${GOOGLE_HOSTED_DOMAIN}`, 'Pia Provost', ['provost'], 'Provost, an executive for academic programs'),
  person('cfo', 'E90018', `cal.cfo@${GOOGLE_HOSTED_DOMAIN}`, 'Cal Cfo', ['cfo'], 'CFO, an executive for finance'),
  person('catalog', 'E90016', `cam.catalog@${GOOGLE_HOSTED_DOMAIN}`, 'Cam Catalog', ['catalog-manager'], 'Catalog manager'),
  person('proxy', null, `prue.proxy@${GOOGLE_HOSTED_DOMAIN}`, 'Prue Proxy', ['proxy'], 'A parent acting for a student, by their signed authorization'),
]

/** People who must be refused: each shows one way a sign-in can fail, and none of them gets a session. */
const REFUSED = [
  person('unverified', 'X90001', `impostor.registrar@${GOOGLE_HOSTED_DOMAIN}`, 'Impostor Registrar', ['registrar'], 'MUST BE REFUSED: the address is mapped to a role but Google has not verified it', { emailVerified: false }),
  person('visitor', 'X90002', 'visitor@gmail.example', 'Vic Visitor', [], 'MUST BE REFUSED: an address outside the hosted domain', { hd: undefined }),
  person('spoofed', 'X90003', 'mallory@evil.example.com', 'Mallory Spoof', [], 'MUST BE REFUSED: claims the hosted domain but the address is not in it'),
  person('norole', 'X90004', `newhire@${GOOGLE_HOSTED_DOMAIN}`, 'Nia Newhire', [], 'MUST BE REFUSED: a valid account in the domain that has no role'),
]

const seed = ({ roles, record, ...rest }) => Object.freeze({ ...rest, ...(rest.hd ? {} : { hd: undefined }), emailVerified: rest.emailVerified !== false, givenName: rest.name.split(' ')[0], familyName: rest.name.split(' ').slice(1).join(' '), picture: `https://avatars.googleusercontent.invalid/${rest.login}` })

export const GOOGLE_SEED_PEOPLE = Object.freeze([...PEOPLE, ...REFUSED].map(seed))
/**
 * The student or staff record each seed person has, by the email they sign in with: what the published students and staff
 * would carry at a real college. Jo Both has the staff record only, because one address on a student record and a staff
 * record is ambiguous and matches nobody.
 */
export const GOOGLE_SEED_RECORDS = Object.freeze(PEOPLE.filter((item) => item.record).map((item) => Object.freeze({
  kind: item.record.startsWith('S') ? 'student' : 'staff', id: item.record, email: item.email,
})))
/** What each person who signs in is expected to get, so a test can compare. */
export const GOOGLE_EXPECTED_ROLES = Object.freeze(Object.fromEntries(PEOPLE.map((item) => [item.login, Object.freeze([...item.roles])])))
export const GOOGLE_REFUSED_LOGINS = Object.freeze(REFUSED.map((item) => item.login))

/**
 * The google-workspace role map: a verified email address, or domain:<hosted domain> for everyone in a domain. The
 * person who must be refused for an unverified email is mapped on purpose, to show a mapped address is not enough.
 */
export const GOOGLE_ROLE_MAP = Object.freeze({
  ...Object.fromEntries([...PEOPLE.filter((item) => item.hd !== GOOGLE_STUDENT_DOMAIN), REFUSED[0]].map((item) => [item.email.toLowerCase(), Object.freeze([...item.roles])])),
  [`domain:${GOOGLE_STUDENT_DOMAIN}`]: Object.freeze(['student']),
})

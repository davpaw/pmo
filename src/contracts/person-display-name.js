/**
 * The one display-name resolver (step 7.9.3). Every surface that names a person asks this, instead of building a name
 * its own way. It reads the name-use rules and the visibility decision from the person-profile contract (7.9.1): the
 * rules say which name a surface uses and who it is shown to, and `mayView` says whether this viewer may see the
 * person's chosen name, pronouns or pronunciation. The resolver never invents a chosen name, never shows a chosen name
 * on a legal document, and never assumes a gender: pronouns travel only where the person shows them.
 *
 * It is a pure function over data already validated by the person-profile contract. It is the single source the
 * platform-server profile projection, the ID card, advising, the staff and student directory, email, the LMS roster and
 * the LTI launch all resolve through, so a chosen name a person sets appears everywhere it is allowed, and nowhere it is
 * not.
 */
import { NAME_USE_RULES, mayView, VIEWER_KINDS } from './person-profile.js'

export const PERSON_DISPLAY_NAME_VERSION = '2026-11-29.person-display-name.v1'

/** The surfaces the resolver knows, taken straight from the name-use rules so the two can never drift apart. */
export const DISPLAY_NAME_CONTEXTS = Object.freeze(Object.keys(NAME_USE_RULES))

/** A resolver failure the caller can branch on: an unknown surface, an unknown viewer or a profile with no legal name. */
export class DisplayNameError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'DisplayNameError'
    this.code = code
  }
}

const clone = (value) => (value === undefined ? undefined : structuredClone(value))

/**
 * The name to show a person on one surface, for one viewer.
 *
 * @param {object} args
 * @param {object} args.profile A person profile in the shape the person-profile contract validates.
 * @param {string} args.context A surface id from NAME_USE_RULES (transcript, id-card, advising, classroom-roster, ...).
 * @param {string} [args.viewer] Who is looking, from VIEWER_KINDS. Defaults to the surface's own audience, which is the
 *   least-private viewer the surface is shown to; a surface addressed to the person uses `self`.
 * @returns {{ context: string, viewer: string, displayName: string, nameKind: 'legal'|'chosen', legalName: string,
 *   pronouns?: object, pronunciation?: object }}
 *   `nameKind` says which name was used. `pronouns` and `pronunciation` are present only where the surface shows them and
 *   the person's visibility reaches this viewer; a legal-document surface never carries either.
 */
export const resolveDisplayName = ({ profile, context, viewer } = {}) => {
  const rule = NAME_USE_RULES[context]
  if (!rule) throw new DisplayNameError('UNKNOWN_CONTEXT', `No name-use rule for the surface "${context}".`)
  const legalName = profile?.names?.legal?.full
  if (typeof legalName !== 'string' || legalName.trim() === '') throw new DisplayNameError('NO_LEGAL_NAME', 'A profile must carry a legal name.')
  const audience = viewer ?? rule.audience
  if (!VIEWER_KINDS.includes(audience)) throw new DisplayNameError('UNKNOWN_VIEWER', `The viewer "${audience}" is not recognised.`)

  const visible = (field) => mayView({ viewer: audience, visibility: profile.visibility?.[field], shareWithProxy: profile.visibility?.shareWithProxy })
  const chosen = !rule.legalOnly && visible('chosenName') && profile.names.chosen?.state === 'provided' && typeof profile.names.chosen.value === 'string'

  const result = {
    context,
    viewer: audience,
    displayName: chosen ? profile.names.chosen.value : legalName,
    nameKind: chosen ? 'chosen' : 'legal',
    legalName,
  }
  if (!rule.legalOnly && rule.showsPronouns && visible('pronouns') && profile.pronouns) result.pronouns = clone(profile.pronouns)
  if (!rule.legalOnly && visible('pronunciation') && profile.names.pronunciation) result.pronunciation = clone(profile.names.pronunciation)
  return result
}

/**
 * The names a viewer may match a person against when searching. The legal name is always matchable for an authorised
 * viewer; former names are kept so a search still finds a person after a legal change and are matchable by a staff
 * member with a need (the role a policy names); the chosen name is matchable only where the person's visibility reaches
 * the viewer. Returns the distinct names, in the order legal, former, chosen.
 */
export const searchableNames = ({ profile, viewer = 'staff-with-need' } = {}) => {
  if (!VIEWER_KINDS.includes(viewer)) throw new DisplayNameError('UNKNOWN_VIEWER', `The viewer "${viewer}" is not recognised.`)
  const names = []
  const add = (value) => { if (typeof value === 'string' && value.trim() !== '' && !names.includes(value)) names.push(value) }

  add(profile?.names?.legal?.full)
  if (viewer === 'staff-with-need' && Array.isArray(profile?.names?.former)) {
    for (const former of profile.names.former) add(former?.full)
  }
  if (profile?.names?.chosen?.state === 'provided' && mayView({ viewer, visibility: profile?.visibility?.chosenName, shareWithProxy: profile?.visibility?.shareWithProxy })) {
    add(profile.names.chosen.value)
  }
  return names
}

/** Whether a query matches any name this viewer may search the person by (case- and whitespace-insensitive substring). */
export const nameMatches = ({ profile, query, viewer = 'staff-with-need' } = {}) => {
  const needle = String(query ?? '').trim().toLowerCase()
  if (needle === '') return false
  return searchableNames({ profile, viewer }).some((name) => name.toLowerCase().includes(needle))
}

/**
 * Check the resolver against every name-use rule, without needing a live store. Returns a list of problems, empty when
 * the resolver honours the rules. A legal-document surface must always use the legal name and never carry pronouns or a
 * pronunciation, whatever the person's visibility; a chosen-name surface must use the chosen name when the person has
 * set one and their visibility reaches the surface's audience, and the legal name otherwise.
 */
export const validateDisplayNameResolver = () => {
  const problems = []
  const legalName = 'Alex Legal'
  const base = {
    personId: 'SYN-CHECK-00001',
    names: {
      legal: { full: legalName, given: 'Alex', family: 'Legal' },
      former: [{ full: 'Alex Former', until: '2020-01-01' }],
      chosen: { state: 'provided', value: 'Ari' },
      pronunciation: { text: 'AL-eks' },
    },
    pronouns: { state: 'provided', value: { kind: 'listed', sets: ['they-them'] } },
  }
  const everyone = { chosenName: 'everyone', pronouns: 'everyone', pronunciation: 'everyone', shareWithProxy: true }
  const onlyMe = { chosenName: 'only-me', pronouns: 'only-me', pronunciation: 'only-me', shareWithProxy: false }

  for (const context of DISPLAY_NAME_CONTEXTS) {
    const rule = NAME_USE_RULES[context]
    const open = resolveDisplayName({ profile: { ...base, visibility: everyone }, context })
    const closed = resolveDisplayName({ profile: { ...base, visibility: onlyMe }, context })
    if (rule.legalOnly) {
      if (open.nameKind !== 'legal' || open.displayName !== legalName) problems.push(`${context} is a legal-document surface but did not use the legal name.`)
      if (open.pronouns || open.pronunciation) problems.push(`${context} is a legal-document surface but carried pronouns or a pronunciation.`)
    } else {
      if (open.nameKind !== 'chosen' || open.displayName !== base.names.chosen.value) problems.push(`${context} should use the chosen name when visibility is widest, but used the legal name.`)
      // A surface addressed to the person (audience `self`) always shows the chosen name to them, so only wider
      // audiences fall back to the legal name when the person keeps the chosen name private.
      if (rule.audience !== 'self' && closed.nameKind !== 'legal') problems.push(`${context} should fall back to the legal name when the person keeps the chosen name private.`)
      if (rule.showsPronouns && !open.pronouns) problems.push(`${context} shows pronouns but did not return them when the person shares them.`)
      if (!rule.showsPronouns && open.pronouns) problems.push(`${context} does not show pronouns but returned them.`)
    }
  }
  return problems
}

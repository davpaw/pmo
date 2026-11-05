/**
 * How a proxy is identified (step 3.4.7, decided 2026-11-04).
 *
 * A proxy is a parent, guardian or sponsor a student authorizes. They have neither a student nor a staff record, so
 * person matching (person-match.js) signs them in with no record, and an identity provider's subject is opaque: a student
 * cannot know it, so a student cannot name a real person by sign-in id. Today an authorization names a sign-in id, which
 * works only for the simulated people.
 *
 * Decided: the student invites the proxy by email address. The platform holds the invitation, and links it at the
 * proxy's first sign-in when the provider-verified email matches the invited address exactly. The college publishes no
 * proxy records, and the student never types an opaque id. The build is step 3.4.8.
 *
 * Why not the others. A published proxy record would make the college collect and keep parents' contact details it does
 * not hold today, and the student could not authorize anyone the college had not entered. A provider-verified address the
 * student types is the same comparison as an invitation, but with no invitation to expire, cancel or count, so an
 * address typed once would link whoever later signs in with it.
 */
export const PROXY_IDENTITY = Object.freeze({
  method: 'student-invites-by-email',
  decidedOn: '2026-11-04',
  buildStep: '3.4.8',

  /** The only thing that links a signed-in person to an invitation, and the only moment it can happen. */
  link: Object.freeze({
    when: 'At the proxy\'s sign-in, on the request that carries their provider-verified email.',
    needs: 'The provider says the email is verified, and it equals the invited address by the person-match comparison: the whole address, case-folded, nothing trimmed, no "+tag" removed, no Unicode folding.',
    binds: 'The signed-in id of that person to that one authorization, once. The invitation is then spent: a later sign-in by another identity with the same address does not link.',
    neverWhen: Object.freeze(['the email is missing or unverified', 'the address differs in any way beyond case', 'the person is the student who invited', 'the invitation has expired or was withdrawn']),
    failure: 'Closed: nothing is linked, and the person simply has no authorization. No response says whether an invitation exists.',
  }),

  /** What the authorization store holds for an invitation, until it links. */
  stored: Object.freeze({
    invitation: Object.freeze(['the authorization id', 'the student\'s id', 'the invited address in comparable form', 'the relationship, the purpose and the records, as signed', 'created and expiry times', 'status: pending, linked, expired or withdrawn']),
    afterLink: Object.freeze(['the proxy\'s signed-in id', 'the time it linked']),
    expiresAfterDays: 30,
    pendingCountsTowardLimit: 'A pending invitation counts toward the 20 active authorizations a student may hold, so invitations cannot be used to probe for addresses.',
  }),

  /** What is never held, or never leaves the authorization store. */
  neverIn: Object.freeze({
    ledger: Object.freeze(['the invited email', 'the typed name', 'the purpose']),
    accessLog: Object.freeze(['the invited email']),
    college: 'Nothing about a proxy is imported from, or published by, the college.',
    notification: 'The platform sends no email in this build. The student tells the proxy to sign in; a notice through the notification provider is a later choice (7.3.7).',
  }),

  /** Who can see what. */
  visibility: Object.freeze({
    student: 'Their own invitations and authorizations, with the address they typed and its status.',
    proxy: 'Nothing before they link. After, only the authorization they were given: the student, the records, the purpose and the end date. Never the address, and never another student\'s invitations.',
    staff: 'No invited email. Staff and the registrar see no proxy invitations.',
    auditor: 'The ledger entries: ids, record ids and times only.',
    dataSteward: 'Nothing: an invited address is not a record, so it is not in the match report.',
  }),

  /** Cases to hold in the build rather than discover later. */
  risks: Object.freeze([
    'A proxy whose email also belongs to a student or staff record signs in as that record, not as a no-record person; the link binds the signed-in id, so the sibling case needs its own test.',
    'An invitation to a shared mailbox links whoever signs in with that verified address; the student chooses the address and signs for it.',
    'A proxy whose address changes at the identity provider stops matching and must be invited again.',
  ]),
})

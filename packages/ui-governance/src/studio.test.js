import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { renderStudio, renderStudioBanner, renderStudioDrafts, renderStudioFindings, renderStudioHistory, renderStudioLab, renderStudioLibrary, renderStudioReview } from './views.js'
import { POLICIES, flaggedAt, flippedCases, policyById, simulatePolicy } from './policies.js'
import { effectOf, interpretRequest } from './policy-assistant.js'
import { POLICY_COPY, studioMessages } from './studio-copy.js'

// Step 8.20.5: the studio overview says what it is showing, who owns each policy, since when and what changed, in two languages.
const state = (preferences = {}, drafts = []) => ({ role: 'author', drafts, preferences, platform: { mode: 'live' }, policies: POLICIES.map((entry) => ({ id: entry.id, version: entry.version, value: entry.param.value })) })
const meta = { grants: { author: ['policy.author'], reviewer: ['policy.review'] } }
const page = (preferences, drafts, role = 'author') => toHtml(renderStudio({ ...state(preferences, drafts), role }, meta))

test('the banner says the data is synthetic and that nothing is published, in both languages', () => {
  assert.match(toHtml(renderStudioBanner(state())), /data-source="synthetic"[^>]*>Synthetic standalone demonstration; no server policy is published\./)
  assert.match(toHtml(renderStudioBanner(state({ language: 'es-US' }))), /Demostración independiente con datos sintéticos/)
})

test('every policy shows its owner, the date it took effect, recent changes and the replay at today\'s value', () => {
  const out = page()
  for (const owner of ['Provost office', 'Registrar', 'Enrollment office']) assert.match(out, new RegExp(`Owner: ${owner}`))
  assert.match(out, /Owner: Provost office\. In force since Aug 15, 2026\./)
  assert.match(out, /Aug 15, 2026: Policy author changed the value from 20 to 18 \(version 3\)\./)
  assert.match(out, /Sep 1, 2026: Policy author set the first value, 24 \(version 1\)\./)
  const overload = POLICIES[0]
  assert.match(out, new RegExp(`At the current limit, ${flaggedAt(overload, 18)} of 60 past load requests were held for review\\.`))
})

test('the guard badge is explained and the authority kinds have a plain gloss', () => {
  const out = page()
  assert.match(out, /Guard policy/)
  assert.match(out, /Every change needs two reviewers\./)
  assert.match(out, /Institution policy: applies across the whole institution/)
  assert.match(out, /Unit policy: applies to one department or office/)
})

test('Spanish shows the same screen with dates, numbers and plurals in Spanish', () => {
  const out = page({ language: 'es-US', locale: 'es-US' })
  assert.match(out, /Estudio de políticas/)
  assert.match(out, /Responsable: Registro académico\. Vigente/)
  assert.match(out, /Vigente desde 15 ago 2026\./)
  assert.match(out, /1 crédito|18 créditos/)
  assert.match(out, /Política de salvaguarda/)
  assert.match(out, /Iniciar un borrador/)
  assert.doesNotMatch(out, /Start a draft|Policies in force/)
})

test('the Spanish and English catalogs have the same keys, and no sample policy lacks wording in either language', () => {
  const ids = POLICIES.map((policy) => policy.id)
  for (const language of ['en', 'es']) assert.deepEqual(Object.keys(POLICY_COPY[language]).sort(), ids.slice().sort())
  for (const id of ids) {
    for (const field of ['replayTitle', 'now', 'after', 'preview', 'owner']) assert.ok(POLICY_COPY.en[id][field] && POLICY_COPY.es[id][field], `${id}.${field}`)
  }
  const en = studioMessages({}), es = studioMessages({ language: 'es-US' })
  for (const policy of POLICIES) for (const field of ['name', 'summary', 'objective', 'label']) assert.ok(es.policyText(policy)[field] && en.policyText(policy)[field])
  // Same message keys: ask for each in both languages; a missing Spanish key would fall back to English text.
  for (const key of ['banner', 'subAuthor', 'guardGloss', 'authority.unit', 'wordsHint', 'proposalNote', 'check.broken', 'needs', 'refuse.UNSUPPORTED_CONDITION', 'refuse.NO_POLICY', 'effectHeading', 'effectCited', 'takeProposal', 'p.pol-overload.effect', 'cue.standing']) {
    assert.notEqual(toHtml(es.m(key, { count: 2, words: 'x', top: 1, cue: 'x', min: 1, max: 2, from: 'x', to: 'y', total: 5, before: 1, after: 2, changed: 1, date: 'd' })), toHtml(en.m(key, { count: 2, words: 'x', top: 1, cue: 'x', min: 1, max: 2, from: 'x', to: 'y', total: 5, before: 1, after: 2, changed: 1, date: 'd' })), key)
  }
})

test('a proposal shows the words escaped and the effect as a preview; a recorded draft cites its simulation (8.20.17)', () => {
  const policy = POLICIES[1]
  const draft = { id: 'd1', policyId: policy.id, currentValue: 12, newValue: 20, status: 'proposed', approvals: [], required: 2, timeline: [], origin: 'assistant', statedChange: 'allow 20 <b>credits</b>', assessment: null, simulation: null, baseVersion: 2 }
  const out = page({}, [draft])
  assert.match(out, /data-origin="assistant"/)
  assert.match(out, /allow 20 &lt;b&gt;credits&lt;\/b&gt;/)
  assert.doesNotMatch(out, /<b>credits<\/b>/)
  assert.match(out, /Transfers above 20 credits would be held for review instead of transfers above 12 credits\./)
  assert.match(out, /data-effect-recorded="no"/)
  assert.match(out, /Take this proposal as my draft/)
  assert.doesNotMatch(out, /data-action="(simulate|submit|publish)-draft"/, 'a proposal has no simulate, submit or publish control')
  const recorded = page({}, [{ ...draft, status: 'simulated', origin: 'assistant', simulation: { total: 48, before: 5, after: 3, changed: 2, direction: 'looser', newValue: 20, at: '2026-10-18T14:00:00.000Z' } }])
  assert.match(recorded, /data-effect-recorded="yes"/)
  assert.match(recorded, /Simulation cited: 48 past cases replayed, recorded Oct 18, 2026\./)
  assert.match(recorded, /5 were held and 3 would be held; 2 requests would be treated differently/)
  const spanish = page({ language: 'es-US' }, [{ ...draft, status: 'simulated', simulation: { total: 48, before: 5, after: 3, changed: 2, direction: 'looser', newValue: 20, at: '2026-10-18T14:00:00.000Z' } }])
  assert.match(spanish, /Las transferencias por encima de 20 créditos quedarían retenidas para revisión, en lugar de las que superan 12 créditos\./)
  assert.match(spanish, /Simulación citada: 48 casos pasados reproducidos, registrada el \d{1,2} \w+\.? 2026|registrada el 18/)
})

test('the assistant reading finds one policy and one number and refuses everything else with a reason (8.20.17)', () => {
  assert.deepEqual(interpretRequest('raise the credit overload limit to 20'), { ok: true, policyId: 'pol-overload', value: 20, words: 'raise the credit overload limit to 20' })
  assert.equal(interpretRequest('accept 15 transfer credits without review').policyId, 'pol-transfer')
  assert.equal(interpretRequest('give people 48 hours to answer a waitlist offer').value, 48)
  assert.equal(interpretRequest('subir el límite de sobrecarga a 20').policyId, 'pol-overload')
  assert.equal(interpretRequest('change the overload limit from 18 to 21').value, 21)
  assert.deepEqual(interpretRequest('allow 20 credits for seniors in good standing'), { ok: false, code: 'UNSUPPORTED_CONDITION', cue: 'standing' })
  assert.equal(interpretRequest('raise overload to 20 only for athletes').code, 'UNSUPPORTED_CONDITION')
  assert.equal(interpretRequest('permitir 20 créditos si el promedio es alto').cue, 'grades')
  assert.equal(interpretRequest('make it better').code, 'NO_POLICY')
  assert.equal(interpretRequest('change the overload limit').code, 'NO_VALUE')
  assert.equal(interpretRequest('overload limit 19 or 20').code, 'AMBIGUOUS_VALUE')
  assert.equal(interpretRequest('overload limit to 99').code, 'OUT_OF_RANGE')
  assert.equal(interpretRequest('').code, 'EMPTY')
})

test('the effect figures come from the recorded simulation when there is one and from a preview when there is not (8.20.17)', () => {
  const policy = policyById('pol-overload')
  const draft = { currentValue: 18, newValue: 20 }
  const preview = effectOf(policy, draft)
  assert.equal(preview.recorded, false)
  assert.deepEqual({ ...preview, at: undefined }, { ...effectOf(policy, { ...draft, simulation: { ...simulatePolicy(policy, 18, 20), at: 'x' } }), at: undefined, recorded: false })
  assert.equal(effectOf(policy, { ...draft, simulation: { ...simulatePolicy(policy, 18, 20), at: 'x' } }).recorded, true)
})

// Step 8.20.6: the My drafts tab lists this author's drafts, says what each changes and who reviews it, and never publishes.
const mineDraft = (extra = {}) => ({ id: 'd1', policyId: 'pol-overload', authorRole: 'author', baseVersion: 3, currentValue: 18, newValue: 20, status: 'draft', approvals: [], required: null, timeline: [{ at: '2026-10-18T14:00:00.000Z', label: 'x' }], simulation: null, assessment: null, ...extra })
const drafts = (preferences, list, role = 'author') => toHtml(renderStudioDrafts({ ...state(preferences, list), role }, meta))

test('My drafts names the tab, marks the data synthetic and says how to start a draft when there are none', () => {
  const out = drafts({}, [])
  assert.match(out, /<h1>My drafts<\/h1>/)
  assert.match(out, /data-sample="synthetic"/)
  assert.match(out, /You have no drafts yet\. To start one, open the Policy studio overview/)
  assert.match(out, /data-action="navigate" data-route="studio"/)
  assert.match(drafts({ language: 'es-US' }, []), /<h1>Mis borradores<\/h1>[\s\S]*Aún no tienes borradores/)
})

test('a draft shows current and proposed values, state, last change and the reviewers it needs, and has no publish or submit control', () => {
  const out = drafts({ timeZone: 'UTC' }, [mineDraft()])
  assert.match(out, /Current value<\/dt><dd>18 credits/)
  assert.match(out, /Proposed value<\/dt><dd>20 credits/)
  assert.match(out, /Last change<\/dt><dd>Oct 18, 2026, 2:00 PM/)
  assert.match(out, /Sample draft/)
  assert.match(out, /set when you run the simulation/)
  assert.match(out, /A policy reviewer other than you must approve it/)
  assert.doesNotMatch(out, /data-action="(publish|submit)-draft"|data-form="review"/)
  const simulated = drafts({}, [mineDraft({ status: 'in-review', required: 2, approvals: [{ role: 'reviewer', by: 'R', note: 'n' }] })])
  assert.match(simulated, /Needs 2 reviewers\./)
  assert.match(simulated, /1 of 2 recorded\./)
})

test('only the drafts written by this role are listed, newest first, and Spanish formats the values', () => {
  const out = drafts({}, [mineDraft({ id: 'a1', newValue: 19 }), mineDraft({ id: 'b1', policyId: 'pol-transfer', currentValue: 12, newValue: 14, authorRole: 'reviewer' }), mineDraft({ id: 'c1', newValue: 21 })])
  assert.match(out, /2 drafts of yours/)
  assert.ok(out.indexOf('data-draft="c1"') < out.indexOf('data-draft="a1"'))
  assert.doesNotMatch(out, /data-draft="b1"/)
  assert.match(drafts({ language: 'es-US' }, [mineDraft({ newValue: 1 })]), /Valor propuesto<\/dt><dd>1 crédito/)
})

test('a draft title escapes nothing from the author but a rejection note is escaped', () => {
  const out = drafts({}, [mineDraft({ status: 'rejected', rejection: { by: 'R', note: '<img src=x>' } })])
  assert.doesNotMatch(out, /<img/)
})

test('the connected My drafts catalogs have the same keys in both languages', () => {
  const en = studioMessages({}), es = studioMessages({ language: 'es-US' })
  for (const key of ['draftsPageTitle', 'draftsPageSub', 'draftsEmpty', 'draftsEmptyReviewer', 'draftSample', 'valueNow', 'valueProposed', 'lastChange', 'reviewersUnknown', 'reviewerRule', 'openDraft', 'cDraftsEmpty', 'cDraftsEmptyNoCreate', 'cNow', 'cProposed', 'cNoPredecessor', 'cChanges', 'cFromTo', 'cNoReviews', 'cOpenPacket']) {
    assert.notEqual(toHtml(es.m(key, { from: 1, to: 2, n: 1 })), toHtml(en.m(key, { from: 1, to: 2, n: 1 })), key)
  }
})

// Step 8.20.7: the Findings tab lists suggested gaps and conflicts, says they are not assessed, links to the policy and draft, never claims compliance.
const findings = (preferences, list = []) => toHtml(renderStudioFindings(state(preferences, list)))

test('Findings names the tab, says nothing is assessed and shows severity, policy, rule and source for each suggestion', () => {
  const out = findings({})
  assert.match(out, /<h1>Findings<\/h1>/)
  assert.match(out, /data-sample="synthetic"/)
  assert.match(out, /data-assessment="none"[^>]*>Not assessed\./)
  assert.match(out, /A mapped rule or a framework tag is not proof of coverage/)
  assert.match(out, /4 suggested findings/)
  assert.match(out, /Two policies set different credit limits/)
  assert.match(out, /Credit overload review sets 18 credits and Transfer credit review sets 12 credits/)
  for (const word of ['Severity', 'Policy', 'Rule involved', 'Source', 'Framework', 'Assessment date', 'Warning', 'Information', 'Suggested, not assessed']) assert.match(out, new RegExp(word), word)
  assert.match(out, /None recorded\. A framework tag would not prove coverage\./)
  assert.doesNotMatch(out, /compliant|is covered|data-action="(publish|submit)-draft"/)
})

test('a finding links to the policy and to the draft that concerns it, or says there is none', () => {
  assert.match(findings({}), /No draft concerns this finding yet\./)
  const out = findings({}, [mineDraft()])
  assert.match(out, /Draft for Credit overload review: Draft/)
  assert.match(out, /data-action="navigate" data-route="policy-drafts"/)
  assert.match(out, /data-action="navigate" data-route="studio"/)
})

test('Findings are in Spanish when the person prefers it and the connected catalogs have the same keys', () => {
  assert.match(findings({ language: 'es-US' }), /<h1>Hallazgos<\/h1>[\s\S]*No evaluado\.[\s\S]*4 hallazgos sugeridos[\s\S]*Dos políticas fijan límites de créditos distintos/)
  const en = studioMessages({}), es = studioMessages({ language: 'es-US' })
  for (const key of ['fndTitle', 'fndSub', 'fndNotAssessed', 'fndNone', 'fndSuggested', 'fndSeverity', 'fndRule', 'fndSource', 'fndFrameworkNone', 'fndSourceNone', 'fndDraftNone', 'fndOpenPolicy', 'fndStartDraft', 'fndConfirm', 'fndConflictTitle', 'fndNoSourceDetail', 'fndConnNote', 'fndConnNone', 'fndDraftLink', 'fndPolicyLink', 'fndSev.blocking', 'fndDraftLinkNote']) {
    assert.notEqual(toHtml(es.m(key, { count: 2, name: 'x', first: 'a', second: 'b', firstValue: 1, secondValue: 2 })), toHtml(en.m(key, { count: 2, name: 'x', first: 'a', second: 'b', firstValue: 1, secondValue: 2 })), key)
  }
})

// Step 8.20.8: the History tab lists published versions, compares two, shows an earlier date and offers a rollback only as a new draft.
const history = (preferences, extra = {}) => toHtml(renderStudioHistory({ ...state(preferences, []), historyAt: '', ...extra }, meta))

test('History names the tab and shows version, date, author, reviewers, reason and effect for each version', () => {
  const out = history({})
  assert.match(out, /<h1>History<\/h1>/)
  assert.match(out, /data-sample="synthetic"/)
  assert.match(out, /data-history="pol-transfer"/)
  assert.match(out, /Version 2/)
  assert.match(out, /2 reviewers approved/)
  assert.match(out, /A guard policy, so two reviewers approved it\./)
  assert.match(out, /First version: there is nothing earlier to compare with\./)
  assert.match(out, /An illustrative replay on sample cases, not a measured result\./)
  assert.match(out, /Version 1 beside version 2/)
  assert.match(out, /Only one version has been published, so there is nothing to compare\./)
  assert.match(out, /data-action="rollback-draft"/)
  assert.doesNotMatch(out, /data-action="(publish|submit)-draft"|undefined|NaN|\[object/)
})

test('History at an earlier date shows the version in force then and offers no rollback', () => {
  const out = history({}, { historyAt: '2026-03-01' })
  assert.match(out, /data-as-of="2026-03-01"/)
  assert.match(out, /In force on Mar 1, 2026: version 2, 20 credits\./)
  assert.match(out, /No version of this policy was in force on Mar 1, 2026\./)
  assert.match(out, /data-action="history-at-clear"/)
  assert.doesNotMatch(out, /data-action="rollback-draft"/)
})

test('History is in Spanish with the same keys, and a reviewer sees no rollback button', () => {
  assert.match(history({ language: 'es-US' }), /<h1>Historial<\/h1>[\s\S]*Inventario a fecha de[\s\S]*Versión 3/)
  const en = studioMessages({}), es = studioMessages({ language: 'es-US' })
  const keys = (['histTitle', 'histSub', 'histSampleNote', 'histAsOf', 'histAtLabel', 'histAtShow', 'histAtClear', 'histVersions', 'histPublished', 'histAuthor', 'histReviewers', 'histReason', 'histEffectFirst', 'histEffectNote', 'histCompare', 'histCompareOne', 'histChanged', 'histSame', 'histRollbackNote', 'histRollbackReader', 'hcNote', 'hcEmpty', 'hcRollbackNote', 'hcRollbackReader', 'hcRollbackHeading', 'hr.pol-overload.3', 'hr.pol-transfer.2', 'hr.pol-waitlist.1'])
  for (const key of keys) assert.notEqual(toHtml(es.m(key, { count: 2 })), toHtml(en.m(key, { count: 2 })), key)
  const reader = toHtml(renderStudioHistory({ ...state({}, []), role: 'reviewer', historyAt: '' }, meta))
  assert.doesNotMatch(reader, /data-action="rollback-draft"/)
  assert.match(reader, /Only a policy author can propose a rollback/)
})

// Step 8.20.9: the Policy library tab lists the sample policies with the same filters, the open filters, and distinct policies apart from versions.
const library = (preferences, libraryFilters = {}) => toHtml(renderStudioLibrary({ ...state(preferences, []), libraryFilters }))

test('the library names the tab, marks the data synthetic and shows owner, version, state, objective and source for each policy', () => {
  const out = library({})
  assert.match(out, /<h1>Policy library<\/h1>/)
  assert.match(out, /data-sample="synthetic"/)
  for (const id of ['pol-overload', 'pol-transfer', 'pol-waitlist']) assert.match(out, new RegExp(`data-library="${id}"`))
  assert.match(out, /Version 3 · active/)
  assert.match(out, /Provost office/)
  assert.match(out, /Protect students from loads they are unlikely to finish\./)
  assert.match(out, /No source recorded/)
  assert.match(out, /No filters are open\. Every sample policy is listed\./)
  assert.match(out, /3 policies match these filters\./)
  for (const name of ['search', 'groupBy', 'workspace', 'module', 'category', 'organization', 'jurisdiction', 'framework', 'duration', 'state', 'owner', 'at']) assert.match(out, new RegExp(`<label for="lib-${name}">`))
  assert.doesNotMatch(out, /data-action="(publish|submit)-draft"|undefined|NaN|\[object/)
})

test('library filters narrow the list, are listed by name, and group counts are not added together', () => {
  const out = library({}, { search: 'transfer', state: 'active' })
  assert.match(out, /<li data-filter="search">Search title, identifier, objective or source: transfer<\/li>/)
  assert.match(out, /1 policy matches these filters\./)
  assert.doesNotMatch(out, /data-library="pol-overload"/)
  const grouped = library({}, { groupBy: 'category' })
  assert.match(grouped, /enrollment \(2\)/)
  assert.match(grouped, /transfer-credit \(1\)/)
  assert.match(grouped, /Group totals must not be added together\./)
  assert.match(grouped, /<dt>Distinct policies<\/dt><dd>3<\/dd><dt>Versions<\/dt><dd>5<\/dd>/)
  assert.match(library({}, { framework: 'ferpa' }), /No sample policy matches these filters\./)
  assert.match(library({}, { at: '2026-03-01' }), /Version 2 · active/)
  assert.match(library({}, { at: '2026-03-01' }), /data-library="pol-overload"/)
  assert.match(library({}, { at: '2025-01-01' }), /scheduled/)
  assert.match(library({}, { search: '<b>x</b>' }), /&lt;b&gt;x&lt;\/b&gt;/)
})

test('the library is in Spanish with the same keys', () => {
  assert.match(library({ language: 'es-US' }), /<h1>Biblioteca de políticas<\/h1>[\s\S]*Sin fuente registrada[\s\S]*Revisión de sobrecarga de créditos/)
  assert.match(library({ language: 'es-US' }, { owner: 'Registro' }), /1 política coincide con estos filtros\./)
  const en = studioMessages({}), es = studioMessages({ language: 'es-US' })
  const keys = ['libTitle', 'libSub', 'libSampleNote', 'libFilters', 'libSearch', 'libGroupBy', 'libWorkspace', 'libModule', 'libCategory', 'libOrganization', 'libJurisdiction', 'libFramework', 'libDuration', 'libState', 'libOwner', 'libAt', 'libAll', 'libApply', 'libClear', 'libOpenFilters', 'libNoFilters', 'libMatch', 'libGroupNote', 'libEmpty', 'libVersion', 'libObjective', 'libSource', 'libEffective', 'libNotRecorded', 'libSourceNone', 'libDependsOn', 'libStartDraft', 'libAssist', 'libFilterNote']
  for (const key of keys) assert.notEqual(toHtml(es.m(key, { count: 2, version: 1 })), toHtml(en.m(key, { count: 2, version: 1 })), key)
})

// Step 8.20.10: the Review queue lists drafts waiting for review as a packet, with a required reason, the reviewers still needed and no form for the author.
const sim = (changed, direction = 'looser') => ({ total: 60, before: 5, after: 5 + changed, changed, direction })
const waiting = (over = {}) => ({
  id: 'draft-1', policyId: 'pol-overload', baseVersion: 3, currentValue: 18, newValue: 20, authorRole: 'author', status: 'in-review', required: 2, approvals: [], rejection: null,
  simulation: sim(7), assessment: { blocking: false, results: [{ id: 'guardrail', status: 'pass' }, { id: 'x', status: 'fail' }] }, submittedAt: '2026-12-10T12:00:00.000Z',
  timeline: [{ at: '2026-12-10T11:00:00.000Z', label: 'Started' }, { at: '2026-12-10T12:00:00.000Z', label: 'Submitted for review' }], ...over,
})
const review = (preferences, drafts, role = 'reviewer') => toHtml(renderStudioReview({ ...state(preferences, drafts), role }, meta))

test('the Review queue shows author, change, simulation, due date and the reviewers still needed for each waiting draft', () => {
  const out = review({}, [waiting()])
  assert.match(out, /<h1>Review queue<\/h1>/)
  assert.match(out, /data-sample="synthetic"/)
  assert.match(out, /1 draft is waiting for review\./)
  assert.match(out, /data-review="draft-1"/)
  assert.match(out, /<dt>Author<\/dt><dd>author<\/dd>/)
  assert.match(out, /<dt>Change<\/dt><dd>18 credits to 20 credits<\/dd>/)
  assert.match(out, /7 of 60 past cases would come out differently\./)
  assert.match(out, /<dt>Safeguard checks<\/dt><dd>1 of 2 hold\./)
  assert.match(out, /<dt>Decision due<\/dt><dd>Dec 15, 2026/)
  assert.match(out, /data-reviewers-needed="2"[^>]*><strong>2 more reviewers are needed\.<\/strong> 0 of 2 recorded\./)
  assert.doesNotMatch(out, /undefined|NaN|\[object/)
  assert.match(review({}, [waiting({ policyId: 'pol-transfer', currentValue: 12, newValue: 14 })]), /Guard policy/)
})

test('a reviewer decides with a required reason: approve, ask for changes or decline', () => {
  const out = review({}, [waiting()])
  assert.match(out, /<div class="field"><label for="rv-note-draft-1">Reason \(required, recorded in the audit trail\)<\/label><input id="rv-note-draft-1" name="note" type="text" maxlength="500" required/)
  for (const value of ['approve', 'changes', 'reject']) assert.match(out, new RegExp(`name="decision" value="${value}"`))
  assert.match(out, /Ask for changes/)
})

test('the author sees no decision form for their own draft, and a role without the grant only reads', () => {
  const own = review({}, [waiting()], 'author')
  assert.match(own, /data-review-own="draft-1"/)
  assert.match(own, /You wrote this draft, so you cannot review it\./)
  assert.doesNotMatch(own, /data-form="review"/)
  const stranger = toHtml(renderStudioReview({ ...state({}, [waiting({ authorRole: 'registrar' })]), role: 'author' }, meta))
  assert.match(stranger, /Your role cannot decide on drafts/)
  assert.doesNotMatch(stranger, /data-form="review"/)
  const done = review({}, [waiting({ approvals: [{ role: 'reviewer', by: 'Rev', note: 'ok', at: '2026-12-11T00:00:00.000Z' }] })])
  assert.match(done, /You have already reviewed this draft\./)
  assert.match(done, /1 more reviewer is needed\./)
})

test('the Review queue lists decided drafts with the reason, says when it is empty and states that an assistant never decides', () => {
  const empty = review({}, [])
  assert.match(empty, /No draft is waiting for review\./)
  assert.match(empty, /No draft has been decided yet\./)
  assert.match(empty, /never approves, declines or asks for changes/)
  const out = review({}, [
    waiting({ id: 'd2', status: 'rejected', rejection: { by: 'Rev', note: 'Too <b>loose</b>' } }),
    waiting({ id: 'd3', policyId: 'pol-waitlist', currentValue: 24, newValue: 36, status: 'draft', simulation: null, approvals: [], changeRequest: { by: 'Rev', note: 'Explain the date' } }),
    waiting({ id: 'd4', status: 'approved', approvals: [{ role: 'reviewer', note: 'Fine', by: 'Rev' }] }),
  ])
  assert.match(out, /Declined\. Reason: Too &lt;b&gt;loose&lt;\/b&gt;/)
  assert.match(out, /Changes requested\. Reason: Explain the date/)
  assert.match(out, /Approved\. Reason: Fine/)
  assert.match(out, /No review is waiting|No draft is waiting for review\./)
})

test('the Review queue is in Spanish with the same keys', () => {
  const out = review({ language: 'es-US', locale: 'es-US' }, [waiting()])
  assert.match(out, /<h1>Cola de revisión<\/h1>/)
  assert.match(out, /1 borrador espera revisión\./)
  assert.match(out, /Faltan 2 revisores\./)
  assert.match(out, /Pedir cambios/)
  const en = studioMessages({}), es = studioMessages({ language: 'es-US' })
  const keys = ['rvDueOn', 'rvOverdueSince', 'rvDueStoredNote', 'rvOverdueCount', 'rvDecidedConnHeading', 'rvDecidedConnEmpty', 'rvDecidedConnLine', 'rvDecidedConnMore', 'rvTitle', 'rvSub', 'rvSampleNote', 'rvWaiting', 'rvEmpty', 'rvAuthor', 'rvChange', 'rvSent', 'rvDue', 'rvSimulation', 'rvDueNote', 'rvNoSim', 'rvSimLine', 'rvChecks', 'rvGuard', 'rvStillNeeded', 'rvNoReviews', 'rvOwn', 'rvNotReviewer', 'rvAlready', 'rvReasonLabel', 'rvApprove', 'rvDecline', 'rvChangesAsk', 'rvAudit', 'rvDecidedHeading', 'rvDecidedEmpty', 'rvDecidedLine', 'rvOutcome.approved', 'rvOutcome.rejected', 'rvOutcome.published', 'rvOutcome.changes', 'rvNoReason', 'rvChangesBy', 'rvAssist', 'rvConnNote', 'rvConnEmpty', 'rvConnSim', 'rvConnNoSim', 'rvConnStale']
  for (const key of keys) assert.notEqual(toHtml(es.m(key, { count: 2, days: 2, changed: 1, total: 2, pass: 1, name: 'a', outcome: 'b', reason: 'c', by: 'd', note: 'e', direction: 'f', replayed: 1, unchanged: 1, looser: 1, stricter: 1, date: 'x', title: 't', decision: 'z' })), toHtml(en.m(key, { count: 2, days: 2, changed: 1, total: 2, pass: 1, name: 'a', outcome: 'b', reason: 'c', by: 'd', note: 'e', direction: 'f', replayed: 1, unchanged: 1, looser: 1, stricter: 1, date: 'x', title: 't', decision: 'z' })), key)
})

// Step 8.20.11: the Simulation lab replays a draft on past cases, shows before and after counts and the cases that change, and says it never publishes.
const run = (policyId, from, to, over = {}) => ({
  id: 'lab-1', policyId, baseVersion: 1, currentValue: from, newValue: to, authorRole: 'author', status: 'simulated', required: 2, approvals: [], rejection: null,
  simulation: simulatePolicy(policyById(policyId), from, to), assessment: { blocking: false, results: [] }, timeline: [{ at: '2026-12-10T11:00:00.000Z', label: 'Started' }], ...over,
})
const lab = (preferences, drafts, role = 'author') => toHtml(renderStudioLab({ ...state(preferences, drafts), role }, meta))

test('the Simulation lab names the tab, labels the run as sample data and says a simulation never publishes (8.20.11)', () => {
  const out = lab({}, [])
  assert.match(out, /<h1>Simulation lab<\/h1>/)
  assert.match(out, /data-sample="synthetic"/)
  assert.match(out, /synthetic past cases kept in this demonstration\. It is not live institutional data\./)
  assert.match(out, /A simulation never publishes a policy\./)
  assert.match(out, /cannot be sent for review until a simulation is recorded/)
  assert.match(out, /No draft is open\./)
  assert.match(out, /explain a run in plain words/)
  assert.match(out, /It only proposes: the author decides/)
})

test('a draft shows a value field limited to the allowed range, before and after counts and the cases that change with the reason', () => {
  const draft = run('pol-overload', 18, 21)
  const out = lab({}, [draft])
  assert.match(out, /data-lab="lab-1"/)
  assert.match(out, /<div class="field">\s*<label for="lab-value-lab-1">[^<]*\(15 to 24 credits\)<\/label>\s*<input id="lab-value-lab-1" name="value" type="number" inputmode="numeric" step="1" min="15" max="24" value="21"/)
  assert.match(out, /Sample data/)
  const sim = draft.simulation
  assert.match(out, new RegExp(`<dt>Cases that differ</dt><dd>${sim.changed}</dd>`))
  assert.match(out, /60 past cases replayed in this run\./)
  assert.match(out, /Run again with this value/)
  assert.match(out, /no longer flagged, because it is not above the new limit of 21 credits/)
  assert.match(out, /appears in its review packet/)
  assert.match(out, /can be sent for review from the Policy studio/)
  assert.doesNotMatch(out, /undefined|NaN|\[object/)
  const flips = flippedCases(policyById('pol-overload'), 18, 21)
  assert.equal(flips.reduce((sum, flip) => sum + flip.count, 0), sim.changed)
  assert.ok(flips.every((flip) => flip.outcome === 'released' && flip.value > 18 && flip.value <= 21))
  const stricter = flippedCases(policyById('pol-overload'), 18, 16)
  assert.ok(stricter.every((flip) => flip.outcome === 'flagged' && flip.value > 16 && flip.value <= 18))
  assert.deepEqual(flippedCases(policyById('pol-overload'), 18, 18), [])
})

test('a draft with no run says it cannot be sent for review, a reviewer only reads and a draft in review cannot be re-run here', () => {
  const none = lab({}, [run('pol-waitlist', 24, 36, { status: 'draft', simulation: null, assessment: null })])
  assert.match(none, /data-lab-norun="lab-1"/)
  assert.match(none, /cannot be sent for review until it is simulated/)
  assert.match(none, /Run on past cases/)
  const reader = lab({}, [run('pol-waitlist', 24, 36)], 'reviewer')
  assert.match(reader, /Your role cannot run simulations/)
  assert.doesNotMatch(reader, /data-form="lab-run"/)
  const locked = lab({}, [run('pol-waitlist', 24, 36, { status: 'in-review' })])
  assert.match(locked, /already past editing/)
  assert.doesNotMatch(locked, /data-form="lab-run"/)
  const blocked = lab({}, [run('pol-overload', 18, 21, { assessment: { blocking: true, results: [] } })])
  assert.match(blocked, /A safeguard check failed/)
  assert.doesNotMatch(blocked, /can be sent for review from the Policy studio/)
  assert.match(lab({}, [run('pol-overload', 18, 18)]), /No past case changes outcome at this value\./)
})

test('the Simulation lab is in Spanish with the same keys', () => {
  const out = lab({ language: 'es-US', locale: 'es-US' }, [run('pol-overload', 18, 21)])
  assert.match(out, /<h1>Laboratorio de simulación<\/h1>/)
  assert.match(out, /Datos de muestra/)
  assert.match(out, /Una simulación nunca publica una política\./)
  assert.match(out, /ya no se marca, porque no supera el nuevo límite de 21 créditos/)
  const en = studioMessages({}), es = studioMessages({ language: 'es-US' })
  const keys = ['labTitle', 'labSub', 'labSampleBadge', 'labSampleNote', 'labNoPublish', 'labRequired', 'labCount', 'labEmpty', 'labCases', 'labRun', 'labRunAgain', 'labValueNote', 'labNoRun', 'labAttached', 'labReady', 'labLocked', 'labReadOnly', 'labFlips', 'labFlipLine', 'labFlipNone', 'labAssist', 'labConnNote', 'labConnSim', 'labConnNoSim', 'labConnEmpty']
  const args = { count: 2, total: 2, value: 'v', outcome: 'o', replayed: 1, unchanged: 1, looser: 1, stricter: 1, date: 'x', title: 't', decision: 'z' }
  for (const key of keys) assert.notEqual(toHtml(es.m(key, args)), toHtml(en.m(key, args)), key)
  for (const key of ['labFlip.released', 'labFlip.flagged']) assert.notEqual(toHtml(es.m(key, { limit: 'x' })), toHtml(en.m(key, { limit: 'x' })), key)
})

// Step 8.20.16: an owner confirms or dismisses a suggested finding with a reason; a reader cannot; decided findings stay listed; a draft links back.
const ownerMeta = { grants: { author: ['policy.author'], reader: ['policy.review'] } }
const decide = (preferences, extra = {}, role = 'author') => toHtml(renderStudioFindings({ ...state(preferences, extra.drafts || []), role, findingDecisions: [], ...extra }, ownerMeta))
const decided = { id: 'conflict-pol-overload-pol-transfer', outcome: 'dismissed', reason: 'They are meant to differ.', role: 'author', by: 'Priya', at: '2026-10-18T14:00:00Z' }

test('an owner sees a required-reason form with confirm and dismiss; each suggestion cites the policies compared and the assistant origin', () => {
  const out = decide({})
  assert.match(out, /Open findings \(4\)/)
  assert.equal((out.match(/data-form="finding-decision"/g) || []).length, 4)
  assert.match(out, /<textarea id="fr-conflict-pol-overload-pol-transfer" name="reason" rows="2" required minlength="10"/)
  assert.match(out, /value="confirm"/);assert.match(out, /value="dismiss"/)
  assert.match(out, /data-origin="assistant">Proposed by the assistant by comparing: Credit overload review, Transfer credit review\./)
  assert.match(out, /Policies compared<\/dt><dd>Credit overload review, Transfer credit review/)
  assert.match(out, /does not say that any policy complies or does not comply/)
  assert.doesNotMatch(out, /is compliant|is covered/)
})
test('a reader without the author grant sees no decision form and is told an owner decides', () => {
  const out = decide({}, {}, 'reader')
  assert.doesNotMatch(out, /data-form="finding-decision"|finding-reopen|data-form="finding-draft"/)
  assert.match(out, /data-reader-note>Only a policy owner confirms or dismisses a finding\./)
  assert.doesNotMatch(toHtml(renderStudioFindings(state({}, []))), /data-form="finding-decision"/, 'no meta means no owner')
})
test('a dismissed finding moves to the decided list with who, when and why, and can be reopened', () => {
  const out = decide({}, { findingDecisions: [decided] })
  assert.match(out, /Open findings \(3\)/);assert.match(out, /Decided finding \(1\)/)
  assert.match(out, /data-decided="dismissed"/)
  assert.match(out, /data-decision="dismissed">[\s\S]*Dismissed[\s\S]*Decided by Priya on Oct 18, 2026/)
  assert.match(out, /Reason: They are meant to differ\./)
  assert.match(out, /data-action="finding-reopen" data-id="conflict-pol-overload-pol-transfer"/)
  assert.match(decide({ language: 'es-US' }, { findingDecisions: [decided] }), /Hallazgo decidido \(1\)[\s\S]*Descartado[\s\S]*Decidido por Priya el [\s\S]*Motivo: They are meant to differ\./)
})
test('a confirmed finding offers one draft form for each policy compared, prefilled with the other limit, and links back once started', () => {
  const confirmed = { ...decided, outcome: 'confirmed', reason: 'The limits should match.' }
  const out = decide({}, { findingDecisions: [confirmed] })
  assert.equal((out.match(/data-form="finding-draft"/g) || []).length, 2)
  assert.match(out, /data-form="finding-draft" data-id="conflict-pol-overload-pol-transfer" data-policy="pol-overload"/)
  assert.match(out, /Start a draft for Credit overload review/)
  const started = decide({}, { findingDecisions: [confirmed], drafts: [{ ...mineDraft(), findingId: confirmed.id }] })
  assert.doesNotMatch(started, /data-form="finding-draft"|finding-reopen/)
  assert.match(started, /A draft was started from this finding: Credit overload review, Draft\./)
  assert.match(toHtml(renderStudioDrafts(state({}, [{ ...mineDraft(), findingId: confirmed.id }]), ownerMeta)), /data-from-finding="conflict-pol-overload-pol-transfer">Started from the finding: Two policies set different credit limits/)
})
test('the decision copy has the same keys in both languages', () => {
  const en = studioMessages({}), es = studioMessages({ language: 'es-US' })
  for (const key of ['fndOpenHeading', 'fndOpenNone', 'fndDecidedHeading', 'fndDecidedNone', 'fndAssistant', 'fndCompared', 'fndReason', 'fndReasonHint', 'fndConfirmButton', 'fndDismissButton', 'fndReaderNote', 'fndDecisionHeading', 'fnd.confirmed', 'fnd.dismissed', 'fndDecidedBy', 'fndReasonLine', 'fndReopen', 'fndReopenNote', 'fndStartHeading', 'fndStartNote', 'fndDraftValue', 'fndDraftFor', 'fndDraftStarted', 'fndFromFinding', 'fndSeeFinding', 'fndStartButton', 'fndBlockingNote', 'fndOpenDrafts']) {
    const params = { count: 2, policies: 'a', by: 'b', date: 'c', reason: 'd', name: 'e', status: 'f', title: 'g' }
    assert.notEqual(toHtml(es.m(key, params)), toHtml(en.m(key, params)), key)
    assert.doesNotMatch(toHtml(es.m(key, params)), /\{|\}/, key)
  }
})

test('governance labels retain literal entities in a nested finding reason', () => {
  const copy = studioMessages({ language: 'en-US' })
  const reason = 'A &lt; B & "C"'
  assert.ok(copy.s('fndReasonLine', { reason }).includes(reason))
})

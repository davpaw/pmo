import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { renderStudio, renderStudioBanner, renderStudioDrafts, renderStudioFindings, renderStudioHistory, renderStudioLibrary } from './views.js'
import { POLICIES, flaggedAt, proposalFromWords } from './policies.js'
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
  for (const key of ['banner', 'subAuthor', 'guardGloss', 'authority.unit', 'wordsHint', 'proposalNote', 'check.broken', 'needs']) {
    assert.notEqual(toHtml(es.m(key, { count: 2, words: 'x', top: 1 })), toHtml(en.m(key, { count: 2, words: 'x', top: 1 })), key)
  }
})

test('a draft proposed from words shows the words escaped, says only the value is applied and keeps the reviewer count', () => {
  const policy = POLICIES[1]
  const draft = { id: 'd1', policyId: policy.id, currentValue: 12, newValue: 20, status: 'simulated', approvals: [], required: 2, timeline: [], origin: 'words', statedChange: 'allow 20 <b>credits</b>', assessment: null, simulation: { total: 48, before: 5, after: 3, changed: 2, direction: 'looser' }, baseVersion: 2 }
  const out = page({}, [draft])
  assert.match(out, /data-origin="words"/)
  assert.match(out, /allow 20 &lt;b&gt;credits&lt;\/b&gt;/)
  assert.doesNotMatch(out, /<b>credits<\/b>/)
  assert.match(out, /Needs 2 reviewers\./)
  assert.match(out, /Only the value is applied/)
})

test('proposalFromWords finds the policy and the one number, and refuses anything else', () => {
  assert.deepEqual(proposalFromWords('allow 20 credits for seniors in good standing'), { policyId: 'pol-overload', value: 20, words: 'allow 20 credits for seniors in good standing' })
  assert.equal(proposalFromWords('accept 15 transfer credits without review').policyId, 'pol-transfer')
  assert.equal(proposalFromWords('give people 48 hours to answer a waitlist offer').value, 48)
  assert.equal(proposalFromWords('subir el límite de sobrecarga a 20').policyId, 'pol-overload')
  assert.equal(proposalFromWords('make it better'), null)
  assert.equal(proposalFromWords('change the overload limit'), null)
  assert.equal(proposalFromWords(''), null)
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

import {POLICY_FINDING_VERSION} from '../../../src/contracts/policy-assurance.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {toHtml} from '@highered/shared-ui'
import {renderPolicyDrafts,renderPolicyReport,renderPolicyFindings,policyAuthoringBindings} from './policy-authoring.js'
const state={route:'policy-review',actor:{id:'reviewer'},preferences:{language:'en',locale:'de-DE',timeZone:'UTC'},viewState:{editDraftId:'d'}}
const draft={id:'d',revision:2,status:'in_review',author:{id:'author'},policy:{id:'p',title:'Policy <script>',version:2,metadata:{sources:[]}},requiredReviews:2,reviews:[],assuranceStale:false,capabilities:{write:false,actions:['review']}}
test('independent review packet shows source/scope and comparison evidence but no author or publication controls',()=>{
 const page=toHtml(renderPolicyDrafts({drafts:[draft]},state))
 assert.match(page,/Independent review packet|Previous published version|Candidate version/)
 assert.match(page,/data-form="policy-independent-review"/)
 assert.doesNotMatch(page,/data-form="policy-source-editor"|data-operation="publish"|<script>/)
 const stale=toHtml(renderPolicyDrafts({drafts:[{...draft,assuranceStale:true,capabilities:{actions:[]}}]},state))
 assert.doesNotMatch(stale,/data-form="policy-independent-review"/)
})
test('reports retain unknown coverage, bounds, independent decision dimensions and safe traces',()=>{
 const report={id:'pinned',mode:'prospective-effective-dates',pins:{at:'2030-01-01'},coverage:{status:'unknown'},bounds:{resultsTruncated:true},unassessed:['External obligations'],results:[{id:'case',at:'2030-01-01',scope:{organizationId:'north'},before:{requiredConsents:[]},after:{requiredConsents:['records'],approverRoles:['registrar']},changes:{dimensions:{requiredConsents:'changed',approverRoles:'changed'}},trace:[{explanation:'<img onerror=bad>'}]}]}
 const page=toHtml(renderPolicyReport(report,state));assert.match(page,/unknown|results Truncated|registrar|records/);assert.doesNotMatch(page,/<img/)
 assert.match(toHtml(renderPolicyFindings({schemaVersion:POLICY_FINDING_VERSION,rows:[],at:'2030-01-01',coverage:'unassessed'},state)),/does not establish that there are no issues/)
})
test('opening a review packet preserves review context rather than hiding the draft as another author’s work',()=>{
 const routes=[],store={getState:()=>state,setViewState:()=>({ok:true}),navigate:route=>routes.push(route)}
 policyAuthoringBindings.click['policy-edit-draft'](store,{dataset:{id:'d'}})
 assert.deepEqual(routes,['policy-review'])
})

test('policy source editor keeps draft id immutable once created', async () => {
	const form = {
		dataset: { id: 'draft-1', revision: '2', policyId: 'policy-1', policyVersion: '1' },
		elements: {
			namedItem: (key) => ({
				value: ({
					id: 'changed-id',
					title: 'Title',
					objective: 'Objective',
					explanation: 'Explanation',
					kind: 'consent',
					effect: 'require_consent',
					authority: 'institution',
					effectiveFrom: '2030-01-01',
					effectiveUntil: '',
					changeNote: 'note',
					consentScope: 'records-release',
					approverRole: '',
					metadata: '{}',
					conditions: '[]',
					appliesTo: '{}',
				}[key] ?? ''),
			}),
		},
		querySelector: () => ({ textContent: '', focus: () => {} }),
	}
	const store = {
		getState: () => ({
			preferences: { language: 'en' },
			resources: { 'policy-workspace': { data: { drafts: [{ id: 'draft-1', policy: { id: 'policy-1' } }] } } },
			detail: { data: { rows: [] } },
		}),
		setViewState: () => ({ ok: true }),
		change: async () => ({ status: 201 }),
	}
	const result = await policyAuthoringBindings.submit['policy-source-editor'](store, form)
	assert.equal(result.code, 'IMMUTABLE_ID')
})

test('policy source editor blocks local conflicts in overlapping workflow scope', async () => {
	const metadata = JSON.stringify({
		schemaVersion: '2026-12-04.policy-inventory.v1',
		institutionId: 'college',
		organizationIds: ['campus-north'],
		includeDescendants: true,
		ownerId: 'registrar',
		workspaceIds: ['records'],
		moduleIds: ['records'],
		categories: ['privacy'],
		frameworks: ['ferpa'],
		jurisdictions: ['us'],
		roles: ['registrar'],
		populations: ['students'],
		dataClasses: ['directory'],
		duration: 'ongoing',
		enforcement: 'mapped',
		reviewBy: '2027-01-01',
		timezone: 'UTC',
		sources: [{ id: 'src', reference: 'source://approved', section: '1.2', approvedBy: 'gc' }],
		relationship: { mode: 'accumulate' },
		allowOverride: false,
		ruleMappings: [],
	})
	const conditions = JSON.stringify([{ source: { path: 'request.amount' }, operator: 'gte', value: 1000 }])
	const form = {
		dataset: { id: '', policyId: 'allow-1', policyVersion: '1' },
		elements: {
			namedItem: (key) => ({
				value: ({
					id: 'deny-1',
					title: 'Deny',
					objective: 'Objective',
					explanation: 'Explanation',
					kind: 'eligibility',
					effect: 'deny',
					authority: 'institution',
					effectiveFrom: '2030-01-01',
					effectiveUntil: '',
					changeNote: 'note',
					consentScope: '',
					approverRole: '',
					metadata,
					conditions,
					appliesTo: JSON.stringify({ workUnitIds: ['records.release'] }),
				}[key] ?? ''),
			}),
		},
		querySelector: () => ({ textContent: '', focus: () => {} }),
	}
	const existing = {
		id: 'draft-allow',
		policy: {
			id: 'allow-1',
			title: 'Allow',
			objective: 'Objective',
			explanation: 'Explanation',
			kind: 'eligibility',
			effect: 'allow',
			authority: 'institution',
			effectiveFrom: '2030-01-01',
			appliesWhen: 'conditions_met',
			conditions: [{ source: { path: 'request.amount' }, operator: 'gte', value: 1000 }],
			appliesTo: { workUnitIds: ['records.release'] },
			metadata: JSON.parse(metadata),
			schemaVersion: '2026-10-17.policy.v1',
			version: 1,
			dependsOn: [],
		},
	}
	const store = {
		getState: () => ({
			preferences: { language: 'en' },
			resources: { 'policy-workspace': { data: { drafts: [existing] } } },
			detail: { data: { rows: [] } },
		}),
		setViewState: () => ({ ok: true }),
		change: async () => ({ status: 201 }),
	}
	const result = await policyAuthoringBindings.submit['policy-source-editor'](store, form)
	assert.equal(result.code, 'POLICY_CONFLICT')
})

test('policy source editor renders visual logic builder controls', () => {
	const authorState = {
		route: 'policy-drafts',
		actor: { id: 'author' },
		preferences: { language: 'en', locale: 'en-US', timeZone: 'UTC' },
		viewState: {},
	}
	const body = {
		context: {
			canCreate: true,
			organizations: [{ id: 'campus', institutionId: 'college', actions: ['write'] }],
			taxonomy: { categories: ['privacy'] },
		},
		drafts: [],
	}
	const page = toHtml(renderPolicyDrafts(body, authorState))
	assert.match(page, /Visual logic builder/)
	assert.match(page, /name="builderRoot"/)
	assert.match(page, /name="builderOperator1"/)
})

test('policy source editor accepts visual logic builder conditions without relying on raw JSON conditions', async () => {
	let lastBody = null
	const form = {
		dataset: { id: '', policyId: 'new-policy', policyVersion: '1' },
		elements: {
			namedItem: (key) => ({
				value: ({
					id: 'logic-policy',
					title: 'Logic policy',
					objective: 'Objective',
					explanation: 'Explanation',
					kind: 'eligibility',
					effect: 'deny',
					authority: 'institution',
					effectiveFrom: '2030-01-01',
					effectiveUntil: '',
					changeNote: 'note',
					consentScope: '',
					approverRole: '',
					metadata: JSON.stringify({
						schemaVersion: '2026-12-04.policy-inventory.v1',
						institutionId: 'college',
						organizationIds: ['campus-north'],
						includeDescendants: true,
						ownerId: 'registrar',
						workspaceIds: ['records'],
						moduleIds: ['records'],
						categories: ['privacy'],
						frameworks: ['ferpa'],
						jurisdictions: ['us'],
						roles: ['registrar'],
						populations: ['students'],
						dataClasses: ['directory'],
						duration: 'ongoing',
						enforcement: 'mapped',
						reviewBy: '2027-01-01',
						timezone: 'UTC',
						sources: [{ id: 'src', reference: 'source://approved', section: '1.2', approvedBy: 'gc' }],
						relationship: { mode: 'accumulate' },
						allowOverride: false,
						ruleMappings: [],
					}),
					conditions: 'not-valid-json',
					appliesTo: JSON.stringify({ workUnitIds: ['records.release'] }),
					builderRoot: 'AND',
					builderSource1: 'request.amount',
					builderOperator1: '>',
					builderValue1: '1000',
					builderSource2: 'request.channel',
					builderOperator2: 'IN',
					builderValue2: '["manual","api"]',
				}[key] ?? ''),
			}),
		},
		querySelector: () => ({ textContent: '', focus: () => {} }),
	}
	const store = {
		getState: () => ({
			preferences: { language: 'en' },
			resources: { 'policy-workspace': { data: { drafts: [] } } },
			detail: { data: { rows: [] } },
		}),
		setViewState: () => ({ ok: true }),
		change: async (_path, body) => { lastBody = body; return { status: 201 } },
	}
	const result = await policyAuthoringBindings.submit['policy-source-editor'](store, form)
	assert.equal(result.status, 201)
	assert.deepEqual(lastBody.policy.conditions, [{ operator: 'AND', conditions: [
		{ source: { path: 'request.amount' }, operator: 'gt', value: 1000 },
		{ source: { path: 'request.channel' }, operator: 'in', value: ['manual', 'api'] },
	] }])
})

test('policy source editor supports nested group logic in visual builder', async () => {
	let lastBody = null
	const form = {
		dataset: { id: '', policyId: 'new-policy', policyVersion: '1' },
		elements: {
			namedItem: (key) => ({
				value: ({
					id: 'logic-policy-nested',
					title: 'Logic policy nested',
					objective: 'Objective',
					explanation: 'Explanation',
					kind: 'eligibility',
					effect: 'deny',
					authority: 'institution',
					effectiveFrom: '2030-01-01',
					effectiveUntil: '',
					changeNote: 'note',
					consentScope: '',
					approverRole: '',
					metadata: JSON.stringify({
						schemaVersion: '2026-12-04.policy-inventory.v1',
						institutionId: 'college',
						organizationIds: ['campus-north'],
						includeDescendants: true,
						ownerId: 'registrar',
						workspaceIds: ['records'],
						moduleIds: ['records'],
						categories: ['privacy'],
						frameworks: ['ferpa'],
						jurisdictions: ['us'],
						roles: ['registrar'],
						populations: ['students'],
						dataClasses: ['directory'],
						duration: 'ongoing',
						enforcement: 'mapped',
						reviewBy: '2027-01-01',
						timezone: 'UTC',
						sources: [{ id: 'src', reference: 'source://approved', section: '1.2', approvedBy: 'gc' }],
						relationship: { mode: 'accumulate' },
						allowOverride: false,
						ruleMappings: [],
					}),
					conditions: 'not-valid-json',
					appliesTo: JSON.stringify({ workUnitIds: ['records.release'] }),
					builderRoot: 'AND',
					builderGroup1Root: 'OR',
					builderTarget1: 'root',
					builderSource1: 'request.amount',
					builderOperator1: '>',
					builderValue1: '1000',
					builderTarget2: 'group1',
					builderSource2: 'request.channel',
					builderOperator2: 'IN',
					builderValue2: '["manual","api"]',
					builderTarget3: 'group1',
					builderSource3: 'request.override',
					builderOperator3: '=',
					builderValue3: 'true',
				}[key] ?? ''),
			}),
		},
		querySelector: () => ({ textContent: '', focus: () => {} }),
	}
	const store = {
		getState: () => ({
			preferences: { language: 'en' },
			resources: { 'policy-workspace': { data: { drafts: [] } } },
			detail: { data: { rows: [] } },
		}),
		setViewState: () => ({ ok: true }),
		change: async (_path, body) => { lastBody = body; return { status: 201 } },
	}
	const result = await policyAuthoringBindings.submit['policy-source-editor'](store, form)
	assert.equal(result.status, 201)
	assert.deepEqual(lastBody.policy.conditions, [{ operator: 'AND', conditions: [
		{ source: { path: 'request.amount' }, operator: 'gt', value: 1000 },
		{ operator: 'OR', conditions: [
			{ source: { path: 'request.channel' }, operator: 'in', value: ['manual', 'api'] },
			{ source: { path: 'request.override' }, operator: 'equals', value: true },
		] },
	] }])
})

test('a blank optional metadata editor omits metadata instead of sending invalid null', async () => {
  const values = { id: 'optional', title: 'Optional metadata', objective: 'Govern work', explanation: 'Allow reviewed work', kind: 'autonomy', effect: 'allow', authority: 'institution', effectiveFrom: '2030-01-01', changeNote: 'Create draft', conditions: '[]', appliesTo: '{}', metadata: 'null' }
  const form = { dataset: {}, elements: { namedItem: key => ({ value: values[key] || '' }) }, querySelector: () => ({ textContent: '', focus() {} }) }
  let sent
  const store = { getState: () => ({ preferences: {}, resources: {}, detail: {} }), setViewState: () => ({ ok: true }), change: async (path, body) => { sent = body; return { status: 201 } } }
  const result = await policyAuthoringBindings.submit['policy-source-editor'](store, form)
  assert.equal(result.status, 201)
  assert.equal(Object.hasOwn(sent.policy, 'metadata'), false)
})

// Step 8.20.6: the connected My drafts tab shows what each draft changes, when it last changed and who must review it.
const mine={id:'draft-1',revision:1,status:'in_review',displayState:'in_review',author:{id:'me'},updatedAt:'2026-10-18T14:00:00.000Z',changeNote:'Raise <b>limit</b>',policy:{id:'p',title:'Advisor review',version:3,effect:'require_approval',effectiveFrom:'2026-11-01',metadata:{sources:[]}},predecessor:{id:'p',title:'Advisor review',version:2,effect:'require_consent',effectiveFrom:'2026-01-01'},requiredReviews:2,reviews:[{actorId:'rev-1',decision:'approve'}],assuranceStale:false,capabilities:{write:true,actions:['revise','simulate']}}
const mineState=(preferences={})=>({route:'policy-drafts',actor:{id:'me'},preferences:{language:'en',locale:'en-US',timeZone:'UTC',...preferences},viewState:{}})
test('My drafts names the tab and lists state, last change, current and proposed fields and the reviews needed',()=>{
 const page=toHtml(renderPolicyDrafts({drafts:[mine,{...mine,id:'other',author:{id:'someone'}}],context:{canCreate:false}},mineState()))
 assert.match(page,/<h1>My drafts<\/h1>/)
 assert.match(page,/in_review/)
 assert.match(page,/Last change<\/dt><dd>Oct 18, 2026, 2:00 PM/)
 assert.match(page,/Version 2<\/dd>[\s\S]*Version 3<\/dd>/)
 assert.match(page,/Outcome<\/dt><dd>require_consent to require_approval/)
 assert.match(page,/Needs 2 reviewers\./)
 assert.match(page,/1 of 2 recorded\./)
 assert.match(page,/rev-1: approved/)
 assert.doesNotMatch(page,/data-draft="other"/)
 assert.doesNotMatch(page,/<b>limit<\/b>/)
 assert.match(page,/Raise &lt;b&gt;limit&lt;\/b&gt;/)
 assert.doesNotMatch(page,/data-operation="publish"|data-action="policy-publish/)
})
test('My drafts says how to start a draft when empty, and in Spanish',()=>{
 assert.match(toHtml(renderPolicyDrafts({drafts:[],context:{canCreate:false}},mineState())),/Your role cannot create policy drafts here/)
 const es=toHtml(renderPolicyDrafts({drafts:[mine],context:{canCreate:false}},mineState({language:'es-US',locale:'es-US'})))
 assert.match(es,/<h1>Mis borradores<\/h1>/)
 assert.match(es,/Necesita 2 revisores\./)
 assert.match(es,/oct 2026|18 oct/)
})
test('a draft without a published predecessor says it is new, and a missing date is not invented',()=>{
 const page=toHtml(renderPolicyDrafts({drafts:[{...mine,predecessor:null,updatedAt:undefined,reviews:[]}],context:{canCreate:false}},mineState()))
 assert.match(page,/This is a new policy\. Nothing is in force yet\./)
 assert.match(page,/Not recorded/)
 assert.match(page,/No review has been recorded yet\./)
})

// Step 8.20.7: the connected Findings tab shows severity, policy, rule and source, links to the policy and draft, and never claims coverage.
const rec={schemaVersion:POLICY_FINDING_VERSION,id:'a'.repeat(32),draftId:'draft-1',sourceId:'f',type:'coverage-warning',severity:'warning',blocking:false,policyVersions:['advisor-review@3'],scope:{frameworks:['FERPA'],sources:[{id:'s1',reference:'34 CFR 99',section:'99.31'}],jurisdictions:['US']},evidence:{requirementId:'req-7',message:'Requirement req-7: uncovered <b>x</b>.'},ownerId:null,dueAt:null,status:'open',revision:1,binding:'b'.repeat(64),observedAt:'2026-10-18T14:00:00.000Z',history:[],actions:[]}
const fstate=(preferences={})=>({route:'policy-findings',actor:{id:'me'},preferences:{language:'en',locale:'en-US',timeZone:'UTC',...preferences},viewState:{}})
test('Findings lists severity, policy, rule and source, links to the policy and draft, and does not call a framework proof',()=>{
 const page=toHtml(renderPolicyFindings({schemaVersion:POLICY_FINDING_VERSION,rows:[rec],at:'2026-12-05T00:00:00Z',coverage:'bounded-reports'},fstate()))
 assert.match(page,/<h1>Findings<\/h1>/)
 assert.match(page,/A mapped rule or a framework tag is not proof of coverage/)
 assert.match(page,/1 finding/)
 assert.match(page,/Severity<\/dt><dd>Warning/)
 assert.match(page,/Policy<\/dt><dd>advisor-review@3/)
 assert.match(page,/Rule involved<\/dt><dd>req-7/)
 assert.match(page,/34 CFR 99 99\.31, FERPA, US/)
 assert.match(page,/data-action="policy-workspace-open" data-id="advisor-review"/)
 assert.match(page,/data-action="policy-edit-draft" data-id="draft-1"/)
 assert.doesNotMatch(page,/<b>x<\/b>|compliant/)
})
test('Findings without records says they are not assessed, in Spanish too, and an unsupported record keeps the heading',()=>{
 assert.match(toHtml(renderPolicyFindings({schemaVersion:POLICY_FINDING_VERSION,rows:[],at:'2026-12-05T00:00:00Z',coverage:'unassessed'},fstate({language:'es-US',locale:'es-US'}))),/<h1>Hallazgos<\/h1>[\s\S]*no demuestra que no haya problemas/)
 const bad=toHtml(renderPolicyFindings({schemaVersion:'x',rows:[],at:'2026-12-05'},fstate()))
 assert.match(bad,/<h1>Findings<\/h1>[\s\S]*role="alert"/)
})

// Step 8.20.16: the owner decides a finding with a required reason; a reader cannot; dismissed findings stay in a decided list; a confirmed one starts a linked draft.
const body=rows=>({schemaVersion:POLICY_FINDING_VERSION,rows,at:'2026-12-05T00:00:00Z',coverage:'bounded-reports'})
test('an owner sees the decision form with a required reason; a blocking finding offers no dismissal',()=>{
 const open=toHtml(renderPolicyFindings(body([{...rec,canDecide:true,status:'open',revision:3},{...rec,id:'b'.repeat(32),blocking:true,severity:'blocking',canDecide:true,status:'open',revision:1}]),fstate()))
 assert.match(open,/data-findings="open"[\s\S]*Open findings \(2\)/)
 assert.match(open,/Decided findings \(0\)/)
 assert.match(open,/data-form="policy-finding-decision" data-id="a{32}" data-revision="3"/)
 assert.match(open,/<textarea name="reason" rows="2" required minlength="10"/)
 assert.equal((open.match(/value="confirm"/g)||[]).length,2)
 assert.equal((open.match(/value="dismiss"/g)||[]).length,1,'only the non-blocking finding can be dismissed')
 assert.match(open,/A blocking finding can be confirmed but not dismissed\./)
 assert.match(open,/Suggested, not assessed/)
 assert.doesNotMatch(open,/compliant|complies with/)
})
test('a reader sees no decision form, only that an owner decides',()=>{
 const page=toHtml(renderPolicyFindings(body([{...rec,canDecide:false,status:'open',revision:3}]),fstate()))
 assert.doesNotMatch(page,/data-form="policy-finding-decision"/)
 assert.match(page,/data-reader-note[^>]*>Only a policy owner confirms or dismisses a finding/)
})
test('a dismissed finding stays in the decided list with who, when and why, and the owner can reopen it',()=>{
 const dismissed={...rec,status:'dismissed',revision:4,canDecide:true,decision:{outcome:'dismissed',reason:'Tracked in another report.',byId:'owner-1',at:'2026-12-06T10:00:00Z'}}
 const page=toHtml(renderPolicyFindings(body([dismissed]),fstate()))
 assert.match(page,/Open findings \(0\)/);assert.match(page,/Decided finding \(1\)/)
 assert.match(page,/data-decided="dismissed"/);assert.match(page,/data-decision="dismissed">Dismissed · Decided by owner-1 on/)
 assert.match(page,/Reason: Tracked in another report\./)
 assert.match(page,/data-action="policy-finding-reopen" data-id="a{32}" data-revision="4"/)
 assert.doesNotMatch(toHtml(renderPolicyFindings(body([{...dismissed,canDecide:false}]),fstate())),/policy-finding-reopen/)
})
test('a confirmed finding offers a draft that links back; once started it offers none and says where it is',()=>{
 const confirmed={...rec,revision:4,canDecide:true,decision:{outcome:'confirmed',reason:'A real gap in coverage.',byId:'owner-1',at:'2026-12-06T10:00:00Z'}}
 const page=toHtml(renderPolicyFindings(body([confirmed]),fstate()))
 assert.match(page,/data-action="policy-finding-draft" data-id="a{32}" data-revision="4"/)
 assert.match(page,/data-action="policy-finding-reopen"/)
 const started=toHtml(renderPolicyFindings(body([{...confirmed,correctiveDraftId:'draft-9',revision:5}]),fstate()))
 assert.doesNotMatch(started,/policy-finding-draft|policy-finding-reopen/)
 assert.match(started,/data-action="policy-edit-draft" data-id="draft-9"/)
 assert.match(toHtml(renderPolicyDrafts({drafts:[{...draft,status:'draft',fromFinding:{id:'a'.repeat(32),draftId:'draft-1'},author:{id:'me'}}]},{...state,route:'policy-drafts',actor:{id:'me'},viewState:{}})),/data-from-finding="a{32}"[^>]*>Started from the finding: /)
})
test('the decision bindings post the reason, who decided is the server\'s, and a started draft opens My drafts',async()=>{
 const calls=[],store={change:async(path,body)=>{calls.push([path,body]);return{status:201}},navigate:async route=>calls.push(['navigate',route])}
 const form={dataset:{id:'f1',revision:'3'},elements:{namedItem:key=>({reason:{value:'  Tracked elsewhere.  '}}[key])}}
 await policyAuthoringBindings.submit['policy-finding-decision'](store,form,{submitter:{value:'dismiss'}})
 await policyAuthoringBindings.click['policy-finding-reopen'](store,{dataset:{id:'f1',revision:'4'}})
 await policyAuthoringBindings.click['policy-finding-draft'](store,{dataset:{id:'f1',revision:'5'}})
 assert.deepEqual(calls,[['/v1/platform/policy-findings/f1/decision',{decision:'dismiss',reason:'Tracked elsewhere.',expectedRevision:3}],['/v1/platform/policy-findings/f1/decision',{decision:'reopen',expectedRevision:4}],['/v1/platform/policy-findings/f1/draft',{expectedRevision:5}],['navigate','policy-drafts']])
})

// Step 8.20.19: discard and duplicate come from the server's capabilities for the author; a discarded draft sits behind a Show discarded control.
const discardedRow={...mine,id:'draft-gone',status:'discarded',displayState:'discarded',discard:{by:'me',at:'2026-10-19T09:00:00.000Z',from:'draft',reason:'Not needed <i>now</i>'},reviews:[],capabilities:{write:true,actions:['duplicate']}}
const draftRow={...mine,id:'draft-open',status:'draft',displayState:'draft',reviews:[],capabilities:{write:true,actions:['revise','simulate','discard']}}
test('My drafts offers discard only where the server lists it, and hides discarded drafts behind a Show discarded control',()=>{
 const body={drafts:[mine,draftRow,discardedRow,{...draftRow,id:'theirs',author:{id:'someone'}}],context:{canCreate:false}}
 const page=toHtml(renderPolicyDrafts(body,mineState()))
 assert.match(page,/data-draft="draft-open"[\s\S]*data-form="policy-draft-discard" data-id="draft-open"/)
 assert.doesNotMatch(page,/data-form="policy-draft-discard" data-id="draft-1"/,'a draft in review is not discarded')
 assert.match(page,/You can discard it after a reviewer returns it to you\./)
 assert.doesNotMatch(page,/data-draft="draft-gone"/,'discarded drafts are hidden')
 assert.doesNotMatch(page,/data-draft="theirs"/)
 assert.match(page,/data-action="policy-discarded-toggle"[^>]*data-show="yes"[^>]*aria-expanded="false"[\s\S]*Show discarded \(1 draft\)/)
 assert.doesNotMatch(page,/data-action="policy-draft-duplicate"/,'no duplicate is listed on an open draft')
 const shown=toHtml(renderPolicyDrafts(body,{...mineState(),viewState:{showDiscarded:true}}))
 assert.match(shown,/data-discarded-list[\s\S]*data-draft="draft-gone"[\s\S]*Discarded Oct 19, 2026/)
 assert.match(shown,/Reason: Not needed &lt;i&gt;now&lt;\/i&gt;/)
 assert.match(shown,/data-draft="draft-gone"[\s\S]*data-action="policy-draft-duplicate" data-id="draft-gone"/)
 assert.doesNotMatch(shown,/data-form="policy-draft-discard" data-id="draft-gone"/)
 assert.match(shown,/Hide discarded drafts/)
})
test('a reviewer sees no discard or duplicate and the other screens leave discarded drafts out',()=>{
 const reviewer=toHtml(renderPolicyDrafts({drafts:[{...draftRow,capabilities:{write:false,review:true,actions:[]}}],context:{canCreate:false}},{...mineState(),actor:{id:'rev'}}))
 assert.doesNotMatch(reviewer,/policy-draft-discard|policy-draft-duplicate|policy-discarded-toggle/)
 const lab=toHtml(renderPolicyDrafts({drafts:[draftRow,discardedRow],context:{}},{...mineState(),route:'policy-simulation'}))
 assert.doesNotMatch(lab,/draft-gone/)
 assert.doesNotMatch(lab,/policy-discarded-toggle/,'the control belongs to My drafts')
})
test('every draft discarded says so and offers them; Spanish shows the same screen',()=>{
 const body={drafts:[discardedRow],context:{canCreate:true,taxonomy:{categories:['internal']},organizations:[]}}
 assert.match(toHtml(renderPolicyDrafts(body,mineState())),/Every draft of yours is discarded\./)
 const es=toHtml(renderPolicyDrafts({...body},{...mineState({language:'es-US',locale:'es-US'}),viewState:{showDiscarded:true}}))
 assert.match(es,/Todos tus borradores están descartados\./)
 assert.match(es,/Ocultar borradores descartados/)
 assert.match(es,/Descartado el /)
 assert.match(es,/Duplicar como borrador nuevo/)
 assert.match(es,/Duplicado de|Un borrador descartado|Motivo/)
})
test('the discard and duplicate bindings post to the draft routes',async()=>{
 const sent=[];const store={change:async(path,body)=>{sent.push([path,body]);return{status:200}},setViewState:patch=>{sent.push(['view',patch]);return{ok:true}}}
 const form={dataset:{id:'draft-open'},elements:{namedItem:name=>name==='reason'?{value:' Not needed '}:null}}
 await policyAuthoringBindings.submit['policy-draft-discard'](store,form)
 await policyAuthoringBindings.click['policy-draft-duplicate'](store,{dataset:{id:'draft-gone'}})
 await policyAuthoringBindings.click['policy-discarded-toggle'](store,{dataset:{show:'yes'}})
 assert.deepEqual(sent,[['/v1/platform/policies/drafts/draft-open/discard',{reason:'Not needed'}],['/v1/platform/policies/drafts/draft-gone/duplicate',{}],['view',{showDiscarded:true}]])
})

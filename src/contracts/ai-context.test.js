import test from 'node:test'
import assert from 'node:assert/strict'
import { AI_CONTEXT_CLASSES, AI_CONTEXT_FIELD_RULES, MAX_CUSTOM_MASKING_RULES, RESTRICTED_FREE_TEXT_STEMS, freeTextSensitivity, maskIdentifiers, minimizeAIRouterRequest, minimizeFreeText } from './ai-context.js'
import { DICTIONARY_TYPE_LIBRARY, MASKING_EXEMPTIONS, MASKING_RULES, RESTRICTED_TOPICS, deliveredMaskingRules } from './dictionary-types.js'
import { maskingRulesFromAttributes } from './data-dictionary.js'
import { buildSampleStudentAIRouterPayload, invokeAIRouterTurn } from '../integrations/ai-router-client.js'
import { sampleUsers } from '../portal-data.js'

const student = sampleUsers.find((user) => user.id === 'student-full')
const fullPayload = () => buildSampleStudentAIRouterPayload(student, { task: 'general_guidance' })

test('with no consent only operational context leaves, and the student id is withheld', () => {
  const { request, withheld } = minimizeAIRouterRequest(fullPayload(), { consentScopes: [] })
  assert.deepEqual(Object.keys(request.context).sort(), ['persona', 'roles', 'visibleModules'])
  assert.equal(request.clientProfile.id, 'withheld')
  assert.ok(withheld.some((item) => item.path === 'liveStatus.financialAid' && item.reason === 'consent_required'))
  assert.ok(withheld.some((item) => item.path === 'schedulePreferences.workBlocks'))
  assert.ok(withheld.some((item) => item.path === 'higherEdTask' && item.consentScope === 'ai-context:guidance'))
  assert.doesNotMatch(JSON.stringify(request), /"Active"|BIO-220|workStudy|"id":"student-full"/)
})

test('derived guidance and the question reveal the data they come from, so they need their own consent', () => {
  const payload = buildSampleStudentAIRouterPayload(student, { task: 'billing_help' })
  assert.match(JSON.stringify(payload), /hold|aid/i)
  const none = minimizeAIRouterRequest(payload, { consentScopes: [] }).request
  assert.doesNotMatch(JSON.stringify(none), /billing_help|hold_review|aid_checklist|payment_followup|Explain active holds/)
  assert.deepEqual(none.history, [{ role: 'user', content: 'What should I do next?' }])
  const consented = minimizeAIRouterRequest(payload, { consentScopes: ['ai-context:guidance'] }).request
  assert.equal(consented.context.higherEdTask, 'billing_help')
  assert.deepEqual(consented.history, payload.history)
})

test('unknown top-level fields and unknown children of allowed objects are withheld', () => {
  const payload = { ...fullPayload(), extra: { note: 'free text' }, authToken: 'secret' }
  payload.context.schedulePreferences = { ...payload.context.schedulePreferences, therapyDay: 'Tuesday' }
  const { request, withheld } = minimizeAIRouterRequest(payload, { consentScopes: ['ai-context:schedule'] })
  assert.equal(request.extra, undefined)
  assert.equal(request.authToken, undefined)
  assert.equal(request.context.schedulePreferences.therapyDay, undefined)
  assert.ok(request.context.schedulePreferences.earliestClassTime)
  assert.ok(withheld.some((item) => item.path === 'schedulePreferences.therapyDay' && item.reason === 'protected_record'))
  assert.ok(withheld.some((item) => item.path === 'extra'))
})

test('each consent scope releases only its own class', () => {
  const only = (scope) => minimizeAIRouterRequest(fullPayload(), { consentScopes: [scope] }).request.context
  assert.ok('studyLoad' in only('ai-context:registration').liveStatus)
  assert.equal(only('ai-context:registration').liveStatus.financialAid, undefined)
  assert.equal(only('ai-context:financial').liveStatus.financialAid, 'Active')
  assert.equal(only('ai-context:financial').liveStatus.studyLoad, undefined)
  assert.ok(only('ai-context:schedule').schedulePreferences)
  assert.equal(only('ai-context:schedule').liveStatus, undefined)
})

test('a field nobody classified is withheld, and protected-looking names are called out', () => {
  const request = { context: { persona: 'student', liveStatus: { studyLoad: 'Full-time', ssn: '000-00-0000', accommodations: 'extra time' }, newField: 'x' }, clientProfile: { id: 'a', persona: 'student', roles: [] } }
  const { request: out, withheld } = minimizeAIRouterRequest(request, { consentScopes: Object.values(AI_CONTEXT_CLASSES).map((item) => item.consentScope).filter(Boolean) })
  assert.deepEqual(out.context, { persona: 'student', liveStatus: { studyLoad: 'Full-time' } })
  assert.deepEqual(withheld.map((item) => [item.path, item.reason]), [['liveStatus.ssn', 'protected_record'], ['liveStatus.accommodations', 'protected_record'], ['newField', 'unclassified']])
})

test('every rule points at a real class and the original request is not mutated', () => {
  for (const rule of Object.values(AI_CONTEXT_FIELD_RULES)) assert.ok(AI_CONTEXT_CLASSES[rule], rule)
  const original = fullPayload()
  const before = JSON.stringify(original)
  minimizeAIRouterRequest(original, { consentScopes: [] })
  assert.equal(JSON.stringify(original), before)
})

test('what is sent over the network is the minimized copy, and the caller can see what was withheld', async () => {
  let sentBody = null
  const fetchImpl = async (_url, init) => {
    sentBody = JSON.parse(init.body)
    return { ok: true, text: async () => JSON.stringify({ answer: 'ok' }) }
  }
  const config = { enabled: true, apiBaseUrl: 'https://router.invalid', endpoint: 'https://router.invalid/ai/complete', authConfigured: false }
  const result = await invokeAIRouterTurn({ requestBody: fullPayload(), user: student, fetchImpl, config, consentScopes: ['ai-context:registration'] })
  assert.equal(result.mode, 'live')
  assert.equal(sentBody.context.liveStatus.studyLoad, 'Full-time')
  assert.doesNotMatch(JSON.stringify(sentBody), /financialAid|workStudy|schedulePreferences|"id":"student-full"/)
  assert.deepEqual(result.requestBody, sentBody)
  assert.ok(result.withheld.length > 0)
})

test('restricted canaries inside schedule edits never reach the outbound body, even with all consent scopes', async () => {
  const canary = 'RESTRICTED_CANARY_MEDICAL_SCHEDULE_362'
  const user = { ...structuredClone(student), scheduleEdits: { scheduleA: { medicalDiagnosis: canary } } }
  let outbound = null
  const requestBody = buildSampleStudentAIRouterPayload(user)
  const result = await invokeAIRouterTurn({ requestBody, user, consentScopes: Object.values(AI_CONTEXT_CLASSES).map((item) => item.consentScope).filter(Boolean), config: { enabled: true, apiBaseUrl: 'https://router.invalid', endpoint: 'https://router.invalid/ai/complete' }, fetchImpl: async (_url, init) => { outbound = init.body; return { ok: true, text: async () => '{"answer":"ok"}' } } })
  assert.equal(result.mode, 'live')
  assert.ok(outbound, 'the network boundary must be exercised')
  assert.ok(!outbound.includes(canary), 'medical data nested under an allowed schedule path must be removed')
})

test('restricted interview answer fields never reach the outbound body', async () => {
  const { buildIMInterviewAIRouterRequest } = await import('../integrations/im-interview-script.js')
  const canary = 'RESTRICTED_CANARY_SSN_INTERVIEW_362'
  const requestBody = buildIMInterviewAIRouterRequest({ student, answers: { ssn: canary } })
  let outbound = null
  const result = await invokeAIRouterTurn({ requestBody, user: student, consentScopes: ['ai-context:guidance'], config: { enabled: true, apiBaseUrl: 'https://router.invalid', endpoint: 'https://router.invalid/ai/complete' }, fetchImpl: async (_url, init) => { outbound = init.body; return { ok: true, text: async () => '{"answer":"ok"}' } } })
  assert.equal(result.mode, 'live')
  assert.ok(outbound, 'the network boundary must be exercised')
  assert.ok(!outbound.includes(canary), 'restricted answer fields must not be copied into model history')
})

test('every classified context path has a closed value shape and nested restricted records fail closed', async () => {
  const { AI_CONTEXT_VALUE_RULES } = await import('./ai-context.js')
  assert.deepEqual(Object.keys(AI_CONTEXT_VALUE_RULES).sort(), Object.keys(AI_CONTEXT_FIELD_RULES).sort())
  const scopes = Object.values(AI_CONTEXT_CLASSES).map((item) => item.consentScope).filter(Boolean)
  for (const path of Object.keys(AI_CONTEXT_FIELD_RULES)) {
    const canary = `RESTRICTED_NESTED_${path}`
    for (const value of [{ medicalDiagnosis: canary }, [{ ssn: canary }]]) {
      const context = {}
      const [parent, child] = path.split('.')
      if (child) context[parent] = { [child]: value }
      else context[parent] = value
      const { request } = minimizeAIRouterRequest({ context }, { consentScopes: scopes })
      assert.ok(!JSON.stringify(request).includes(canary), path)
    }
  }
})

test('legitimate schedule edits survive shape checks and still require schedule consent', () => {
  const context = { draftScheduleEdits: { scheduleB: { bioTime: '2:00 PM', statsMode: 'online_async', addEveningLab: true, medicalDiagnosis: 'RESTRICTED_DIAGNOSIS' } } }
  const result = minimizeAIRouterRequest({ context }, { consentScopes: ['ai-context:schedule'] })
  assert.deepEqual(result.request.context.draftScheduleEdits.scheduleB, { bioTime: '2:00 PM', statsMode: 'online_async', addEveningLab: true })
  assert.ok(result.withheld.some((item) => item.path.endsWith('medicalDiagnosis') && item.reason === 'protected_record'))
  assert.deepEqual(minimizeAIRouterRequest({ context }).request.context, {})
})

test('interview answer values remain local, including recognized free-text fields and nested records', async () => {
  const { buildIMInterviewAIRouterRequest } = await import('../integrations/im-interview-script.js')
  const answers = { ssn: 'RESTRICTED_SSN', special_circumstances: 'RESTRICTED_MEDICAL', aid_tracking_notes: 'RESTRICTED_NOTES', household_income: { medicalDiagnosis: 'RESTRICTED_NESTED_INCOME' } }
  const before = structuredClone(answers)
  const request = buildIMInterviewAIRouterRequest({ student, answers })
  assert.doesNotMatch(JSON.stringify(request), /RESTRICTED_/)
  assert.deepEqual(answers, before)
  assert.ok(request.history.some((entry) => entry.content.includes('household_income question has been answered locally')))
  assert.ok(!request.history.some((entry) => entry.content.includes('ssn')))
})

test('nested profile, history-envelope and metadata fields cannot bypass minimization', () => {
  const request = { clientProfile: { id: { ssn: 'RESTRICTED_ID' }, persona: { health: 'RESTRICTED_PERSONA' }, roles: [{ health: 'RESTRICTED_ROLE' }] }, history: [{ role: 'user', content: 'A safe question', ssn: 'RESTRICTED_HISTORY' }], route: { domain: 'student_experience', medicalDiagnosis: 'RESTRICTED_ROUTE' }, requestedArtifacts: [{ ssn: 'RESTRICTED_ARTIFACT' }] }
  const filtered = minimizeAIRouterRequest(request, { consentScopes: ['ai-context:identity', 'ai-context:guidance'] }).request
  assert.doesNotMatch(JSON.stringify(filtered), /RESTRICTED_/)
  assert.deepEqual(filtered.history, [{ role: 'user', content: 'A safe question' }])
})

test('all context builders and student tasks drop restricted canaries at the actual network boundary', async () => {
  const { AI_ROUTER_TASKS } = await import('./ai-router.js')
  const { buildIMInterviewAIRouterRequest, IM_INTERVIEW_FIELDS } = await import('../integrations/im-interview-script.js')
  const { ingestFederalAidApplication } = await import('../integrations/fa-provider-client.js')
  const fields = ['ssn', 'socialSecurityNumber', 'dateOfBirth', 'medicalDiagnosis', 'healthRecords', 'disability', 'accommodations', 'counselingNotes', 'therapy', 'immigrationStatus', 'visa', 'passport', 'address', 'phone', 'email', 'biometric', 'race', 'ethnicity', 'religion']
  const restricted = Object.fromEntries(fields.map((field) => [field, `RESTRICTED_CANARY_${field}_362`]))
  const user = { ...structuredClone(student), ...restricted, status: { ...student.status, ...restricted }, schedulePreferences: { ...student.schedulePreferences, ...restricted }, scheduleEdits: { scheduleB: { bioTime: '2:00 PM', ...restricted } } }
  const cases = AI_ROUTER_TASKS.map((task) => [`student:${task}`, buildSampleStudentAIRouterPayload(user, { task })])
  cases.push(['aid-feed', ingestFederalAidApplication({ studentId: student.id, providerPayload: { ...restricted, needAnalysis: restricted, providerMetadata: restricted } }).aiRouterRequest])
  for (const field of IM_INTERVIEW_FIELDS) cases.push([`interview:${field}`, buildIMInterviewAIRouterRequest({ student: user, field, answers: { ...restricted, special_circumstances: 'RESTRICTED_CANARY_SPECIAL_CIRCUMSTANCES' } })])
  const allScopes = Object.values(AI_CONTEXT_CLASSES).map((value) => value.consentScope).filter(Boolean)
  for (const [name, requestBody] of cases) for (const consentScopes of [[], allScopes]) {
    let body
    const result = await invokeAIRouterTurn({ requestBody, user, consentScopes, config: { enabled: true, apiBaseUrl: 'https://router.invalid', endpoint: 'https://router.invalid/ai/complete' }, fetchImpl: async (_url, init) => { body = JSON.parse(init.body); return { ok: true, text: async () => '{"answer":"ok"}' } } })
    assert.equal(result.mode, 'live', name)
    assert.ok(body, `${name}: must inspect a real serialized send`)
    assert.doesNotMatch(JSON.stringify(body), /RESTRICTED_CANARY_/, name)
    if (!consentScopes.length) {
      assert.ok(Object.keys(body.context).every((field) => ['persona', 'roles', 'visibleModules'].includes(field)), name)
      assert.equal(body.clientProfile.id, 'withheld', name)
      assert.deepEqual(body.history, [{ role: 'user', content: 'What should I do next?' }], name)
    }
  }
})

test('new context builder call sites require an explicit outbound canary case', async () => {
  const { readdir, readFile } = await import('node:fs/promises')
  const directory = new URL('../', import.meta.url)
  const builders = []
  const inspect = async (base, prefix = '') => {
    for (const entry of await readdir(base, { withFileTypes: true })) {
      const path = `${prefix}${entry.name}`
      if (entry.isDirectory()) await inspect(new URL(`${entry.name}/`, base), `${path}/`)
      else if (entry.name.endsWith('.js') && !entry.name.endsWith('.test.js')) {
        const source = await readFile(new URL(entry.name, base), 'utf8')
        if (/\bbuildAIRouter(?:Context|Request)\s*\(/.test(source)) builders.push(path)
      }
    }
  }
  await inspect(directory)
  assert.deepEqual(builders.sort(), ['integrations/ai-router-client.js', 'integrations/fa-provider-client.js', 'integrations/im-interview-script.js'], 'add a network canary case before introducing another context-building path')
})

test('free text that names a restricted matter is withheld from history, and the rest is minimized (step 3.5.8)', () => {
  const request = { history: [
    { role: 'user', content: 'Dr. Priya Raman says my bipolar diagnosis means I need an extension' },
    { role: 'assistant', content: 'I can help with deadlines.' },
    { role: 'user', content: 'Can my roommate Jordan Okafor pay the $1,250.50 I owe? Email me at sam@example.edu' },
  ] }
  const { request: out, withheld } = minimizeAIRouterRequest(request, { consentScopes: ['ai-context:guidance'] })
  assert.deepEqual(out.history, [
    { role: 'assistant', content: 'I can help with deadlines.' },
    { role: 'user', content: 'Can my roommate [name] pay the [amount] I owe? Email me at [email]' },
  ])
  assert.ok(withheld.some((item) => item.path === 'history[0]' && item.reason === 'sensitive_free_text'))
  assert.doesNotMatch(JSON.stringify(out), /Priya|Raman|bipolar|diagnos|Jordan|Okafor|1,250|sam@example/)
})

test('when every user turn is withheld, a generic question takes its place', () => {
  const { request: out } = minimizeAIRouterRequest({ history: [{ role: 'user', content: 'I was arrested last night and need to withdraw' }] }, { consentScopes: ['ai-context:guidance'] })
  assert.equal(out.history.length, 1)
  assert.equal(out.history[0].role, 'user')
  assert.doesNotMatch(JSON.stringify(out), /arrest/)
})

test('restricted terms match at word start only, so everyday requests are ordinary', () => {
  for (const text of ['How do I apply for financial aid?', 'I paid my bill', 'My advisor said to wait', 'Is the study room in the library open today?']) assert.equal(freeTextSensitivity(text), 'ordinary', text)
  for (const text of ['I have ADHD', 'my depression is worse', 'a Title IX complaint', 'my DACA renewal', 'I am diabetic']) assert.equal(freeTextSensitivity(text), 'restricted', text)
  assert.equal(minimizeFreeText('Ask Professor Nguyen about BIO-220', { keep: ['BIO-220'] }), 'Ask [name] about BIO-220')
  assert.equal(minimizeFreeText('Call 555-123-4567 about S12345678'), 'Call [phone] about [id]')
})

// ---- masking and restricted topics are rules the data dictionary owns (step 7.10.48) -------------------------------------

test('a phone number in any common written form is fully masked', () => {
  for (const text of ['call 555-867-5309', 'call +1 (555) 867 5309', 'call (555) 867-5309', 'call 555.867.5309', 'call +15558675309', 'call 1 555 867 5309']) {
    const out = minimizeFreeText(text, { names: false })
    assert.doesNotMatch(out, /\d{3}/, `${text} -> ${out}`)
    assert.match(out, /\[phone\]/, text)
  }
  assert.equal(minimizeFreeText('I have 2 classes at 9 and 3 labs', { names: false }), 'I have 2 classes at 9 and 3 labs')
})

test('the rules ai-context applies are the dictionary\'s: each kind is declared with a placeholder, and the topic list is the dictionary\'s', () => {
  assert.deepEqual(MASKING_RULES.map((rule) => rule.id), ['email', 'national_id', 'student_id', 'money_amount', 'phone', 'long_number', 'titled_name'])
  for (const rule of MASKING_RULES) { assert.match(rule.placeholder, /^\[[a-z]+\]$/); assert.ok(rule.description) }
  assert.deepEqual([...RESTRICTED_FREE_TEXT_STEMS], Object.values(RESTRICTED_TOPICS).flat())
  for (const topic of ['health', 'mental_health', 'disability', 'sexual_conduct', 'immigration', 'criminal_record']) assert.ok(RESTRICTED_TOPICS[topic].length, topic)
  assert.equal(freeTextSensitivity('I need counseling'), 'restricted')
  assert.equal(freeTextSensitivity('I need counseling', { topics: { other: ['zebra'] } }), 'ordinary', 'a different vocabulary decides')
  assert.equal(freeTextSensitivity('a zebra', { topics: { other: ['zebra'] } }), 'restricted')
  assert.equal(freeTextSensitivity('I paid the aid office'), 'ordinary')
})

test('a college\'s own identifier is masked when it is passed as a rule, and not otherwise', () => {
  const { rules } = maskingRulesFromAttributes([{ name: 'x_demo_permit', type: 'string', personalData: true, pattern: '^PRM-\\d{5}$' }])
  assert.equal(minimizeFreeText('my permit is PRM-12345 thanks', { names: false }), 'my permit is PRM-12345 thanks')
  assert.equal(minimizeFreeText('my permit is PRM-12345 thanks', { names: false, rules }), 'my permit is [id] thanks')
  assert.equal(minimizeFreeText('PRM-123456 is too long', { names: false, rules }), 'PRM-123456 is too long', 'whole tokens only')
})

test('every personal-data pattern part of the delivered dictionary has a masking rule or a stated reason it has none', () => {
  const derived = new Set(deliveredMaskingRules().filter((rule) => rule.id.startsWith('attribute:')).map((rule) => rule.id))
  const real = new Set()
  for (const type of DICTIONARY_TYPE_LIBRARY) {
    for (const item of type.parts) {
      if (item.personalData !== true || item.type !== 'string' || typeof item.pattern !== 'string') continue
      const path = `${type.id}.${item.name}`
      real.add(path)
      assert.ok(derived.has(`attribute:${path}`) || Boolean(MASKING_EXEMPTIONS[path]), `${path} has neither a rule nor a reason`)
    }
  }
  for (const [path, reason] of Object.entries(MASKING_EXEMPTIONS)) { assert.ok(real.has(path), `${path} is exempt but is not a personal-data pattern part`); assert.ok(reason.length > 20, `${path} needs a reason`) }
  assert.ok(derived.has('attribute:phone.number'))
})

// ---- the college's rules on the live path (step 7.10.50) ----------------------------------------------------------------

const PERMIT_RULES = maskingRulesFromAttributes([{ name: 'x_demo_permit', type: 'string', personalData: true, pattern: '^PRM-\\d{5}$' }]).rules

test('history text in an AI request is masked with the college\'s rules as well as the delivered ones', () => {
  const request = { ...fullPayload(), history: [{ role: 'user', content: 'my permit is PRM-12345 and my email is e@school.edu' }] }
  const without = minimizeAIRouterRequest(request, { consentScopes: ['ai-context:guidance'] }).request.history[0].content
  assert.doesNotMatch(without, /\[id\]/, 'no college rules: the permit is not masked as an identifier')
  const withRules = minimizeAIRouterRequest(request, { consentScopes: ['ai-context:guidance'], rules: PERMIT_RULES }).request.history[0].content
  assert.doesNotMatch(withRules, /PRM-12345|e@school\.edu/)
  assert.match(withRules, /\[id\]/)
})

test('maskIdentifiers masks identifiers and a college\'s own, but not amounts or names, and caps the college\'s rules', () => {
  assert.equal(maskIdentifiers('call +1 (555) 867 5309, e@school.edu, owes $500, ask Dr. Raman'), 'call [phone], [email], owes $500, ask Dr. Raman')
  assert.equal(maskIdentifiers('permit PRM-12345', PERMIT_RULES), 'permit [id]')
  const many = Array.from({ length: MAX_CUSTOM_MASKING_RULES + 5 }, (_, i) => ({ id: `attribute:a${i}`, source: `Z${String(i).padStart(2, '0')}-\\d{4}`, flags: 'u', placeholder: '[id]', bounded: true }))
  assert.equal(maskIdentifiers(`Z00-1234 Z${MAX_CUSTOM_MASKING_RULES - 1}-1234 Z${MAX_CUSTOM_MASKING_RULES + 1}-1234`, many), `[id] [id] Z${MAX_CUSTOM_MASKING_RULES + 1}-1234`)
})

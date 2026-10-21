import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { feedbackSetupAdapter, FEEDBACK_ENV_PROMPTS } from './feedback-adapter.js'
import { FEEDBACK_WORKFLOW, FEEDBACK_WORKFLOW_PROMPT_ID } from './feedback-workflow.js'
import { pmoAgentSetupAdapter, PMO_AGENT_ENV_PROMPTS } from './pmo-agent-adapter.js'
import { checkCredentialReference, isCredentialPromptId, looksLikeRawSecret } from './credential-references.js'
import { getNextSetupPrompt } from './catalog-adapter.js'
import {
  answerSetupPrompt, assessSetupReadiness, createSetupRun, installSetupModules, recordSecretReference, rotateCredentialReference, selectSetupModule, setModuleConfiguration,
} from './setup-run.js'

const AT = '2026-10-20T10:00:00Z'
const RAW_JIRA_TOKEN = 'ATATT3xFfGF0abcdefghijklmnop1234567890'
const RAW_MODEL_KEY = 'sk-proj-abcdefghijklmnopqrstuvwxyz123456'

const FEEDBACK_ANSWERS = {
  feedback_jira_base_url: 'https://northstar.atlassian.net',
  feedback_jira_project: 'HEDFB',
  feedback_jira_issue_type: 'Task',
  feedback_jira_service_account: 'feedback-bot@northstar.edu',
  feedback_jira_token_reference: 'vault://northstar/jira/feedback-api-token',
  feedback_gateway_origins: 'https://demo.northstar.edu, http://localhost:5173',
  feedback_reviewer_tokens_reference: 'vault://northstar/feedback/reviewer-tokens',
  feedback_jira_workflow_confirmed: 'yes',
}
const PMO_AGENT_ANSWERS = {
  pmo_agent_base_url: 'https://api.openai.com/v1',
  pmo_agent_model: 'gpt-4.1',
  pmo_agent_key_reference: 'vault://northstar/pmo-agent/api-key',
}

const answerAll = (run, answers) => {
  for (const [promptId, value] of Object.entries(answers)) {
    const result = answerSetupPrompt(run, { promptId, value, at: AT })
    assert.deepEqual(result.errors, [], promptId)
    run = result.run
  }
  return run
}
const configured = (moduleId, adapter, answers) => {
  let run = selectSetupModule(createSetupRun({ selectedModules: [moduleId], createdAt: AT }), { moduleId }).run
  run = answerAll(run, answers)
  return setModuleConfiguration(run, { moduleId, config: adapter.buildConfig(run), at: AT }).run
}

test('a run configures the Jira connection and the PMO Agent with references only', () => {
  let run = createSetupRun({ selectedModules: ['feedback', 'pmo-agent'], createdAt: AT })
  const adapters = [feedbackSetupAdapter, pmoAgentSetupAdapter]
  const asked = []
  for (let prompt = getNextSetupPrompt(run, adapters); prompt; prompt = getNextSetupPrompt(run, adapters)) {
    asked.push(prompt.id)
    run = answerSetupPrompt(run, { promptId: prompt.id, value: { ...FEEDBACK_ANSWERS, ...PMO_AGENT_ANSWERS }[prompt.id], at: AT }).run
  }
  assert.deepEqual(asked, [...Object.values(FEEDBACK_ENV_PROMPTS), FEEDBACK_WORKFLOW_PROMPT_ID, ...Object.values(PMO_AGENT_ENV_PROMPTS)])
  run = setModuleConfiguration(run, { moduleId: 'feedback', config: feedbackSetupAdapter.buildConfig(run), at: AT }).run
  run = setModuleConfiguration(run, { moduleId: 'pmo-agent', config: pmoAgentSetupAdapter.buildConfig(run), at: AT }).run
  const assessment = assessSetupReadiness(run, { adapters, at: AT })
  assert.deepEqual(assessment.errors, [])
  const installation = installSetupModules(assessment.run, { adapters, at: AT })
  assert.deepEqual(installation.errors, [])
  const { feedback, 'pmo-agent': agent } = installation.run.moduleInstallations
  assert.equal(feedback.resources.credentialReferences.JIRA_API_TOKEN, 'vault://northstar/jira/feedback-api-token')
  assert.equal(feedback.resources.workflowConfirmed, true)
  assert.equal(feedback.resources.workflow.initialStatus, 'New')
  assert.deepEqual(feedback.resources.gatewayOrigins, ['https://demo.northstar.edu', 'http://localhost:5173'])
  assert.equal(agent.resources.credentialReferences.PMO_AGENT_API_KEY, 'vault://northstar/pmo-agent/api-key')
  assert.equal(agent.resources.connectionState, 'configured_not_activated')
})

test('each environment key of the step maps to an adapter prompt', () => {
  const STEP_ENV = ['JIRA_BASE_URL', 'JIRA_EMAIL', 'JIRA_API_TOKEN', 'JIRA_FEEDBACK_PROJECT', 'JIRA_FEEDBACK_ISSUE_TYPE', 'FEEDBACK_TOKENS', 'FEEDBACK_ORIGINS', 'PMO_AGENT_API_KEY', 'PMO_AGENT_MODEL', 'PMO_AGENT_BASE_URL']
  const promptIds = new Set([
    ...feedbackSetupAdapter.getPrompts(createSetupRun()).map((prompt) => prompt.id),
    ...pmoAgentSetupAdapter.getPrompts(createSetupRun()).map((prompt) => prompt.id),
  ])
  const mapped = { ...FEEDBACK_ENV_PROMPTS, ...PMO_AGENT_ENV_PROMPTS }
  for (const key of STEP_ENV) assert.ok(promptIds.has(mapped[key]), `${key} has a prompt`)
  assert.deepEqual(Object.keys(mapped).sort(), [...STEP_ENV].sort())
  const example = readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8')
  for (const key of Object.keys(mapped)) assert.match(example, new RegExp(`^${key}=`, 'm'), `${key} is documented in .env.example`)
})

test('the Jira connection is not configured until the admin confirms the workflow was built', () => {
  const { [FEEDBACK_WORKFLOW_PROMPT_ID]: _confirmed, ...withoutConfirmation } = FEEDBACK_ANSWERS
  let run = configured('feedback', feedbackSetupAdapter, withoutConfirmation)
  assert.deepEqual(feedbackSetupAdapter.getPrompts(run).map((prompt) => prompt.id), [FEEDBACK_WORKFLOW_PROMPT_ID])
  assert.match(feedbackSetupAdapter.validate(run).join(' '), /workflow must be built/)
  assert.ok(feedbackSetupAdapter.install(run).errors)

  run = answerSetupPrompt(run, { promptId: FEEDBACK_WORKFLOW_PROMPT_ID, value: 'no', at: AT }).run
  run = setModuleConfiguration(run, { moduleId: 'feedback', config: feedbackSetupAdapter.buildConfig(run), at: AT }).run
  assert.match(feedbackSetupAdapter.validate(run).join(' '), /workflow must be built/)

  run = answerSetupPrompt(run, { promptId: FEEDBACK_WORKFLOW_PROMPT_ID, value: 'yes', at: AT }).run
  run = setModuleConfiguration(run, { moduleId: 'feedback', config: feedbackSetupAdapter.buildConfig(run), at: AT }).run
  assert.deepEqual(feedbackSetupAdapter.validate(run), [])
})

test('the workflow setup lists is the one in the PMO Jira specification', () => {
  const spec = JSON.parse(readFileSync(new URL('../../pmo/data/jira.json', import.meta.url), 'utf8'))
  const project = spec.projects.find((entry) => entry.key === 'HEDFB')
  assert.equal(FEEDBACK_WORKFLOW.initialStatus, project.initialStatus)
  assert.deepEqual(FEEDBACK_WORKFLOW.statuses, project.statuses.map((status) => status.name))
  assert.deepEqual(JSON.parse(JSON.stringify(FEEDBACK_WORKFLOW.transitions)), project.transitions)
  const handOff = FEEDBACK_WORKFLOW.transitions.find((transition) => transition.name === 'Hand off')
  assert.deepEqual([handOff.from, handOff.to], [['Approved for Build'], 'In Delivery'])
  assert.equal(FEEDBACK_WORKFLOW.transitions.some((transition) => transition.from.includes('In Delivery') && transition.to === 'Approved for Build'), false)
})

test('a raw token or key is refused and never appears in the run state or its audit events', () => {
  const run = createSetupRun({ selectedModules: ['feedback', 'pmo-agent'], createdAt: AT })
  for (const [promptId, secret] of [['feedback_jira_token_reference', RAW_JIRA_TOKEN], ['pmo_agent_key_reference', RAW_MODEL_KEY], ['feedback_reviewer_tokens_reference', 'label=0123456789abcdef0123456789abcdef']]) {
    const result = answerSetupPrompt(run, { promptId, value: secret, at: AT })
    assert.equal(result.run, null)
    assert.ok(result.errors[0].includes(promptId))
    assert.equal(JSON.stringify(result).includes(secret), false, 'the refusal does not echo the value')
  }
  const embedded = answerSetupPrompt(run, { promptId: 'feedback_jira_token_reference', value: `vault://northstar/jira/${RAW_JIRA_TOKEN}`, at: AT })
  assert.equal(embedded.run, null)
  const stray = answerSetupPrompt(run, { promptId: 'pmo_agent_model', value: RAW_MODEL_KEY, at: AT })
  assert.equal(stray.run, null)
  assert.equal(recordSecretReference(run, { key: 'k', reference: RAW_MODEL_KEY }).run, null)
  assert.equal(rotateCredentialReference(run, { promptId: 'pmo_agent_key_reference', reference: RAW_MODEL_KEY }).run, null)
  assert.equal(JSON.stringify(run).includes(RAW_MODEL_KEY), false)
  assert.equal(JSON.stringify(run).includes(RAW_JIRA_TOKEN), false)
})

test('a run holding only references stores no secret material through install', () => {
  let run = configured('feedback', feedbackSetupAdapter, FEEDBACK_ANSWERS)
  run = assessSetupReadiness(run, { adapters: [feedbackSetupAdapter], at: AT }).run
  run = installSetupModules(run, { adapters: [feedbackSetupAdapter], at: AT }).run
  const stored = JSON.stringify(run)
  assert.equal(looksLikeRawSecret(stored.replace(/vault:\/\/[^"]+/g, '')), false)
  assert.equal(stored.includes(RAW_JIRA_TOKEN), false)
  assert.equal(Object.values(run.secretReferences).every((reference) => reference.startsWith('vault://')), true)
})

test('replacing a credential reference records a dated rotation and asks for revocation', () => {
  let run = answerAll(createSetupRun({ selectedModules: ['pmo-agent'], createdAt: AT }), PMO_AGENT_ANSWERS)
  assert.equal(run.credentialRotations.pmo_agent_key_reference.lastRotatedAt, null)
  assert.deepEqual(pmoAgentSetupAdapter.getPrompts(run), [])

  const rotated = answerSetupPrompt(run, { promptId: 'pmo_agent_key_reference', value: 'vault://northstar/pmo-agent/api-key-2', at: '2026-10-21T09:00:00Z' })
  run = rotated.run
  assert.deepEqual(run.credentialRotations.pmo_agent_key_reference, {
    firstRecordedAt: AT, lastRotatedAt: '2026-10-21T09:00:00Z', rotations: 1, previousReference: 'vault://northstar/pmo-agent/api-key',
  })
  assert.equal(run.events.at(-1).type, 'credential_rotated')
  assert.equal(run.secretReferences.pmo_agent_key_reference, 'vault://northstar/pmo-agent/api-key-2')

  const [prompt] = pmoAgentSetupAdapter.getPrompts(run)
  assert.equal(prompt.id, 'pmo_agent_key_reference_revoked')
  assert.match(prompt.label, /previous PMO Agent API key/)
  run = setModuleConfiguration(run, { moduleId: 'pmo-agent', config: pmoAgentSetupAdapter.buildConfig(run), at: AT }).run
  assert.match(pmoAgentSetupAdapter.validate(run).join(' '), /previous PMO Agent API key must be revoked/)

  run = answerSetupPrompt(run, { promptId: prompt.id, value: 'yes', at: AT }).run
  assert.deepEqual(pmoAgentSetupAdapter.getPrompts(run), [])
  assert.deepEqual(pmoAgentSetupAdapter.validate(run), [])
  const resources = pmoAgentSetupAdapter.install(run).resources
  assert.equal(resources.rotation.PMO_AGENT_API_KEY.lastRotatedAt, '2026-10-21T09:00:00Z')
  assert.equal(resources.rotation.PMO_AGENT_API_KEY.rotations, 1)

  run = answerSetupPrompt(run, { promptId: 'pmo_agent_key_reference', value: 'vault://northstar/pmo-agent/api-key-3', at: '2026-11-01T09:00:00Z' }).run
  assert.equal(run.credentialRotations.pmo_agent_key_reference.rotations, 2)
  assert.equal(pmoAgentSetupAdapter.getPrompts(run)[0].id, 'pmo_agent_key_reference_revoked', 'a second rotation asks again')
  assert.equal(answerSetupPrompt(run, { promptId: 'pmo_agent_key_reference', value: 'vault://northstar/pmo-agent/api-key-3' }).run, run, 'repeating the same reference is not a rotation')
})

test('validate reports what is missing or malformed, and install refuses until it is fixed', () => {
  const bad = configured('feedback', feedbackSetupAdapter, {
    ...FEEDBACK_ANSWERS,
    feedback_jira_base_url: 'http://northstar.atlassian.net',
    feedback_jira_project: 'hedfb',
    feedback_jira_service_account: 'not an email',
    feedback_gateway_origins: 'https://demo.northstar.edu/app, *',
  })
  const findings = feedbackSetupAdapter.validate(bad)
  assert.equal(findings.length, 4)
  assert.deepEqual(feedbackSetupAdapter.install(bad).errors, findings)
  assert.equal(feedbackSetupAdapter.validate(createSetupRun({ selectedModules: ['feedback'] })).length > 4, true)

  const agent = configured('pmo-agent', pmoAgentSetupAdapter, { ...PMO_AGENT_ANSWERS, pmo_agent_base_url: 'http://models.example/v1', pmo_agent_model: '' })
  assert.equal(pmoAgentSetupAdapter.validate(agent).length, 2)
  const local = configured('pmo-agent', pmoAgentSetupAdapter, { ...PMO_AGENT_ANSWERS, pmo_agent_base_url: 'http://localhost:11434/v1' })
  assert.deepEqual(pmoAgentSetupAdapter.validate(local), [])
})

test('detection reports which keys are set by name and never carries a value', () => {
  const env = { JIRA_BASE_URL: 'https://northstar.atlassian.net', JIRA_API_TOKEN: RAW_JIRA_TOKEN, PMO_AGENT_MODEL: ' ' }
  const feedback = feedbackSetupAdapter.detect({ env })
  assert.deepEqual(feedback.detections.feedbackEnvKeysPresent, ['JIRA_BASE_URL', 'JIRA_API_TOKEN'])
  assert.equal(JSON.stringify(feedback).includes(RAW_JIRA_TOKEN), false)
  assert.deepEqual(pmoAgentSetupAdapter.detect({ env }).detections.pmoAgentEnvKeysPresent, [])
})

test('credential prompts are recognised by id and references are checked by shape', () => {
  for (const id of ['scheduler_token_reference', 'feedback_reviewer_tokens_reference', 'pmo_agent_key_reference']) assert.equal(isCredentialPromptId(id), true, id)
  for (const id of ['catalog_source_reference', 'pmo_agent_model', 'feedback_jira_token_reference_revoked']) assert.equal(isCredentialPromptId(id), false, id)
  assert.equal(checkCredentialReference('vault://northstar/jira/token'), null)
  for (const value of ['', undefined, 'https://example.edu', 'vault://', 'vault://onlyhost', 'vault://a b/c']) assert.notEqual(checkCredentialReference(value), null, String(value))
})

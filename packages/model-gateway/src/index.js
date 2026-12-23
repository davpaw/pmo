export {
  CONNECTION_ROLES, DEFAULT_MAX_AUDIO_BYTES, DEFAULT_ORDER, DEFAULT_TIMEOUT_MS, OPERATIONS,
  agreementCurrent, describeModelConfig, parseBaseUrl, resolveModelConfig,
} from './config.js'
export { ADAPTERS, AUDIO_MIME_TYPES, ProviderError } from './protocols.js'
export { MAX_TEXT, MIN_CONFIDENCE, buildUnderstandRequest, matchByExamples, normalizeCatalog, parseUnderstanding } from './understand.js'
export { MAX_EXPLAIN_FACTS, MAX_EXPLAIN_SOURCES, MAX_EXPLANATION_CHARS, buildExplainRequest, normalizeFacts, normalizeSources, parseExplanation } from './explain.js'
export { ANSWER_QUESTIONS, READING_INTENTS, REFUSE_CODES, buildBrowsePatchRequest, createBrowseAssist, instructorMention, parseBrowseReading, readBrowseCommand, screenRequest } from './browse-assist.js'
export { asProposer, createModelGateway, redactText } from './gateway.js'
export { RECORDING_SOURCES, RECORDING_VERSION, createRecordedGateway, recordingProblems, requestKey } from './recorded.js'
export { catalogForRoleWorkspaceEval, runRoleWorkspaceCorpusEval } from './evals/role-workspace.js'

export const modelGatewayPackage = {
  name: '@highered/model-gateway',
  scope: 'shared',
  title: 'Model gateway',
  summary: 'Server-side gateway to speech and language models; a model only suggests a service from a closed list and policy decides what may happen.',
  approach: {
    connections: 'direct-keyed-primary-then-direct-keyed-backup-then-optional-airouter',
    emphasis: 'speech-to-text-and-text-to-speech-around-choosing-the-service-a-request-is-for',
    secrets: 'server-environment-only-held-behind-a-function-never-in-status-or-errors',
    authority: 'a-model-only-suggests-a-service-from-a-closed-list-policy-decides-what-may-happen',
  },
}

export default modelGatewayPackage

import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../../src/contracts/gw-mcp-work-units.js'
import { buildRoleWorkspaceCorpus, corpusProblems, evaluateRoleWorkspaceCorpus, buildRuleReplayOutcomes } from '../../../../src/contracts/role-workspace-evaluation.js'
import { matchByExamples } from '../understand.js'

export const catalogForRoleWorkspaceEval = () => GW_MCP_WORK_UNIT_REGISTRY.map((unit) => ({
  id: unit.id,
  label: unit.label,
  effect: unit.effect,
  examples: unit.examples,
}))

export const runRoleWorkspaceCorpusEval = ({ limit = 1000, channels = ['web-text', 'sms', 'whatsapp', 'voice'], corpus = buildRoleWorkspaceCorpus(), matcher = null } = {}) => {
  const problems = corpusProblems(corpus)
  if (problems.length) throw new Error(`corpus problems: ${problems.join('; ')}`)
  const selectedQuestions = corpus.questions.slice(0, Math.max(0, limit))
  const selected = { ...corpus, questions: selectedQuestions, channels }
  const catalog = catalogForRoleWorkspaceEval()
  const activeMatcher = matcher || ((question) => matchByExamples(question, catalog))
  const outcomes = buildRuleReplayOutcomes(selected, (question) => activeMatcher(question))
  const report = evaluateRoleWorkspaceCorpus(selected, outcomes)
  return {
    ...report,
    mode: matcher ? 'provided-matcher' : 'rules-replay',
    limit,
    selectedQuestions: selectedQuestions.length,
    coverage: {
      eligibleCells: corpus.matrix.eligibleCellCount,
      questionsPerEligibleCell: selectedQuestions.length / corpus.matrix.eligibleCellCount,
      pilotLimit: limit,
      channels,
    },
  }
}

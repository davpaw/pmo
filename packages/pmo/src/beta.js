import definition from '../data/beta.json' with { type: 'json' }

/** Planning coverage only. Completion counts do not replace exit-criterion evidence review. */
export const betaReadiness = (index, config = definition) => {
  const source = index.epics.get(config.sourceEpic)?.summary ?? ''
  const criteria = config.criteria.map((criterion) => {
    const match = new RegExp(`\\(${criterion.id}\\)\\s*([\\s\\S]*?)(?=; \\(B\\d+\\)|\\. Everything else|$)`).exec(source)
    const rows = [...index.steps.values()].filter((entry) => ((criterion.epics ?? []).includes(entry.epic.id) || (criterion.steps ?? []).includes(entry.id)) && entry.phase !== 'post-beta')
    const missing = [...(criterion.epics ?? []).filter((id) => !index.epics.has(id)), ...(criterion.steps ?? []).filter((id) => !index.steps.has(id))]
    const complete = rows.filter(({ step }) => step.status === 'complete')
    const open = rows.filter(({ step }) => step.status !== 'complete')
    const evidence = [...new Set(complete.flatMap(({ step }) => step.evidence ?? []))]
    return { id: criterion.id, title: match?.[1]?.trim() ?? 'Criterion text missing from plan', rows, complete, open, missing, evidence, covered: Boolean(match && rows.length && !missing.length && !open.length && complete.every(({ step }) => step.evidence?.length)) }
  })
  return { criteria, total: criteria.length, covered: criteria.filter((criterion) => criterion.covered).length, complete: [...index.steps.values()].filter(({ phase, step }) => phase === 'beta' && step.status === 'complete').length, open: [...index.steps.values()].filter(({ phase, step }) => phase === 'beta' && step.status !== 'complete').length }
}

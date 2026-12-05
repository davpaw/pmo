/** Report owners execute only a live, scoped grant. Receipts survive restart;
 * an interrupted publication/subscription is never blindly replayed. */
export const REPORT_ACTION_WORK_UNITS = Object.freeze(['highered.reports.report-build', 'highered.reports.report-export', 'highered.reports.report-subscription'])
const copy = value => JSON.parse(JSON.stringify(value))
const refuse = (code, message) => Object.assign(new Error(message), { code })
const KEY = 'reports-actions-v1'
export const createReportActionRecords = ({ storage, failed = () => false } = {}) => {
 if (!storage?.getItem || !storage?.setItem) throw new TypeError('A report receipt store is required.')
 const read = () => {
  try {
   if (failed()) throw new Error()
   const raw = storage.getItem(KEY), rows = raw === null ? [] : JSON.parse(raw)
   if (!Array.isArray(rows) || rows.some(row => !row?.id || !row.proposalId || !Number.isInteger(row.stepIndex) || row.stepIndex < 0 || !REPORT_ACTION_WORK_UNITS.includes(row.workUnitId) || !['pending', 'completed'].includes(row.status) || !row.actorId || !Array.isArray(row.policyVersions) || !Array.isArray(row.approvedBy)) || new Set(rows.map(row => JSON.stringify([row.proposalId, row.stepIndex]))).size !== rows.length) throw new Error()
   if (failed()) throw new Error()
   return copy(rows)
  } catch { throw refuse('ACTION_STORE_UNREADABLE', 'The report execution receipts cannot be read; refusing to start or execute.') }
 }
 const write = rows => {
  storage.setItem(KEY, JSON.stringify(rows))
  if (failed() || JSON.stringify(read()) !== JSON.stringify(rows)) throw refuse('ACTION_STORE_UNAVAILABLE', 'The report receipt could not be durably recorded.')
 }
 read()
 return Object.freeze({ read, withLock: run => storage.withLock ? storage.withLock(KEY, run) : run(),
  begin(record) { write([...read(), { ...copy(record), status: 'pending' }]) },
  complete(id, result) { const rows = read(); if (!rows.some(row => row.id === id)) throw refuse('ACTION_RECEIPT_MISSING', 'The report execution has no receipt.'); write(rows.map(row => row.id === id ? { ...row, status: 'completed', result: copy(result) } : row)) },
 })
}
export const createReportActionHandlers = ({ host, records, audit, now = () => new Date().toISOString() } = {}) => {
 if (!host || !records || typeof audit !== 'function') throw new TypeError('A report owner, durable receipts and execution audit writer are required.')
 return Object.freeze(Object.fromEntries(REPORT_ACTION_WORK_UNITS.map(workUnitId => [workUnitId, ({ proposal, step, actor, grant }) => records.withLock(() => {
  if (proposal?.status !== 'approved' || proposal.decision?.executable !== true) throw refuse('NOT_APPROVED', 'Only a policy-cleared approved report proposal may run.')
  const stepIndex = proposal.steps?.indexOf(step)
  if (step?.workUnitId !== workUnitId || !(stepIndex >= 0)) throw refuse('WORK_UNIT_MISMATCH', 'The report step must belong to the approved proposal.')
  if (!grant || grant.proposalId !== proposal.id || !grant.workUnitIds?.includes(workUnitId)) throw refuse('GRANT_SCOPE_MISMATCH', 'The execution grant must cover this report proposal and step.')
  if (!(Date.parse(grant.expiresAt) > Date.parse(now())) || (proposal.expiresAt && !(Date.parse(proposal.expiresAt) > Date.parse(now())))) throw refuse('PROPOSAL_EXPIRED', 'The report approval or grant has expired.')
  const prior = records.read().find(row => row.proposalId === proposal.id && row.stepIndex === stepIndex)
  if (prior) throw refuse(prior.status === 'completed' ? 'ALREADY_EXECUTED' : 'EXECUTION_PENDING', 'This report step has already started; inspect its receipt instead of replaying it.')
  let approval
  if (workUnitId.endsWith('.report-build') || workUnitId.endsWith('.report-export')) {
   approval = proposal.approvals?.find(item => item.role === 'data-steward' || item.roles?.includes('data-steward'))
   if (!approval) throw refuse('NOT_APPROVED', 'Publishing a report needs a data steward’s approval.')
  }
  if (!actor?.id || !proposal.intent?.subject?.id) throw refuse('INVALID_ACTOR', 'The report execution needs its actor and subject.')
  const receipt = { id: `${proposal.id}:${stepIndex}`, proposalId: proposal.id, workUnitId, stepIndex, actorId: actor.id, at: now(), policyVersions: copy(proposal.decision.policyVersions || []), approvedBy: (proposal.approvals || []).map(({ actorId, role }) => ({ actorId, role })) }
  audit({ type: 'reports.action_started', recordId: receipt.id, ...receipt })
  records.begin(receipt)
  const { reportId, version, action = 'subscribe', channel = 'inbox' } = step.payload || {}
  let done, result
  if (workUnitId.endsWith('.report-build')) {
   done = host.publish({ id: reportId, version: Number(version), approver: approval.actorId, note: approval.rationale || '' })
   result = { recordId: `${reportId}@v${Number(version)}`, status: 'published', workUnitId }
  } else if (workUnitId.endsWith('.report-export')) {
   const selected = host.get(reportId, Number(version))
   const active = host.published().find(report => report.id === reportId && report.version === Number(version))
   if (!Number.isInteger(Number(version)) || Number(version) < 1 || !selected.ok || selected.report.state !== 'published' || active?.intact !== true) throw refuse('REPORT_REFUSED', 'Export requires the approved, currently published report version.')
   if (selected.report.author === approval.actorId) throw refuse('REPORT_REFUSED', 'The report author cannot approve their own export.')
   done = host.runNow({ id: reportId })
   result = { recordId: `${proposal.id}:${stepIndex}:export`, status: 'prepared', workUnitId, artifact: { reportId, version: Number(version), preparedAt: now(), mediaType: 'application/json', data: done } }
  } else {
   if (!['subscribe' , 'unsubscribe'].includes(action)) throw refuse('REPORT_REFUSED', 'The report subscription action is invalid.')
   const subscriber = proposal.intent.subject.id
   done = action === 'unsubscribe' ? host.unsubscribe({ id: reportId, subscriber }) : host.subscribe({ id: reportId, subscriber, channel })
   result = { recordId: `${reportId}:${subscriber}`, status: action === 'unsubscribe' ? 'unsubscribed' : 'subscribed', workUnitId }
  }
  if (!done.ok) throw refuse(done.code === 'storage_unavailable' ? 'REPORT_STORE_UNAVAILABLE' : 'REPORT_REFUSED', done.errors?.[0] || 'The report action was refused.')
  records.complete(receipt.id, result)
  return { ...result, policyVersions: receipt.policyVersions, approvedBy: receipt.approvedBy }
 })])))
}

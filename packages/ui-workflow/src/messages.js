/**
 * Every sentence the workflow designer shows, in one catalog so it can be
 * translated. Each entry is a whole sentence with named placeholders; no
 * sentence is assembled from fragments. Dates are formatted for the reader's
 * locale (the page's lang attribute), never with a fixed pattern.
 */
export const WORKFLOW_MESSAGES = Object.freeze({
  en: Object.freeze({
    'platform.create': 'Create a workflow draft',
    'platform.refresh': 'Refresh to load a supported workflow contract.',
    'platform.configuration': 'This is workflow configuration. Simulation, approval and activation do not execute steps or change college records.',
    'platform.intent': 'Ask for a change in plain English',
    'platform.propose': 'Preview the proposed change',
    'platform.grammar': 'Supported requests include “Rename finish to Closed”, “Add check documents after prepare request” and “Connect A to B”. Requests outside this grammar are refused; no model is connected.',
    'platform.diff': 'Proposed differences',
    'platform.apply': 'Apply the proposed differences',
    'platform.discard': 'Discard the proposal',
    'platform.locked': 'This version is with the reviewer. Editing is locked until a decision.',
    'platform.structure': 'Inspect or edit the workflow structure',
    'platform.structureReason': 'Use this drill-down when you need to inspect a path or make a precise step or link edit.',
    'platform.outline': 'Outline', 'platform.paths': 'Paths', 'platform.inspector': 'Step inspector',
    'platform.save': 'Save this step', 'platform.remove': 'Remove this step', 'platform.link': 'Connect these steps',
    'platform.unlink': 'Remove this link', 'platform.add': 'Add a step', 'platform.rename': 'Save the workflow name',
    'platform.checks': 'Checks and simulation', 'platform.simulate': 'Run a simulation',
    'platform.review': 'Review and activation', 'platform.submit': 'Send this version for independent review',
    'platform.stepUp': 'Activation requires a recent verified second factor. Complete step-up in your institution’s sign-in flow before activating.',
    'platform.activate': 'Activate this approved configuration',
    'platform.active': 'Version {version} was activated {when}.', 'platform.units': 'Registered work units',
    'kind.start': 'Start',
    'kind.task': 'Task',
    'kind.decision': 'Decision',
    'kind.approval': 'Approval',
    'kind.notify': 'Notification',
    'kind.action': 'Record change',
    'kind.end': 'End',
    'review.draft': 'Draft',
    'review.in_review': 'With the reviewer',
    'review.approved': 'Approved, not active',
    'review.rejected': 'Declined by the reviewer',
    'review.active': 'Active',
    'review.stale': 'Edited after review',
    'change.title-changed': 'The workflow title changes from “{from}” to “{to}”.',
    'change.node-added': 'A new {kind} step “{label}” is added.',
    'change.node-removed': 'The step “{label}” is removed.',
    'change.node-changed': 'The step “{label}” changes its {field} from “{from}” to “{to}”.',
    'change.edge-added': '“{sourceLabel}” now leads to “{targetLabel}”.',
    'change.edge-removed': '“{sourceLabel}” no longer leads to “{targetLabel}”.',
    'change.edge-changed': 'The link from “{sourceLabel}” to “{targetLabel}” changes its {field} from “{from}” to “{to}”.',
    'field.label': 'name',
    'field.kind': 'kind',
    'field.owner': 'owner',
    'field.description': 'description',
    'field.elementId': 'reusable element',
    'field.source': 'starting step',
    'field.target': 'next step',
    'problem.GATE_BYPASS': 'The step “{label}” can run without passing an approval.',
    'problem.GATE_REMOVED': 'A required approval step was removed.',
    'problem.GATE_NOT_APPROVAL': 'The required approval “{label}” is no longer an approval.',
    'problem.LABEL_REQUIRED': 'Give the step a name.',
    'problem.KIND_UNKNOWN': 'Choose one of the listed step kinds.',
    'problem.NODE_UNKNOWN': 'That step is not in this workflow.',
    'problem.LAST_NODE': 'A workflow needs at least one step.',
    'problem.SELF_LINK': 'A step cannot lead to itself.',
    'problem.LINK_EXISTS': 'Those steps are already linked.',
    'problem.LINK_UNKNOWN': 'That link is not in this workflow.',
    'problem.REQUEST_EMPTY': 'Describe the change you want.',
    'problem.REQUEST_NOT_UNDERSTOOD': 'The request was not understood. Try “Add notify the advisor after advisor approves”, “Remove check seats”, “Rename done to Closed” or “Connect A to B”.',
    'problem.REQUEST_STEP_UNKNOWN': 'No step matches “{phrase}”.',
    'problem.REQUEST_BYPASSES_APPROVAL': 'A change request cannot remove or skip an approval. Approvals change only through review.',
    'problem.PROPOSAL_MISSING': 'There is no proposed change to apply.',
    'problem.PROPOSAL_STALE': 'The draft changed after this proposal was made. Ask for the change again.',
    'problem.PROPOSAL_BLOCKED': 'This proposal would break the workflow checks, so it cannot be applied.',
    'problem.DRAFT_INVALID': 'Fix the problems listed before sending the workflow for review.',
    'problem.STRUCTURE': '{message}',
    'view.title': 'Workflow designer: {title}',
    'view.stage': 'Stage {number}',
    'view.leadsToNext': 'Leads to “{target}”.',
    'view.leadsTo': 'Leads to “{target}” when {when}.',
    'view.removeLink': 'Remove the link to {target}',
    'view.addElement': 'Add “{name}”',
    'view.lastChecked': 'Last checked {when}.',
    'view.proposed': 'Proposed change: “{request}”',
    'view.declined': 'Declined: {reason}',
    'view.active': 'The active version was approved by {reviewer} and activated {when}.',
    'proposal.title': 'Review the workflow “{title}”',
    'proposal.summary': 'Activate “{title}” with {count} changes. Activation needs this approval.',
    'proposal.none': 'No differences from the active version.',
    'proposal.asked': '{person} sent the workflow for review',
    'proposal.policy': 'Policy: the registrar approves every workflow version',
  }),
})

/** The reader's locale: the page's lang attribute, which the shell sets. */
export const locale = () => globalThis.document?.documentElement?.lang || 'en'
const LOCALE = locale

/** One message, with its placeholders filled. Unknown keys fall back to English, then to the key. */
export const say = (key, params = {}, locale = LOCALE()) => {
  const language = String(locale).split('-')[0]
  const template = WORKFLOW_MESSAGES[language]?.[key] ?? WORKFLOW_MESSAGES.en[key] ?? key
  return template.replace(/\{(\w+)\}/g, (match, name) => (params[name] === undefined || params[name] === null ? '' : String(params[name])))
}

/** A date and time in the reader's locale. */
export const formatWhen = (iso, locale = LOCALE()) => {
  if (!iso) return ''
  try { return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) } catch { return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) }
}

export const kindLabel = (kind) => say(`kind.${kind || 'task'}`)

/** A diff record from flow-designer, as one sentence. */
export const changeText = (change) => {
  const value = (raw) => (change.field === 'kind' ? kindLabel(raw) : raw ?? '')
  return say(`change.${change.type}`, {
    ...change, kind: kindLabel(change.to?.kind).toLowerCase(), field: say(`field.${change.field}`), from: value(change.from), to: typeof change.to === 'object' && change.to ? '' : value(change.to),
  })
}

/** A problem code from flow-designer, as one sentence. `labels` maps node ids to names. */
export const problemText = (problem, labels = {}) => say(`problem.${problem.code}`, { ...problem, label: labels[problem.nodeId] || problem.nodeId || '' })

/** Errors this package raises through the host (title, message and what to do). */
export const WORKFLOW_ERRORS = Object.freeze({
  WORKFLOW_IN_REVIEW: { title: 'With the reviewer', message: 'The workflow is waiting for review, so it cannot be edited now.', action: 'Wait for the decision, or ask the reviewer to decline it.' },
  WORKFLOW_EDIT_REJECTED: { title: 'Change not made', message: 'The edit did not pass the workflow checks.', action: 'Read the message on the step and try again.' },
  WORKFLOW_INVALID: { title: 'Not ready for review', message: 'The workflow has structure or approval problems.', action: 'Fix the problems listed under Checks.' },
  WORKFLOW_REVIEW_REQUIRED: { title: 'Review needed', message: 'A workflow activates only after a reviewer approves this exact version.', action: 'Send it for review first.' },
  WORKFLOW_CHANGE_REFUSED: { title: 'Change request not applied', message: 'The proposed change cannot be applied.', action: 'Read the reason shown with the request.' },
})

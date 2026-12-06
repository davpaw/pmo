import { html } from '@highered/shared-ui'
import { shellMessage as t } from './shell-copy.js'

/**
 * A module or host view may supply `stateLabel`: the words that say whether its screens are live, sample data or demo
 * only (the owner of the screen classifies it; the kernel never decides). It is a string, or a function of the shell
 * state for a supplier that localizes. Nothing supplied means nothing is shown. The text is always rendered as text,
 * so it is not conveyed by colour alone, and always through the escaping template.
 */
export const stateLabelOf = (descriptor, state) => {
  const raw = typeof descriptor?.stateLabel === 'function' ? descriptor.stateLabel(state) : descriptor?.stateLabel
  return typeof raw === 'string' && raw.trim() ? raw.trim() : ''
}

/** Labels of the loaded modules by role id, for the shell's meta. Absent labels are left out. */
export const roleStateLabels = (modules) => Object.freeze(Object.fromEntries(modules.flatMap((module) => module.stateLabel ? [[module.role.id, module.stateLabel]] : [])))

const withState = (state, label, stateLabel) => stateLabel ? t(state, 'labelWithState', { label, state: stateLabel }) : label

/** Text of a View-as entry: the label alone, or the label with its state label. */
export const hostViewEntryText = (state, view) => withState(state, view.label, stateLabelOf(view, state))
export const roleEntryText = (state, meta, role) => withState(state, role.label, stateLabelOf({ stateLabel: meta.stateLabels?.[role.id] }, state))

/** The state label of what the shell is showing now: the open host view, else the current role's module. */
export const activeStateLabel = (state, meta, hostView) => stateLabelOf(hostView ? hostView : { stateLabel: meta.stateLabels?.[state.role] }, state)

/** Header markup for the active state label; empty when none was supplied. */
export const renderStateLabel = (state, label) => label ? html`<span class="state-label" data-state-label>${label}</span>` : ''

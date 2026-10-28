import { recordModuleWorkspaceOpened } from '@highered/demo-state'
import { servicePackagesForRole } from './service-packages.js'

/** A role opens its displayed service workspaces once; hydration and UI redraws do not reopen them. */
export const createShowcaseWorkspaceVisitObserver = ({ record = recordModuleWorkspaceOpened } = {}) => {
  let previousRole = null
  let opened = new Set()
  return (roleId, cards = []) => {
    if (roleId !== previousRole) { previousRole = roleId; opened = new Set() }
    const ready = new Set(cards.filter((card) => card.status === 'ready').map((card) => card.id))
    for (const { id: moduleId } of servicePackagesForRole(roleId)) {
      if (!ready.has(moduleId) || opened.has(moduleId)) continue
      opened.add(moduleId)
      const task = moduleId === 'reports' ? 'metrics.review' : 'status.check'
      try { record({ moduleId, task }) } catch { /* An event failure must not hide a service card. */ }
    }
  }
}

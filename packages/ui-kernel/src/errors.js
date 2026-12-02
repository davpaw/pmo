/**
 * Errors every module can raise. A module or domain adds its own with
 * `errors` on its part; the host merges them, and refuses a clash.
 */
export const BASE_ERRORS = Object.freeze({
  ACCESS_REASON_REQUIRED: { title: 'Reason needed', message: 'Opening or deciding on a student record needs a reason, and the student can see it.', action: 'Add a short reason and continue.' },
  POLICY_DENIED: { title: 'Not allowed by policy', message: 'A rule blocks this action for your role.', action: 'Open the policy trace to see which rule applied.' },
  RATE_LIMITED: { title: 'Slow down for a moment', message: 'Too many requests were sent in a short time.', action: 'Wait a few seconds and try again.' },
  NOT_AVAILABLE: { title: 'Not available yet', message: 'This part of the platform is not connected in the pilot.', action: 'Use the inbox or ask in plain language instead.' },
  LEDGER_INTEGRITY: { title: 'Changes are paused', message: 'The audit record failed its integrity check, so nothing that needs to be recorded can be saved or opened.', action: 'Operations must recover the record. Viewing still works.' },
  NOT_READY: { title: 'Not ready yet', message: 'This step is not available in the current state.', action: 'Check the status and try again.' },
})

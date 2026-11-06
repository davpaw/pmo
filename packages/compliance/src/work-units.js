/** Ids the compliance read and propose units are registered under. No imports, so every compliance file may load it first. */
export const COMPLIANCE_WORK_UNITS = Object.freeze({
  policy: 'highered.compliance.policy',
  obligation: 'highered.compliance.obligation',
  consent: 'highered.compliance.consent',
  incident: 'highered.compliance.incident',
  evidenceExport: 'highered.compliance.evidence-export',
})

/** The roles that oversee compliance: they see completion as totals, with no staff named. */
export const COMPLIANCE_OVERSIGHT_ROLES = Object.freeze(['compliance-officer', 'institution-admin', 'auditor'])

/** Retention schedule for each dataset the auditor reviews. Preview only: nothing here deletes data. */
export const RETENTION = Object.freeze([
  { id: 'ret-ledger', dataset: 'Audit ledger', keep: '7 years', records: 1840, expiring: 0, note: 'Append-only. Entries are never edited or removed early.' },
  { id: 'ret-access', dataset: 'Access log', keep: '6 years', records: 5210, expiring: 0, note: 'Students can see their own entries.' },
  { id: 'ret-ai', dataset: 'AI request records', keep: '90 days', records: 12480, expiring: 931, note: 'Only the fields sent and withheld are kept.' },
  { id: 'ret-consent', dataset: 'Consent history', keep: 'Life of the record plus 6 years', records: 3120, expiring: 0, note: 'Needed to prove what was allowed at the time.' },
  { id: 'ret-health', dataset: 'Health records', keep: 'Set by the restricted workspace', records: null, expiring: null, restricted: true, note: 'Not visible to this role.' },
])

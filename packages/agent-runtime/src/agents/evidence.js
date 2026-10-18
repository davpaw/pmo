/** Evidence references an agent attaches to what it found. */
export const twinCitation = (ref, label) => ({ kind: 'twin', ref, label })
export const recordCitation = (ref, label) => ({ kind: 'record', ref, label })
export const catalogCitation = (ref, label) => ({ kind: 'catalog', ref, label })
export const policyCitation = (ref, label) => ({ kind: 'policy', ref, label })

export const unique = (values) => [...new Set(values)]
export const sum = (values) => values.reduce((total, value) => total + value, 0)
export const dollars = (minor) => `$${(Math.abs(minor) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

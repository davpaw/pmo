/**
 * Calibration: how well expected outcomes matched what was observed.
 *
 * It tunes ranking only. A factor below one means past recommendations of that
 * kind delivered less than expected, so they rank lower; above one, more. It
 * never changes a policy threshold or approves anything: a change to policy is
 * suggested to a person (see `suggestPolicyReview`).
 */

const MIN_FACTOR = 0.5
const MAX_FACTOR = 1.5
const MIN_SAMPLES_FOR_REVIEW = 3
const REVIEW_SHORTFALL = 0.25

export const createCalibration = ({ records = [] } = {}) => {
  const log = [...records]
  const forKind = (kind) => log.filter((item) => item.kind === kind)

  const calibration = {
    /** @param {{ kind: string, expected: number, actual: number, proposalId?: string }} record */
    record(record) {
      const expected = Number(record.expected)
      const actual = Number(record.actual)
      if (!record.kind || !Number.isFinite(expected) || !Number.isFinite(actual)) throw new TypeError('calibration records need a kind and numeric expected and actual values')
      log.push({ kind: record.kind, expected, actual, proposalId: record.proposalId ?? null })
      return calibration
    },
    /** Delivered over expected for a kind, clamped; one when there is nothing to learn from. */
    factor(kind) {
      const rows = forKind(kind)
      const expected = rows.reduce((total, item) => total + item.expected, 0)
      if (!rows.length || expected <= 0) return 1
      const ratio = rows.reduce((total, item) => total + item.actual, 0) / expected
      return Math.min(MAX_FACTOR, Math.max(MIN_FACTOR, Number(ratio.toFixed(3))))
    },
    samples: (kind) => forKind(kind).length,
    records: () => log.map((item) => ({ ...item })),
    /**
     * A suggestion, never an action: when a kind keeps under-delivering, ask a
     * person to review the policy or model behind it.
     */
    suggestPolicyReview(kind) {
      const samples = forKind(kind).length
      const factor = calibration.factor(kind)
      if (samples < MIN_SAMPLES_FOR_REVIEW || factor >= 1 - REVIEW_SHORTFALL) return null
      return {
        kind,
        factor,
        samples,
        requiresApproval: true,
        suggestion: `Recommendations of kind "${kind}" delivered ${Math.round(factor * 100)}% of what was expected over ${samples} outcomes. Review the assumptions behind them.`,
      }
    },
  }
  return calibration
}

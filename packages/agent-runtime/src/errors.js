/**
 * A refusal or failure from the agent runtime. `retryable` is true only for
 * transient trouble (a timeout, a flaky service); scope, hand-off, and
 * validation refusals are never retried.
 */
export class AgentRuntimeError extends Error {
  constructor(code, message, details = {}, { retryable = false } = {}) {
    super(message)
    this.name = 'AgentRuntimeError'
    this.code = code
    this.details = details
    this.retryable = retryable
  }
}

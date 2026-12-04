import { sourceText } from './shell-copy.js'

/** Shared kernel errors retain the legacy plain-data interface; DOM copy is localized. */
export const BASE_ERRORS = Object.freeze(Object.fromEntries(["ACCESS_REASON_REQUIRED", "POLICY_DENIED", "RATE_LIMITED", "NOT_AVAILABLE", "LEDGER_INTEGRITY", "NOT_READY"].map(code => [code, Object.fromEntries(['title', 'message', 'action'].map(field => [field, sourceText(`error.${code}.${field}`)]))])))

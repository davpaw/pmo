import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { resolveInstitutionPolicyData } from '../../../src/contracts/front-door-policies.js'

/** Refuse unreadable or invalid configured data; never silently fall back to defaults. */
export const loadInstitutionPolicyData = ({ env = process.env, root = process.cwd(), read = readFileSync } = {}) => {
  const reference = env.HIGHERED_INSTITUTION_POLICY_FILE
  if (reference === undefined || reference === '') return resolveInstitutionPolicyData()
  if (typeof reference !== 'string' || !reference.trim()) throw new TypeError('HIGHERED_INSTITUTION_POLICY_FILE must name a JSON file.')
  return resolveInstitutionPolicyData(JSON.parse(read(resolve(root, reference), 'utf8')))
}

import { LTI_CONTRACT_VERSION, LTI_LAUNCH_CLAIMS, LTI_ROLE_TABLE, LTI_SERVICES, classifiedFields, modelEligibleFields, validateLtiContract } from '../src/contracts/lti.js'
import { KNOWN_PLATFORM_ROLES } from '../packages/platform-server/src/auth.js'

const errors = validateLtiContract({ knownPlatformRoles: KNOWN_PLATFORM_ROLES })
if (errors.length) throw new Error(`LTI contract validation failed:\n- ${errors.join('\n- ')}`)
const fields = classifiedFields()
const count = (kind) => fields.filter((item) => item.classification === kind).length
console.log(`LTI contract ${LTI_CONTRACT_VERSION} validates: ${LTI_LAUNCH_CLAIMS.length} launch claims, ${Object.keys(LTI_SERVICES).length} services, ${Object.keys(LTI_ROLE_TABLE).length} LTI roles mapped to platform roles that exist.`)
console.log(`Fields: ${count('identity')} identity, ${count('restricted')} restricted, ${count('none')} none; ${modelEligibleFields().length} may enter a model context.`)

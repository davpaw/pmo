import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { GW_MCP_WORK_UNIT_REGISTRY, validateGatewayMcpWorkUnits } from '../src/contracts/gw-mcp-work-units.js'
import { liveReadHandlers, workUnitCoverage } from '../packages/platform-server/src/index.js'
import { createReportsReadHandlers } from '../packages/reports/src/index.js'
import { createHousingReadHandlers } from '../packages/dorms/src/index.js'
import { createDiningReadHandlers } from '../packages/food-plans/src/index.js'
import { createParkingReadHandlers } from '../packages/parking/src/index.js'
import { createSafetyReadHandlers } from '../packages/safety/src/index.js'
import { createCampusLifeReadHandlers } from '../packages/campus-life/src/index.js'
import { createAdmissionsReadHandlers } from '../packages/admissions/src/index.js'
import { createRecruitingReadHandlers } from '../packages/recruiting/src/index.js'
import { createEnrollmentReadHandlers } from '../packages/enrollment/src/index.js'
import { createProgramsReadHandlers } from '../packages/programs/src/index.js'
import { REGISTRATION_PUBLISHED_ENTITIES, createRegistrationReadHandlersFromPublished } from '../packages/student-registration/src/index.js'
import { createAcademicsReadHandlers } from '../packages/student-academics/src/index.js'
import { CATALOG_PUBLISHED_ENTITIES, createCatalogReadHandlersFromPublished } from '../packages/catalog/src/index.js'
import { createScheduleReadHandlers } from '../packages/schedule-optimizer/src/index.js'
import { RECORDS_PUBLISHED_ENTITIES, createRecordsReadHandlersFromPublished } from '../packages/student-records/src/index.js'
import { FINANCE_PUBLISHED_ENTITIES, createFinanceReadHandlersFromPublished } from '../packages/finance-operations/src/index.js'
import { AID_PUBLISHED_ENTITIES, createStudentAidReadHandlersFromPublished } from '../packages/student-aid/src/index.js'
import { ELIGIBILITY_PUBLISHED_ENTITIES, createEligibilityReadHandlersFromPublished } from '../packages/aid-eligibility/src/index.js'
import { createSupportReadHandlers } from '../packages/student-support/src/index.js'
import { createStudentHealthReadHandlers } from '../packages/student-health/src/index.js'
import { createIdReadHandlers } from '../packages/student-id/src/index.js'
import { createPeopleReadHandlers } from '../packages/people/src/index.js'
import { createOperationsReadHandlers, createOperationsService } from '../packages/business-operations/src/index.js'
import { createComplianceReadHandlersFromPublished } from '../packages/compliance/src/index.js'
import { defaultDataset } from '../packages/synthetic-data/src/index.js'

const packagesDirectory = fileURLToPath(new URL('../packages', import.meta.url))
const directories = await readdir(packagesDirectory, { withFileTypes: true })
const packageNames = []
for (const directory of directories.filter((entry) => entry.isDirectory())) {
  try {
    const manifest = JSON.parse(await readFile(join(packagesDirectory, directory.name, 'package.json'), 'utf8'))
    if (manifest.name) packageNames.push(manifest.name)
  } catch {
    // A non-package directory does not belong in workspace classification.
  }
}
const errors = validateGatewayMcpWorkUnits({ packageNames })
if (errors.length) throw new Error(`GW MCP work-unit registry validation failed:\n- ${errors.join('\n- ')}`)
console.log(`GW MCP work-unit registry validates ${packageNames.length} workspace packages.`)

// The read handlers the platform mounts, composed as scripts/serve-platform.mjs composes them. Only the names matter
// here, so the published-data handlers are built with no data (build(null) fixes which handlers exist).
const published = (entities, build) => liveReadHandlers({ getImports: () => null, entities, build })
const readHandlers = {
  ...createAdmissionsReadHandlers(),
  ...createRecruitingReadHandlers(),
  ...createEnrollmentReadHandlers(),
  ...createProgramsReadHandlers(),
  ...published(REGISTRATION_PUBLISHED_ENTITIES, createRegistrationReadHandlersFromPublished),
  ...createAcademicsReadHandlers(),
  ...published(CATALOG_PUBLISHED_ENTITIES, createCatalogReadHandlersFromPublished),
  ...createScheduleReadHandlers(),
  ...published(RECORDS_PUBLISHED_ENTITIES, createRecordsReadHandlersFromPublished),
  ...published(FINANCE_PUBLISHED_ENTITIES, createFinanceReadHandlersFromPublished),
  ...published(AID_PUBLISHED_ENTITIES, createStudentAidReadHandlersFromPublished),
  ...published(ELIGIBILITY_PUBLISHED_ENTITIES, createEligibilityReadHandlersFromPublished),
  ...createSupportReadHandlers(),
  ...createStudentHealthReadHandlers(),
  ...createIdReadHandlers(),
  ...createPeopleReadHandlers(),
  ...createHousingReadHandlers(),
  ...createDiningReadHandlers(),
  ...createParkingReadHandlers(),
  ...createSafetyReadHandlers(),
  ...createCampusLifeReadHandlers(),
  ...createReportsReadHandlers(),
  ...createOperationsReadHandlers(createOperationsService(defaultDataset())),
  ...createComplianceReadHandlersFromPublished(null),
}
const coverage = workUnitCoverage({ workUnits: GW_MCP_WORK_UNIT_REGISTRY, readHandlers })
const { counts } = coverage
console.log(`Work-unit coverage: ${counts.served} of ${counts.total} served, ${counts.mounted} mounted only; ${counts.readsWithoutHandler} of ${counts.reads} read units have no handler.`)
if (coverage.readsWithoutHandler.length) console.log(`Read units with no handler (answer 501):\n- ${coverage.readsWithoutHandler.join('\n- ')}`)
if (coverage.unknownHandlers.length) throw new Error(`Read handlers with no matching read work unit:\n- ${coverage.unknownHandlers.join('\n- ')}`)

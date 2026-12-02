import { bootstrap } from '@highered/ui-kernel/bootstrap'
import { committeeModule, curriculumLeadModule, deanModule } from './index.js'

// The curriculum lead, plus the two bodies that review what the lead proposes.
bootstrap({ modules: [curriculumLeadModule, committeeModule, deanModule] })

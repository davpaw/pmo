import { bootstrap } from '@highered/ui-kernel/bootstrap'
import { enrollmentManagerModule, recruitingModule, talentLeadModule } from './index.js'

// The recruiter, plus the two people who approve what the recruiter proposes.
bootstrap({ modules: [recruitingModule, enrollmentManagerModule, talentLeadModule] })

import { bootstrap } from '@highered/pilot-kernel/bootstrap'
import { createAdmissionsModule } from './index.js'

// The module alone: one role, the domains it requires, and its own demo path.
bootstrap({ modules: [createAdmissionsModule({ criteria: import.meta.env.HIGHERED_ADMISSIONS_CRITERIA })] })

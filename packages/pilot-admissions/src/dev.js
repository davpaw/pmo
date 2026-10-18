import { bootstrap } from '@highered/pilot-kernel/bootstrap'
import { admissionsModule } from './index.js'

// The module alone: one role, the domains it requires, and its own demo path.
bootstrap({ modules: [admissionsModule] })

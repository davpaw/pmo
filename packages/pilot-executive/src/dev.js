import { bootstrap } from '@highered/pilot-kernel/bootstrap'
import { executiveModule } from './index.js'

// The module alone: one role, the domains it requires, and its own demo path.
bootstrap({ modules: [executiveModule] })

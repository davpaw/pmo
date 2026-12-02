import { bootstrap } from '@highered/ui-kernel/bootstrap'
import { operationsModule } from './index.js'

// The module alone: one role, the domains it requires, and its own demo path.
bootstrap({ modules: [operationsModule] })

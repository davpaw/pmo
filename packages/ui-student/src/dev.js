import { bootstrap } from '@highered/ui-kernel/bootstrap'
import '@highered/ui-catalog-browse/browse.css'
import { studentModule } from './index.js'

// The module alone: one role, the domains it requires, and its own demo path.
bootstrap({ modules: [studentModule] })

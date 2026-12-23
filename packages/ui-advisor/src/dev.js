import { bootstrap } from '@highered/ui-kernel/bootstrap'
import '@highered/ui-catalog-browse/browse.css'
import { advisorModule } from './index.js'

// The module alone: one role, the domains it requires, and its own demo path.
bootstrap({ modules: [advisorModule] })

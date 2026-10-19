import { bootstrap } from '@highered/pilot-kernel/bootstrap'
import { dataStewardModule, institutionalResearchModule } from './index.js'

// The modules alone: the analyst who designs, the steward who publishes, and the domains they need.
bootstrap({ modules: [institutionalResearchModule, dataStewardModule] })

import { bootstrap } from '@highered/pilot-kernel/bootstrap'
import { accountsModule, aidDirectorModule, aidReviewerModule } from './index.js'

// The aid reviewer who proposes, the director who sets the impact gate and decides, and student accounts.
bootstrap({ modules: [aidReviewerModule, aidDirectorModule, accountsModule] })

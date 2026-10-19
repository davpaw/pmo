import { bootstrap } from '@highered/pilot-kernel/bootstrap'
import { registrarSchedulerModule, schedulerModule } from './index.js'

// The Scheduler, plus the registrar who sets the gate and approves a scenario.
bootstrap({ modules: [schedulerModule, registrarSchedulerModule] })

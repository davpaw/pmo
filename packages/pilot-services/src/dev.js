import { bootstrap } from '@highered/pilot-kernel/bootstrap'
import { accessAdminModule, departmentAdminModule, idOfficeModule, supportCoachModule } from './index.js'

// The support coach and ID office who set their own rules, the department administrator who asks, and the access administrator who decides.
bootstrap({ modules: [supportCoachModule, idOfficeModule, departmentAdminModule, accessAdminModule] })

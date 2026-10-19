import { bootstrap } from '@highered/pilot-kernel/bootstrap'
import { diningManagerModule, eventsModeratorModule, housingCoordinatorModule, parkingManagerModule, safetyResponderModule, studentAffairsModule } from './index.js'

// The four offices that set their own rules, the moderator who drafts announcements, and student affairs who approves them.
bootstrap({ modules: [housingCoordinatorModule, diningManagerModule, parkingManagerModule, safetyResponderModule, eventsModeratorModule, studentAffairsModule] })

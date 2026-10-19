import { studentModule } from '@highered/pilot-student'
import { advisorModule } from '@highered/pilot-advisor'
import { policyModule } from '@highered/pilot-policy'
import { registrarModule } from '@highered/pilot-registrar'
import { auditorModule } from '@highered/pilot-auditor'
import { operationsModule } from '@highered/pilot-operations'
import { executiveModule } from '@highered/pilot-executive'
import { applicantModule } from '@highered/pilot-applicant'
import { admissionsModule } from '@highered/pilot-admissions'
import { aidModule } from '@highered/pilot-aid'
import { enrollmentManagerModule, recruitingModule, talentLeadModule } from '@highered/pilot-recruiting'
import { catalogManagerModule } from '@highered/pilot-catalog'
import { schedulerModule } from '@highered/pilot-scheduler'
import { accountsModule, aidDirectorModule, aidReviewerModule } from '@highered/pilot-money'
import { accessAdminModule, departmentAdminModule, idOfficeModule, supportCoachModule } from '@highered/pilot-services'
import { diningManagerModule, eventsModeratorModule, housingCoordinatorModule, parkingManagerModule, safetyResponderModule, studentAffairsModule } from '@highered/pilot-campus'
import { dataStewardModule, institutionalResearchModule } from '@highered/pilot-reports'
import { committeeModule, curriculumLeadModule, deanModule } from '@highered/pilot-programs'

/** The role switcher lists roles in this order. Each module still runs alone. */
export const suiteModules = [
  studentModule, advisorModule, policyModule, registrarModule, auditorModule,
  operationsModule, executiveModule, applicantModule, admissionsModule, aidModule,
  recruitingModule, enrollmentManagerModule, talentLeadModule,
  curriculumLeadModule, committeeModule, deanModule, catalogManagerModule, schedulerModule,
  aidReviewerModule, aidDirectorModule, accountsModule,
  supportCoachModule, idOfficeModule, departmentAdminModule, accessAdminModule,
  housingCoordinatorModule, diningManagerModule, parkingManagerModule, safetyResponderModule, eventsModeratorModule, studentAffairsModule,
  institutionalResearchModule, dataStewardModule,
]

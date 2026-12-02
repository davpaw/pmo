import { studentModule } from '@highered/ui-student'
import { advisorModule } from '@highered/ui-advisor'
import { policyModule } from '@highered/ui-policy'
import { registrarModule } from '@highered/ui-registrar'
import { auditorModule } from '@highered/ui-auditor'
import { operationsModule } from '@highered/ui-operations'
import { executiveModule } from '@highered/ui-executive'
import { applicantModule } from '@highered/ui-applicant'
import { admissionsModule } from '@highered/ui-admissions'
import { aidModule } from '@highered/ui-aid'
import { enrollmentManagerModule, recruitingModule, talentLeadModule } from '@highered/ui-recruiting'
import { catalogManagerModule } from '@highered/ui-catalog'
import { schedulerModule } from '@highered/ui-scheduler'
import { accountsModule, aidDirectorModule, aidReviewerModule } from '@highered/ui-money'
import { accessAdminModule, departmentAdminModule, idOfficeModule, supportCoachModule } from '@highered/ui-services'
import { diningManagerModule, eventsModeratorModule, housingCoordinatorModule, parkingManagerModule, safetyResponderModule, studentAffairsModule } from '@highered/ui-campus'
import { dataStewardModule, institutionalResearchModule } from '@highered/ui-reports'
import { committeeModule, curriculumLeadModule, deanModule } from '@highered/ui-programs'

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

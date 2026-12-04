import { bootstrap } from '@highered/ui-kernel/bootstrap'
import { workflowDesignerModule, workflowReviewerModule } from './index.js'

// The designer, plus the registrar who reviews each workflow version.
bootstrap({ modules: [workflowDesignerModule, workflowReviewerModule] })

import { bootstrap } from '@highered/ui-kernel/bootstrap'
import { catalogManagerModule, registrarCatalogModule } from './index.js'

// The catalog manager, plus the registrar who sets the gate and signs the release.
bootstrap({ modules: [catalogManagerModule, registrarCatalogModule] })

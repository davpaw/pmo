import { bootstrap } from '@highered/ui-kernel/bootstrap'
import { suiteModules } from './suite.js'

// Composition only: the host merges the modules' parts, routes, grants and demo paths.
bootstrap({ modules: suiteModules })

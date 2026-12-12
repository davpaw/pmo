import { bootstrap } from '@highered/ui-kernel/bootstrap'
import { suiteModules } from './suite.js'
import { atlasHostView } from './atlas.js'
import { populationHostView } from './population.js'
import './style.css'

// Composition only: the host merges the modules' parts, routes, grants and demo paths, and adds the
// Module atlas as a host view that belongs to no role.
bootstrap({ modules: suiteModules, hostViews: [atlasHostView, populationHostView] })

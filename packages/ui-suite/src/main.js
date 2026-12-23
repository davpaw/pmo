import { bootstrap } from '@highered/ui-kernel/bootstrap'
import { suiteModules } from './suite.js'
import { atlasHostView } from '@highered/module-atlas'
import { populationHostView } from './population.js'
import '@highered/module-atlas/style.css'
// The browse screens are composed into the student and advisor modules (8.83.6); their styles load once, here.
import '@highered/ui-catalog-browse/browse.css'
import './style.css'

// Composition only: the host merges the modules' parts, routes, grants and demo paths, and adds the
// Module atlas as a host view that belongs to no role.
bootstrap({ modules: suiteModules, hostViews: [atlasHostView, populationHostView] })

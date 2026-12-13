import { bootstrap } from '@highered/ui-kernel/bootstrap'
import { createAtlasHostView } from './atlas.js'
import './style.css'

bootstrap({
  modules: [],
  platformUrl: import.meta.env.DEV && __ATLAS_LOCAL_PROXY__ && import.meta.env.VITE_PLATFORM_API_URL ? location.origin : (import.meta.env.VITE_PLATFORM_API_URL || location.origin),
  hostViews: [createAtlasHostView({ suiteUrl: import.meta.env.VITE_ATLAS_SUITE_URL || 'http://localhost:5180/' })],
})

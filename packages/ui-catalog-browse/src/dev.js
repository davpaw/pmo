import { bootstrap } from '@highered/ui-kernel/bootstrap'
import './browse.css'
import { createCatalogBrowseModule } from './module.js'
import { connectBrowseUrl } from './url.js'
import { createFixtureSource } from './fixture.js'

// The module alone, over fixture data, with the page address kept in step. ?fixture=unavailable|denied|offline|unzoned shows those states.
const mode = new URLSearchParams(location.search).get('fixture')
const store = bootstrap({ modules: [createCatalogBrowseModule({ source: createFixtureSource({ mode: ['unavailable', 'denied', 'session', 'offline', 'unzoned'].includes(mode) ? mode : 'ready' }) })] })
connectBrowseUrl(store, window)

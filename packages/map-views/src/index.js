export * from './map-views.js'
export * from './campus-map.js'
export * from './pitt-oakland.js'

export const mapViewsPackage = Object.freeze({
  name: '@highered/map-views',
  scope: 'shared',
  title: 'Map views',
  summary: 'Provider-neutral map layers, viewport state, markers and rubber-band selections derived from LogMap patterns, plus the campus map data structure and a simulated Pitt Oakland campus.',
  policies: ['The service object stays available as the named mapViewService export.'],
})

export default mapViewsPackage

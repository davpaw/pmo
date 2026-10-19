export * from './map-views.js'

export const mapViewsPackage = Object.freeze({
  name: '@highered/map-views',
  scope: 'shared',
  title: 'Map views',
  summary: 'Provider-neutral map layers, viewport state, markers and rubber-band selections derived from LogMap patterns.',
  policies: ['The service object stays available as the named mapViewService export.'],
})

export default mapViewsPackage

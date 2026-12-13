export * from './atlas.js'

export const moduleAtlasModule = Object.freeze({
  name: '@highered/module-atlas',
  scope: 'institution',
  title: 'Module Atlas',
  summary: 'A directly runnable role and module matrix, also embedded by the suite.',
  policies: ['Reads the generated contract without granting roles or domain access; configured platform entry requires the existing Atlas audience.'],
})

export default moduleAtlasModule

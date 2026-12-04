export * from './flow-designer.js'
export * from './flow-review.js'

export const flowDesignerPackage = Object.freeze({
  name: '@highered/flow-designer',
  scope: 'shared',
  title: 'Flow designer',
  summary: 'Reusable, simulation-first visual workflow contract derived from the Scheduler Flow Designer.',
  policies: ['The service object stays available as the named flowDesignerService export.'],
})

export default flowDesignerPackage

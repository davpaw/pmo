import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

export const WORKSPACE_ID = 'parking'

export const createParkingService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(WORKSPACE_ID, dataset)
  const { parkingLots, parkingPermits, parkingRestrictions } = base.tables
  return Object.freeze({
    ...base,
    lots: () => parkingLots.map((lot) => ({ ...lot })),
    crowdedLots: (thresholdPct = 90) => parkingLots.filter((lot) => lot.occupancyPct >= thresholdPct).map((lot) => ({ ...lot })),
    permits: ({ status, studentId, lotId } = {}) => parkingPermits
      .filter((item) => (!status || item.status === status) && (!studentId || item.studentId === studentId) && (!lotId || item.lotId === lotId))
      .map((item) => ({ ...item })),
    /** Restrictions that have not ended as of the dataset date. */
    upcomingRestrictions: () => parkingRestrictions.filter((item) => item.endsAt > base.asOf).map((item) => ({ ...item, lotIds: [...item.lotIds] })),
  })
}
export * from './service.js'
export * from './events.js'
export * from './decisions.js'

export const parkingPackage = Object.freeze({
  name: '@highered/parking',
  scope: 'institution',
  title: 'Parking',
  summary: 'lots, permits and event restrictions.',
  policies: ['Read-only over the synthetic dataset; projections omit what a role is not entitled to see.'],
})

export default parkingPackage

export { createParkingCountFeed } from './count-feed.js'

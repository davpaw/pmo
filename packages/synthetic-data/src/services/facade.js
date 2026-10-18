import { defaultDataset } from '../generate.js'
import { createServices } from './index.js'

/**
 * The base every domain service package builds on: the dataset tables plus the workspace's own `answer`.
 * Domain packages add typed read methods; they never mutate the dataset.
 */
export const createServiceFacade = (workspaceId, dataset = defaultDataset()) => {
  const services = createServices(dataset)
  if (!services.ids.includes(workspaceId)) throw new Error(`Unknown workspace service: ${workspaceId}`)
  return Object.freeze({
    workspaceId,
    dataset: dataset.meta.id,
    asOf: dataset.meta.asOf,
    tables: dataset.tables,
    answer: (params = {}) => services.query(workspaceId, params),
  })
}

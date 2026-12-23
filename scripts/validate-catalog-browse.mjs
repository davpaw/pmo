import {
  BROWSE_REFUSALS, BROWSE_SNAPSHOT_ENTITIES, CATALOG_BROWSE_CONTRACT_ID, CATALOG_BROWSE_VERSION, CATALOG_BROWSE_WORK_UNITS, UNAVAILABLE_REASONS, UNSUPPORTED_CONSTRAINTS,
  validateCatalogBrowseContract,
} from '../src/contracts/catalog-browse.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../src/contracts/gw-mcp-work-units.js'
import { CATALOG_IMPORT_FIELDS } from '../packages/setup-orchestrator/src/catalog-import.js'
import { ENTITIES } from '../packages/customer-onboarding/src/templates.js'

// The contract must be consistent, extend work units that exist (no new unit is invented), and rest on entities and columns the import supplies.
const errors = validateCatalogBrowseContract()
const unitIds = new Set(GW_MCP_WORK_UNIT_REGISTRY.map((unit) => unit.id))
for (const unit of Object.values(CATALOG_BROWSE_WORK_UNITS)) {
  const found = GW_MCP_WORK_UNIT_REGISTRY.find((item) => item.id === unit)
  if (!found) errors.push(`${unit} is not a registered work unit`)
  else if (found.effect !== 'read') errors.push(`${unit} must stay a read`)
}
if (unitIds.has('highered.catalog.browse')) errors.push('browse must extend the existing reads, not add a unit')
for (const entity of BROWSE_SNAPSHOT_ENTITIES) if (!ENTITIES[entity]) errors.push(`snapshot entity ${entity} is not an import entity`)
const courseColumns = new Set(ENTITIES.courses.columns.map((column) => column.id))
for (const column of ['description', 'description_format', 'description_language']) if (!courseColumns.has(column)) errors.push(`courses.${column} is not in the import template`)
for (const field of ['description_format', 'description_language']) if (!CATALOG_IMPORT_FIELDS.some((item) => item.id === field && item.required === false)) errors.push(`setup catalog fields lack optional ${field}`)
const sectionColumns = new Set(ENTITIES.sections.columns.map((column) => column.id))
for (const column of ['meeting_days', 'start_time', 'end_time', 'delivery_mode', 'instructor_id', 'instructor_name', 'room_building', 'status']) if (!sectionColumns.has(column)) errors.push(`sections.${column} is not in the import template`)
if (errors.length) throw new Error(`Catalog browse contract validation failed:\n- ${errors.join('\n- ')}`)
console.log(`Catalog browse contract ${CATALOG_BROWSE_VERSION} (${CATALOG_BROWSE_CONTRACT_ID}) validates: ${Object.keys(BROWSE_REFUSALS).length} refusals, ${Object.keys(UNAVAILABLE_REASONS).length} unavailable reasons, ${Object.keys(UNSUPPORTED_CONSTRAINTS).length} unavailable facets, ${BROWSE_SNAPSHOT_ENTITIES.length} snapshot entities, extends ${Object.values(CATALOG_BROWSE_WORK_UNITS).join(' and ')}.`)

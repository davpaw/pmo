/** Synthetic public-schema descriptors only; no host imports or record values. */
export const physicalFixture = () => {
  const field = (id) => ({ id, name: id, type: 'string', required: true, nullable: false, constraints: [], key: id === 'id', privacy: 'sensitive-schema', evidence: ['schema'] })
  const entity = (id, name, fields) => ({ id, name, aliases: [], variant: 'public declared schema', evidenceClass: 'schema', schemaOwner: 'schema-tool', steward: 'operations', consumers: ['viewer'], workspaces: ['records'], supply: 'declared', sourceSystem: null, privacy: 'sensitive-schema', coverage: 'complete', override: null, evidence: [{ id: 'schema', path: 'src/schema.js', line: 1, endLine: 1, symbol: 'SCHEMA', sha256: 'a'.repeat(64), revision: null, schemaVersion: null }], fields: fields.map(field), relationships: [] })
  const column = (name, fieldId, position) => ({ name, fieldId, type: 'uuid', position, nullable: false })
  const table = (id, entityId, name, columns) => ({ id, entityId, kind: 'table', name, namespace: 'public', dialect: 'postgresql', csv: null, columns, primaryKey: ['id'], foreignKeys: [], evidence: ['schema'] })
  const person = table('person-table', 'person', 'people', [column('id', 'id', 1), column('unit_id', 'unit', 2)])
  person.foreignKeys.push({ id: 'people_unit_fk', columns: ['unit_id'], target: 'unit-table', targetColumns: ['id'] })
  const csv = { ...table('person-file', 'person', 'people.csv', [column('id', 'id', 1), column('unit', 'unit', 2)]), kind: 'csv', namespace: null, dialect: 'csv', csv: { delimiter: ',', quote: '"', encoding: 'UTF-8', header: true, lineEnding: 'CRLF' }, primaryKey: [] }
  return { version: 2, coverage: { unsupported: 0, skipped: 0, unresolved: 0, truncated: false }, entities: [entity('person', 'Person', ['id', 'unit']), entity('unit', 'Unit', ['id'])], physical: [person, table('unit-table', 'unit', 'units', [column('id', 'id', 1)]), csv], security: [{ entityId: 'person', owner: 'Records Office', steward: 'operations', custodian: 'platform-operations', atRestRequired: true, fields: [{ fieldId: 'id', protection: 'none', masked: false, owner: 'Records Office' }, { fieldId: 'unit', protection: 'mask', masked: true, owner: 'Records Office' }], evidence: ['schema'] }] }
}


/**
 * The public projection of the delivered data dictionary that the PMO Entities view is drawn from (step 6.1.59).
 *
 * The PMO metadata producer reads public sources as syntax or data and never runs code, so the dictionary it reads is
 * this generated file, `metadata/delivered-dictionary.json`, kept equal to deliveredDictionary() by a test and by
 * `metadata:check`. It holds names, types, cardinalities, keys, owners and classes: no descriptions, no key
 * references and no values. One entity per line, so each entity's evidence is a line of the file.
 */
import { attributePrivacyClass, entityPrivacyClass, resolveEntity, resolveStorage, effectiveSecurity } from '../../../src/contracts/data-dictionary.js'
import { deliveredDictionary } from './delivered-dictionary.js'

export const DICTIONARY_METADATA_PATH = 'packages/customer-onboarding/metadata/delivered-dictionary.json'
export const DICTIONARY_METADATA_VERSION = 2

/** The public projection of each delivered entity, resolved. */
export const dictionaryMetadata = (dictionary = deliveredDictionary()) => ({
  version: DICTIONARY_METADATA_VERSION,
  entities: dictionary.entities.map((entity) => {
    const result = resolveEntity(dictionary, entity.id)
    if (!result.ok) throw new Error(`The delivered dictionary entity ${entity.id} does not resolve.`)
    const resolved = result.entity
    const storage = resolveStorage(dictionary, entity.id)
    if (!storage.ok) throw new Error(`The delivered dictionary storage ${entity.id} does not resolve.`)
    const security = effectiveSecurity(resolved)
    const entityId = `highered.${entity.id}.csv`
    const tableId = (id, child = '') => `highered.${id}.table${child ? `.${child}` : ''}`
    const columns = (items, relational) => items.map((column, index) => ({
      name: column.column, fieldId: column.ordinal ? null : resolved.attributes.some(a => a.name === column.attribute) ? column.attribute : null,
      type: relational ? column.sqlType : column.type, position: index + 1,
      nullable: relational ? column.nullable : !column.required,
    }))
    // Pick public facts explicitly. Never spread layout/security objects: they may contain defaults and key references.
    const tables = storage.relational ? [storage.relational, ...storage.relational.children] : []
    const physical = tables.map((table, index) => ({
      id: tableId(entity.id, index ? table.attribute : ''), entityId, kind: 'table', name: table.table,
      namespace: table.schema, dialect: 'postgresql', csv: null, columns: columns(table.columns, true),
      primaryKey: [...table.primaryKey], foreignKeys: table.foreignKeys.map(key => ({
        id: key.name, columns: [...key.columns], target: tableId(key.references.entity), targetColumns: [...key.references.columns],
      })), evidence: ['dictionary'],
    }))
    if (storage.csv) for (const [index, csv] of [storage.csv, ...storage.csv.children].entries()) physical.push({
      id: `highered.${entity.id}.file${index ? `.${csv.attribute}` : ''}`, entityId, kind: 'csv', name: csv.fileName,
      namespace: null, dialect: 'csv', csv: { delimiter: storage.csv.dialect.delimiter, quote: storage.csv.dialect.quote, encoding: storage.csv.dialect.encoding.toUpperCase(), header: storage.csv.dialect.header, lineEnding: storage.csv.dialect.lineEnding === '\r\n' ? 'CRLF' : 'LF' },
      columns: columns(csv.columns, false), primaryKey: [], foreignKeys: [], evidence: ['dictionary'],
    })
    return {
      id: resolved.id,
      title: resolved.title,
      owner: resolved.security?.owner ?? resolved.owner,
      module: resolved.module,
      workspace: resolved.workspace,
      privacy: entityPrivacyClass(resolved),
      businessKeys: [...resolved.businessKeys],
      attributes: resolved.attributes.map((attribute) => ({
        name: attribute.name, type: attribute.type, cardinality: attribute.cardinality, classification: attribute.classification,
        privacy: attributePrivacyClass(attribute), protection: attribute.protection?.kind ?? 'none',
      })),
      physical,
      security: {
        entityId, owner: security.owner, steward: security.steward, custodian: security.custodian,
        atRestRequired: security.encryptionAtRest.required,
        fields: resolved.attributes.map(attribute => ({ fieldId: attribute.name, protection: attribute.protection?.kind ?? 'none', masked: attribute.protection?.kind === 'mask' || Boolean(attribute.protection?.mask), owner: attribute.protection?.owner ?? security.owner })),
        evidence: ['dictionary'],
      },
      relationships: resolved.relationships.map((relationship) => ({
        name: relationship.name, to: relationship.to, cardinality: relationship.cardinality,
        keys: (relationship.keys ?? []).map((key) => ({ attribute: key.attribute, targetAttribute: key.targetAttribute })),
      })),
    }
  }),
})

/** The file's exact text: one entity per line. */
export const dictionaryMetadataText = (metadata = dictionaryMetadata()) => `{"version":${metadata.version},"entities":[\n${metadata.entities.map((entity) => JSON.stringify(entity)).join(',\n')}\n]}\n`

/** The 1-based line of an entity in the file's text, or 0 when it is not there. */
export const dictionaryEntityLine = (text, entityId) => text.split('\n').findIndex((line) => line.startsWith(`{"id":${JSON.stringify(entityId)},`)) + 1

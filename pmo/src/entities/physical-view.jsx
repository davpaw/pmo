import React from 'react'
import { entityPhysicalBindings, entityFieldSecurity } from '../entity-physical.js'
import './physical.css'

const shown = (value) => value === null || value === undefined ? 'unknown' : typeof value === 'boolean' ? value ? 'yes' : 'no' : value
const protection = (field) => field ? `${field.protection}${field.masked === true ? ' · masked' : ''}` : 'unknown'
export const PhysicalGraphLabel = ({ data, showSecurity }) => <div className={`physical-node${data.stale ? ' is-stale' : ''}`}>
  <strong>{data.name}</strong><small>{data.kind === 'table' ? 'Declared table' : 'Declared CSV layout'}</small>
  {data.stale && <small>Stale or incomplete evidence</small>}
  <ul>{data.columns.map((column) => <li key={column.name}><span>{column.name} {column.primary && <abbr title="Primary key">PK</abbr>} {column.foreign && <abbr title="Foreign key">FK</abbr>}</span><code>{shown(column.type)}</code>{showSecurity && <small>{protection(column.security)} · owner: {shown(column.security?.owner)}</small>}</li>)}</ul>
  {data.remaining > 0 && <small>{data.remaining} more columns in the accessible inspector</small>}
</div>

export const PhysicalInspector = ({ snapshot, entity, onSelect }) => {
  const bindings = entityPhysicalBindings(snapshot, entity.id)
  return <section aria-label="Declared physical storage"><h4>Declared physical storage</h4>
    <p>Dictionary and source declarations only. These are not live table, deployed constraint or import-file observations.</p>
    {!bindings.length && <p>Physical storage is not recorded for this variant. It is unknown, not absent.</p>}
    {bindings.map((binding) => <section key={binding.id}>
      <h5>{binding.namespace ? `${binding.namespace}.` : ''}{binding.name} · {binding.kind === 'table' ? 'table' : 'CSV layout'}</h5>
      <p>Dialect: {shown(binding.dialect)}. Primary key: {binding.primaryKey.join(', ') || 'not declared'}.</p>
      {binding.csv && <dl><dt>Encoding</dt><dd>{binding.csv.encoding}</dd><dt>Header row</dt><dd>{shown(binding.csv.header)}</dd><dt>Delimiter</dt><dd><code>{binding.csv.delimiter === '\t' ? 'tab' : binding.csv.delimiter}</code></dd><dt>Quote</dt><dd><code>{binding.csv.quote}</code></dd><dt>Line ending</dt><dd>{binding.csv.lineEnding}</dd></dl>}
      <div className="entity-table"><table><caption>Declared columns for {binding.name}; no values or defaults</caption><thead><tr>{['Column', 'Logical field', 'Storage type', 'Position', 'Nullable', 'Keys'].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead><tbody>{binding.columns.map((column) => <tr key={column.name}><th scope="row">{column.name}</th><td>{shown(column.fieldId)}</td><td>{shown(column.type)}</td><td>{column.position}</td><td>{shown(column.nullable)}</td><td>{binding.primaryKey.includes(column.name) ? 'PK ' : ''}{binding.foreignKeys.some((key) => key.columns.includes(column.name)) ? 'FK' : ''}</td></tr>)}</tbody></table></div>
      {binding.foreignKeys.length > 0 && <div className="entity-table"><table><caption>Declared foreign keys for {binding.name}</caption><thead><tr>{['Key', 'Columns', 'Target table', 'Target columns'].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead><tbody>{binding.foreignKeys.map((key) => {
        const target = snapshot.physical.find((row) => row.id === key.target)
        return <tr key={key.id}><th scope="row">{key.id}</th><td>{key.columns.join(', ')}</td><td><button type="button" onClick={() => onSelect(target.entityId)}>{target.namespace ? `${target.namespace}.` : ''}{target.name}</button></td><td>{key.targetColumns.join(', ')}</td></tr>
      })}</tbody></table></div>}
      <p>Source evidence: {binding.evidence.join(', ')}. See the source provenance links below.</p>
    </section>)}
  </section>
}

export const SecurityInspector = ({ snapshot, entity }) => {
  const security = snapshot.security?.find((entry) => entry.entityId === entity.id)
  return <section aria-label="Declared field security"><h4>Declared field security</h4>
    <p>Protection declarations and ownership only. Encryption implementation, deployed keys, transport security and legal compliance are not verified here.</p>
    <dl><dt>Protection owner</dt><dd>{shown(security?.owner)}</dd><dt>Steward</dt><dd>{shown(security?.steward)}</dd><dt>Custodian</dt><dd>{shown(security?.custodian)}</dd><dt>Encryption at rest required by declaration</dt><dd>{shown(security?.atRestRequired)}</dd></dl>
    <div className="entity-table"><table><caption>Declared field protection and owner; no keys, references or values</caption><thead><tr><th scope="col">Field</th><th scope="col">Declared protection</th><th scope="col">Owner</th></tr></thead><tbody>{entity.fields.map((field) => {
      const row = entityFieldSecurity(snapshot, entity.id, field.id)
      return <tr key={field.id}><th scope="row">{field.name}</th><td>{protection(row)}</td><td>{shown(row?.owner)}</td></tr>
    })}</tbody></table></div>
    <p>Source evidence: {security?.evidence.join(', ') || 'not recorded'}. Unknown facts remain unknown.</p>
  </section>
}

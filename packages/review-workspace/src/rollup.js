import { CASE_STAGES, SCOPE_ATTRIBUTES, panelOf, scopeCovers } from '../../../src/contracts/review-workspace.js'

/**
 * The roll-up: dockets and their case counts grouped by the scope attributes alone (term, school, campus, major), then the
 * dockets, then the cases a person sits on. It never reads a subject, a score or a name, so no applicant appears in it.
 *
 * A person's authorities are a list of scopes; a docket is visible when any of them covers it. A scope the person does not
 * hold is not in the result at all, and asking for it answers exactly as asking for one that does not exist, so neither the
 * scope nor its size can be learned. Every count is a cell: a number, or `{ few: true }` for a count under five, or
 * `{ withheld: true }` for a cell hidden so that a total minus its visible neighbours cannot recover a small one.
 */
export const ROLLUP_LIMIT = 5
const cellOf = (count) => (count > 0 && count < ROLLUP_LIMIT ? { few: true } : { value: count })

/** Cells for sibling counts: each count under five is masked, and a single masked cell takes the smallest visible one with it. */
export const maskCells = (counts) => {
  const cells = counts.map(cellOf)
  const masked = cells.filter((cell) => cell.few).length
  if (masked === 1) {
    let smallest = -1
    cells.forEach((cell, index) => { if (cell.value > 0 && (smallest < 0 || cell.value < cells[smallest].value)) smallest = index })
    if (smallest >= 0) cells[smallest] = { withheld: true }
  }
  return cells
}

const sameValues = (path, scope) => path.every((value, index) => scope[SCOPE_ATTRIBUTES[index]] === value)
const refused = (code) => ({ ok: false, code })

export const buildRollup = ({ dockets = [], cases = [], authorities = [], path = [], docketId = null, viewerId = null } = {}) => {
  if (!Array.isArray(authorities) || authorities.length === 0) return refused('NO_SCOPE')
  if (!Array.isArray(path) || path.length > SCOPE_ATTRIBUTES.length || path.some((value) => typeof value !== 'string' || !value.trim())) return refused('PATH_INVALID')
  const visible = dockets.filter((docket) => authorities.some((authority) => scopeCovers(authority, docket.scope)))
  const inPath = visible.filter((docket) => sameValues(path, docket.scope ?? {}))
  // A path through a scope the person does not hold looks exactly like one that does not exist.
  if (path.length > 0 && inPath.length === 0) return refused('NOT_FOUND')
  const casesOf = (docket) => cases.filter((item) => item.docketId === docket.id)

  if (docketId !== null) {
    const docket = inPath.find((item) => item.id === docketId)
    if (!docket) return refused('NOT_FOUND')
    const mine = casesOf(docket)
    const stageCells = maskCells(CASE_STAGES.map((stage) => mine.filter((item) => item.stage === stage).length))
    // The cases themselves are a work list, not a roll-up: only people who sit on the panel of that docket or case may see them, and only as ids and stages.
    const onPanel = (item) => Boolean(docket.panel) && panelOf(docket, item).members.some((member) => member.personId === viewerId)
    return { ok: true, level: 'case', path, docket: { id: docket.id, title: docket.title }, total: cellOf(mine.length), stages: CASE_STAGES.map((stage, index) => ({ stage, cell: stageCells[index] })), cases: viewerId ? mine.filter(onPanel).map((item) => ({ id: item.id, stage: item.stage })) : [] }
  }

  const attribute = SCOPE_ATTRIBUTES[path.length] ?? null
  const withAttribute = attribute ? inPath.filter((docket) => typeof docket.scope?.[attribute] === 'string') : []
  const direct = attribute ? inPath.filter((docket) => typeof docket.scope?.[attribute] !== 'string') : inPath
  const values = [...new Set(withAttribute.map((docket) => docket.scope[attribute]))].sort((a, b) => a.localeCompare(b))
  const groupDockets = values.map((value) => withAttribute.filter((docket) => docket.scope[attribute] === value))
  const groupCases = groupDockets.map((list) => list.reduce((sum, docket) => sum + casesOf(docket).length, 0))
  const caseCells = maskCells(groupCases), docketCells = maskCells(groupDockets.map((list) => list.length))
  const rows = direct.map((docket) => {
    const mine = casesOf(docket)
    const stageCells = maskCells(CASE_STAGES.map((stage) => mine.filter((item) => item.stage === stage).length))
    return { id: docket.id, title: docket.title, cases: cellOf(mine.length), stages: CASE_STAGES.map((stage, index) => ({ stage, cell: stageCells[index] })) }
  })
  const all = inPath.reduce((sum, docket) => sum + casesOf(docket).length, 0)
  return {
    ok: true, level: attribute ?? 'docket', path,
    total: cellOf(all),
    groups: values.map((value, index) => ({ value, dockets: docketCells[index], cases: caseCells[index] })),
    dockets: rows,
  }
}

/** The roll-up over a workspace's own reads: the dockets named and their cases, with nothing about a case but its id, stage and docket. */
export const rollupFrom = (workspace, { docketIds = [], ...options } = {}) => {
  const dockets = docketIds.map((id) => workspace.getDocket(id)).filter(Boolean)
  const cases = dockets.flatMap((docket) => workspace.listCases(docket.id))
  return buildRollup({ dockets, cases, ...options })
}

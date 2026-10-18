export const createContext = (dataset) => {
  const { tables } = dataset
  const index = (rows, key = 'id') => new Map(rows.map((row) => [row[key], row]))
  const byStudent = (rows) => {
    const map = new Map()
    for (const row of rows) map.set(row.studentId, [...(map.get(row.studentId) || []), row])
    return map
  }
  return {
    dataset,
    t: tables,
    asOf: dataset.meta.asOf,
    students: index(tables.students),
    staff: index(tables.staff),
    sections: index(tables.sections),
    rooms: index(tables.rooms),
    applications: index(tables.applications),
    transcriptsBy: byStudent(tables.transcripts),
    enrollmentsBy: byStudent(tables.enrollments),
  }
}

export const countBy = (rows, key) => {
  const counts = {}
  for (const row of rows) {
    const value = typeof key === 'function' ? key(row) : row[key]
    counts[value] = (counts[value] || 0) + 1
  }
  return counts
}

export const number = (value) => Number(value).toLocaleString('en-US')
export const plural = (count, one, many = `${one}s`) => `${number(count)} ${count === 1 ? one : many}`
export const list = (counts) => Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([name, count]) => `${name} ${number(count)}`).join(', ')

export const result = ({ answer, nextAction, records, citations, data = {} }) => ({ answer, nextAction, records, citations, data })

export const studentLabel = (student) => `${student.name.preferred} ${student.name.last} (${student.id})`

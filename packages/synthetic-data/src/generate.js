import { PITT_CATALOG } from './catalog.js'
import { createRandom } from './prng.js'
import { generatePeople } from './gen/people.js'
import { generateAcademics } from './gen/academics.js'
import { generateStudentLife } from './gen/student-life.js'
import { generateAdmissions, generateInstitution } from './gen/institution.js'
import { generateWorkforceCandidates } from './gen/workforce-recruiting.js'

export const DEFAULT_SEED = 2026
export const DEFAULT_AS_OF = '2026-10-18T14:00:00.000Z'

/**
 * Builds the whole synthetic institution: people, a term of classes taken from the
 * Pitt catalog, enrollments, accounts, aid, campus services and the staff who run
 * them. The result is plain data. The same seed always gives the same dataset.
 */
export const generateDataset = ({ seed = DEFAULT_SEED, students = 400, asOf = DEFAULT_AS_OF } = {}) => {
  const ctx = { random: createRandom(seed), asOf, studentCount: students, tables: {} }
  generatePeople(ctx)
  generateAcademics(ctx)
  generateStudentLife(ctx)
  generateAdmissions(ctx)
  generateInstitution(ctx)
  generateWorkforceCandidates(ctx)
  return {
    meta: {
      id: `highered-synthetic-${seed}-${students}`,
      seed, asOf, mode: 'synthetic',
      disclaimer: 'Synthetic data. No real student, applicant or employee is represented.',
      catalog: { ...PITT_CATALOG.metadata, usedFor: 'class codes, titles, credits, levels and the majors a class counts toward' },
      counts: Object.fromEntries(Object.entries(ctx.tables).map(([name, rows]) => [name, rows.length])),
    },
    tables: ctx.tables,
  }
}

let cached = null
/** The default dataset, built once per process. */
export const defaultDataset = () => {
  cached ||= generateDataset()
  return cached
}

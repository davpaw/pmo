import ccac from '../data/ccac-catalog-facts.json' with { type: 'json' }
import { createPopulationManifest, validatePopulationManifest } from './population.js'
import { createRandom } from './prng.js'

export const CCAC_CATALOG_FACTS = ccac

/** Separate fact-grounded scenario: leaves all existing Pitt generation and seeds intact. */
export const generateContinuingEducationScenario = ({ catalog = CCAC_CATALOG_FACTS, seed = 2026, population = createPopulationManifest({ seed }) } = {}) => {
  const valid = validatePopulationManifest(population)
  if (!valid.ok) throw new Error(valid.reason)
  if (catalog?.version !== 1 || !catalog.courses?.length || !catalog.offerings?.length) throw new Error('A versioned catalog fact fixture with courses and offerings is required')
  const random = createRandom(seed)
  const members = population.rows.filter((row) => row.memberships.includes('continuingEducation'))
  if (members.length !== population.targets.continuingEducation) throw new Error('Continuing-education cohort does not match its population target')
  const courseIds = new Set(catalog.courses.map((course) => course.id))
  if (catalog.offerings.some((offering) => !courseIds.has(offering.courseId))) throw new Error('Catalog offering has an unknown course foreign key')
  const professors = population.rows.filter((row) => row.primaryRole === 'professor')
  if (members.length && !professors.length) throw new Error('At least one synthetic professor is required for this scenario')
  const instructors = professors.slice(0, Math.min(30, catalog.offerings.length)).map((person, index) => ({ id: person.id, displayName: `Synthetic CE instructor ${index + 1}`, synthetic: true, provenance: { displayName: 'generated', identity: 'population_manifest' } }))
  const learners = members.map((person, index) => ({ id: person.id, displayName: `Synthetic CE learner ${index + 1}`, synthetic: true, provenance: { displayName: 'generated', identity: 'population_manifest' } }))
  const sections = catalog.offerings.map((offering, index) => {
    const sourceScheduleUsable = !offering.errors?.length && (offering.occurrences?.length > 0 || ['arranged', 'self_paced'].includes(offering.scheduleType))
    const knownPrice = Number.isSafeInteger(offering.price?.amountMinor) && offering.price.amountMinor >= 0
    return {
      id: `SYN-CE-SECTION-${String(index + 1).padStart(5, '0')}`, courseId: offering.courseId, sourceOfferingId: offering.id,
      instructorId: instructors.length ? instructors[index % instructors.length].id : null,
      capacity: Math.max(20, Math.ceil(members.length / catalog.offerings.length) + 5) + random.int(0, 10), enrolled: 0,
      scheduleType: sourceScheduleUsable ? offering.scheduleType : 'arranged',
      occurrences: sourceScheduleUsable ? structuredClone(offering.occurrences || []) : [],
      scheduleDisclosure: sourceScheduleUsable ? offering.scheduleDisclosure : 'Synthetic arranged schedule: source schedule requires review.',
      timeZone: offering.timeZone,
      price: knownPrice ? structuredClone(offering.price) : { currency: offering.price?.currency || 'USD', amountMinor: random.int(25, 150) * 100 },
      fees: [], synthetic: true, purchasable: false,
      provenance: { identity: 'generated', courseId: 'source_fact', sourceOfferingId: 'source_fact', instructorId: 'generated', capacity: 'generated', enrolled: 'generated', schedule: sourceScheduleUsable ? 'source_fact' : 'generated', price: knownPrice ? 'source_fact' : 'generated', fees: 'generated_demo_assumption' },
    }
  })
  const shuffled = random.shuffle(sections)
  const enrollments = learners.map((learner, index) => {
    const section = shuffled[index % shuffled.length]
    section.enrolled++
    return { id: `SYN-CE-ENROLL-${String(index + 1).padStart(5, '0')}`, studentId: learner.id, sectionId: section.id, courseId: section.courseId, status: 'synthetic_enrolled', synthetic: true, provenance: 'generated' }
  })
  const sectionById = new Map(sections.map((section) => [section.id, section]))
  const charges = enrollments.map((enrollment, index) => ({ id: `SYN-CE-CHARGE-${String(index + 1).padStart(5, '0')}`, studentId: enrollment.studentId, enrollmentId: enrollment.id, sectionId: enrollment.sectionId, amountMinor: sectionById.get(enrollment.sectionId).price.amountMinor, currency: sectionById.get(enrollment.sectionId).price.currency, status: 'synthetic_planning_estimate', synthetic: true, provenance: { row: 'generated', amount: sectionById.get(enrollment.sectionId).provenance.price } }))
  return {
    version: 1, mode: 'synthetic_scenario_grounded_in_public_catalog', seed, asOf: population.asOf,
    disclaimer: 'Public curriculum facts ground this scenario. All people, section identities, seat counts, enrollments and planning charges are synthetic; no registration or billing occurs.',
    source: structuredClone(catalog.source), cohortTargets: { ...population.targets }, populationCounts: { ...population.counts },
    tables: { courses: structuredClone(catalog.courses), learners, instructors, sections, enrollments, charges },
  }
}

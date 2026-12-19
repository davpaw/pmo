#!/usr/bin/env node
/**
 * Builds the compact catalog slice the synthetic data generator reads.
 *
 * Source: the preprocessed 2026-2027 Undergraduate Catalog model (University of
 * Pittsburgh). Only catalog facts are kept: code, title, credits, level and the
 * degree programs a class counts toward. Descriptions, schedules, instructors
 * and seat counts in the source are placeholders and are dropped. Every person,
 * section, enrollment and account in the dataset is generated, never imported.
 *
 * Usage: node scripts/build-pitt-slice.mjs <path-to-model.json or .json.gz>
 *        PITT_CATALOG_MODEL=/path/to/model.json node scripts/build-pitt-slice.mjs
 * The catalog package ships the same model as packages/catalog/data/pitt-catalog-model.json.gz; pass that path to rebuild from it.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'
import { gunzipSync } from 'node:zlib'

const OUTPUT = fileURLToPath(new URL('../data/pitt-catalog-slice.json', import.meta.url))
const PER_SUBJECT = 28
const MAJOR_PATTERN = /, (BS|BA|BSN|BPhil|BSBA|BSE\w*|BFA|BSPH|BPH|BAH)$/i
const LEVELS = ['Freshman', 'Sophomore', 'Junior', 'Senior']

const SUBJECT_NAMES = {
  ANTH: 'Anthropology', ASTRON: 'Astronomy', BIOENG: 'Bioengineering', BIOSC: 'Biological Sciences', BUSACC: 'Accounting',
  BUSFIN: 'Finance', BUSMKT: 'Marketing', CEE: 'Civil and Environmental Engineering', CHE: 'Chemical Engineering',
  CHEM: 'Chemistry', CMPINF: 'Computing and Information', COMMRC: 'Communication', CS: 'Computer Science',
  ECE: 'Electrical and Computer Engineering', ECON: 'Economics', ENGCMP: 'English Composition', ENGLIT: 'English Literature',
  ENGR: 'Engineering', ENVSTD: 'Environmental Studies', FILMST: 'Film and Media Studies', GEOL: 'Geology and Environmental Science',
  HAA: 'History of Art and Architecture', HIST: 'History', INFSCI: 'Information Science', LING: 'Linguistics',
  MATH: 'Mathematics', MEMS: 'Mechanical Engineering and Materials Science', MUSIC: 'Music', NROSCI: 'Neuroscience',
  NUR: 'Nursing', PHIL: 'Philosophy', PHYS: 'Physics', PS: 'Political Science', PSY: 'Psychology',
  RELGST: 'Religious Studies', SOC: 'Sociology', SPAN: 'Spanish', STAT: 'Statistics', THEA: 'Theatre Arts',
}

const titleCase = (value) => String(value).toLowerCase().replace(/(^|[\s/(-])([a-z])/g, (_, sep, ch) => sep + ch.toUpperCase())
  .replace(/\b(Ii|Iii|Iv)\b/g, (roman) => roman.toUpperCase())
  .replace(/\b(And|Of|The|To|For|In|On|With|A|An)\b(?!$)/g, (word, _w, offset) => (offset === 0 ? word : word.toLowerCase()))

const source = process.argv[2] || process.env.PITT_CATALOG_MODEL
if (!source) {
  console.error('Give the catalog model: node scripts/build-pitt-slice.mjs <path-to-model.json or .json.gz> (or set PITT_CATALOG_MODEL). The catalog package ships one at packages/catalog/data/pitt-catalog-model.json.gz.')
  process.exit(2)
}
const bytes = await readFile(source)
const model = JSON.parse((bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes).toString('utf8'))

const majorCounts = new Map()
for (const course of model.catalogCourses) {
  for (const program of course.programEligibility || []) {
    if (MAJOR_PATTERN.test(program)) majorCounts.set(program, (majorCounts.get(program) || 0) + 1)
  }
}
// Majors with enough classes to build a plan from.
const majors = [...majorCounts].filter(([, count]) => count >= 8).sort(([a], [b]) => a.localeCompare(b)).map(([name]) => name)
const majorIndex = new Map(majors.map((name, index) => [name, index]))

const number = (course) => Number.parseInt(course.code.split(' ')[1], 10)
const bySubject = new Map()
for (const course of model.catalogCourses) {
  if (!Number.isFinite(number(course)) || number(course) >= 2000) continue
  const list = bySubject.get(course.subject) || []
  list.push(course)
  bySubject.set(course.subject, list)
}

const courses = []
for (const [subject, list] of [...bySubject].sort(([a], [b]) => a.localeCompare(b))) {
  const chosen = [...list]
    .sort((a, b) => ((b.programEligibility || []).length - (a.programEligibility || []).length) || number(a) - number(b))
    .slice(0, PER_SUBJECT)
    .sort((a, b) => number(a) - number(b))
  for (const course of chosen) {
    const level = number(course) < 1000 ? 0 : number(course) < 1500 ? 1 : number(course) < 1800 ? 2 : 3
    const programs = [...new Set((course.programEligibility || []).map((name) => majorIndex.get(name)).filter((index) => index !== undefined))].slice(0, 6)
    courses.push([course.code, titleCase(course.title), course.credits, level, programs, subject])
  }
}

const subjects = [...new Set(courses.map((course) => course[5]))].map((code) => [code, SUBJECT_NAMES[code] || code])

const slice = {
  metadata: {
    institution: 'University of Pittsburgh',
    source: model.metadata?.sourceCatalogName || '2026-2027 Undergraduate Catalog',
    sourceCatalogId: model.metadata?.sourceCatalogId || null,
    sourceGeneratedAt: model.metadata?.sourceGeneratedAt || null,
    academicPeriod: '2026-fall',
    note: 'Catalog facts only. Descriptions, schedules, instructors and seat counts are not carried over.',
    courseCount: courses.length,
    subjectCount: subjects.length,
    majorCount: majors.length,
  },
  levels: LEVELS,
  subjects,
  majors,
  courseColumns: ['code', 'title', 'credits', 'level', 'majors', 'subject'],
  courses,
}

await mkdir(dirname(OUTPUT), { recursive: true })
await writeFile(OUTPUT, `${JSON.stringify(slice)}\n`)
console.log(`Wrote ${OUTPUT}: ${courses.length} courses, ${subjects.length} subjects, ${majors.length} majors`)

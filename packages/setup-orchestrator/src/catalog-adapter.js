import { createCatalogImportHandoff } from './catalog-import.js'
import { createCatalogSourceSetup, getCatalogSourceSetupPrompts } from './catalog-source-setup.js'

/** Catalog is the first setup adapter and proves the module-contract pattern. */
export const catalogSetupAdapter = {
  id: 'catalog',
  title: 'Academic catalog',
  detect({ catalogSourceAvailable = false, schedulerAvailable = false } = {}) {
    return {
      detections: { catalogSourceAvailable, schedulerAvailable },
      suggestions: schedulerAvailable ? [{
        id: 'scheduler_fixed_schedule_handoff',
        label: 'Enable Scheduler handoffs for fixed schedules',
        moduleId: 'catalog', required: false, status: 'proposed', source: 'environment_detection',
      }] : [],
    }
  },
  getPrompts(run) {
    const answers = run.answers || {}
    const prompts = []
    if (!answers.institution_name) prompts.push({ id: 'institution_name', label: 'What is your institution called?', kind: 'text', required: true })
    if (!answers.catalog_start) prompts.push({
      id: 'catalog_start', label: 'How should the first catalog begin?', kind: 'choice', required: true,
      options: [{ value: 'import', label: 'Import existing catalog data' }, { value: 'start_clean', label: 'Start with an empty catalog' }],
    })
    if (answers.catalog_start === 'import' && !answers.catalog_import_format) prompts.push({
      id: 'catalog_import_format', label: 'What format is the existing catalog?', kind: 'choice', required: true,
      options: [{ value: 'csv', label: 'CSV spreadsheet' }, { value: 'tsv', label: 'TSV spreadsheet' }, { value: 'json', label: 'JSON export' }, { value: 'document_package', label: 'Catalog document package' }],
    })
    if (answers.catalog_start === 'import' && !answers.catalog_import_source_name) prompts.push({
      id: 'catalog_import_source_name', label: 'What should this catalog source be called?', kind: 'text', required: true, placeholder: 'e.g. Registrar Fall 2026 export',
    })
    if (answers.catalog_start === 'import') prompts.push(...getCatalogSourceSetupPrompts(answers))
    if (!answers.catalog_term) prompts.push({ id: 'catalog_term', label: 'What is the first academic term?', kind: 'text', required: true, placeholder: 'e.g. Fall 2026' })
    if (!answers.program_model) prompts.push({
      id: 'program_model', label: 'Which program model should be configured first?', kind: 'choice', required: true,
      options: [{ value: 'traditional', label: 'Traditional degree' }, { value: 'nursing', label: 'Nursing cohort' }, { value: 'continuing_education', label: 'Continuing Education' }],
    })
    if (['nursing', 'continuing_education'].includes(answers.program_model) && !answers.scheduler_handoff) prompts.push({
      id: 'scheduler_handoff', label: 'Should fixed-schedule assignments create Scheduler workflow drafts?', kind: 'choice', required: true,
      options: [{ value: 'connect', label: 'Connect Scheduler now' }, { value: 'later', label: 'Configure this later' }],
    })
    return prompts
  },
  buildConfig(run) {
    const answers = run.answers || {}
    const sourceResult = answers.catalog_start === 'import' ? createCatalogSourceSetup(answers) : { sourceSetup: null, errors: [] }
    const importResult = answers.catalog_start === 'import'
      ? createCatalogImportHandoff({ sourceName: answers.catalog_import_source_name, format: answers.catalog_import_format, sourceSetup: sourceResult.sourceSetup })
      : { handoff: null }
    return {
      source: answers.catalog_start || '',
      firstTerm: answers.catalog_term || '',
      programModel: answers.program_model || '',
      institutionName: answers.institution_name || '',
      fixedSchedulesEnabled: ['nursing', 'continuing_education'].includes(answers.program_model),
      schedulerHandoff: answers.scheduler_handoff === 'connect',
      importHandoff: importResult.handoff,
      sourceSetup: sourceResult.sourceSetup,
    }
  },
  install(run) {
    const config = run.moduleConfig?.catalog || this.buildConfig(run)
    return {
      resources: {
        catalogReleaseState: 'draft',
        firstTerm: config.firstTerm,
        importHandoffId: config.importHandoff?.id || null,
        fixedSchedulesEnabled: config.fixedSchedulesEnabled,
      },
    }
  },
  validate(run) {
    const config = run.moduleConfig?.catalog || this.buildConfig(run)
    const findings = []
    if (!config.institutionName) findings.push('institution name is required')
    if (!config.source) findings.push('catalog starting point is required')
    if (config.source === 'import' && !config.importHandoff) findings.push('catalog import source and format are required')
    if (config.source === 'import' && !config.sourceSetup) findings.push('catalog source setup is incomplete')
    if (!config.firstTerm) findings.push('first academic term is required')
    if (!config.programModel) findings.push('first program model is required')
    return findings
  },
}

/** The setup UI asks only the first unresolved decision from selected adapters. */
export const getNextSetupPrompt = (run, adapters = [catalogSetupAdapter]) => {
  for (const adapter of adapters) {
    if (!run.selectedModules?.includes(adapter.id)) continue
    const next = adapter.getPrompts(run)[0]
    if (next) return { ...next, moduleId: adapter.id, moduleTitle: adapter.title }
  }
  return null
}

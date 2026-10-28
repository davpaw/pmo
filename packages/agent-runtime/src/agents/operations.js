import { AgentRuntimeError } from '../errors.js'
import { defineAgent, readTool, stepTool } from '../runtime.js'
import { recordCitation } from './evidence.js'

const METRIC = 'highered.reports.metric'
const DASHBOARD = 'highered.reports.dashboard'
const REPORT_BUILD = 'highered.reports.report-build'
const DIRECTORY = 'highered.people.directory'
const PROFILE = 'highered.people.profile'
const SPACE_AVAILABILITY = 'highered.operations.space-availability'
const FACILITY_STATUS = 'highered.operations.facility-status'
const WORK_ORDER = 'highered.operations.work-order'

/** Operations and reports: build a report from known measures, and turn a facility fault into a work order. */
export const operationsAgent = defineAgent({
  id: 'operations-agent',
  tools: [
    readTool(DIRECTORY, ({ query = '' } = {}, ctx) => ({
      data: { people: ctx.services.twin.entities('person').map((person) => ({ id: person.id, name: person.attributes?.name ?? null })) },
      citations: [recordCitation('people:directory', 'People directory')],
    })),
    readTool(PROFILE, ({ personId }, ctx) => {
      const person = ctx.services.twin.getEntity({ type: 'person', id: personId })
      return { data: person ? { id: person.id, name: person.attributes?.name ?? null } : { found: false }, citations: [recordCitation(`people:profile:${personId}`, 'Person profile')] }
    }),
    readTool(METRIC, ({ metricId }, ctx) => {
      const metric = ctx.services.reports.metric(metricId)
      if (!metric) throw new AgentRuntimeError('METRIC_UNKNOWN', `No measure ${metricId}.`)
      return { data: metric, citations: [recordCitation(`metric:${metricId}`, `Definition of ${metric.label}`)] }
    }),
    readTool(DASHBOARD, ({ dashboardId = null } = {}, ctx) => ({
      data: { dashboardId, widgets: [] },
      citations: [recordCitation('reports:dashboard', 'Authorized dashboard')],
    })),
    stepTool(REPORT_BUILD, (payload) => [
      ...(Array.isArray(payload.metricIds) && payload.metricIds.length ? [] : ['metricIds are required']),
      ...(String(payload.title ?? '').trim() ? [] : ['title is required']),
    ]),
    readTool(SPACE_AVAILABILITY, ({ spaceId = null } = {}, ctx) => ({
      data: { spaceId, available: null },
      citations: [recordCitation('operations:space-availability', 'Space availability')],
    })),
    readTool(FACILITY_STATUS, ({ buildingId }, ctx) => ({
      data: { buildingId, ...ctx.services.operations.facility(buildingId) },
      citations: [recordCitation(`facility:${buildingId}`, 'Facility status')],
    })),
    stepTool(WORK_ORDER, (payload) => [...(payload.buildingId ? [] : ['buildingId is required']), ...(String(payload.issue ?? '').trim() ? [] : ['issue is required'])]),
  ],

  capabilities: {
    /** A report is built only from measures that have a definition; each one is checked before the step is prepared. */
    'report-build': async (ctx, { title, metricIds = [] }) => {
      const definitions = []
      for (const metricId of metricIds) definitions.push(await ctx.read(METRIC, { metricId }))
      const restricted = definitions.filter((metric) => metric.tier !== 'aggregate')
      ctx.step(REPORT_BUILD, { title, metricIds: [...metricIds], containsPersonLevel: restricted.length > 0 }, { summary: `Build the report "${title}" from ${metricIds.length} measure${metricIds.length === 1 ? '' : 's'}` })
      return {
        findings: { measures: definitions.map((metric) => metric.label), personLevel: restricted.map((metric) => metric.id) },
        rationale: restricted.length
          ? `The report uses ${restricted.length} person-level measure${restricted.length === 1 ? '' : 's'}, so it is proposed with that flag for review.`
          : `Every measure is an aggregate, so the report holds no person-level data.`,
      }
    },

    /** A facility fault: read the building's status and propose a work order only when something is wrong. */
    'facility-issue': async (ctx, { buildingId, issue }) => {
      const facility = await ctx.read(FACILITY_STATUS, { buildingId })
      if (facility.status === 'operational' && !facility.openWorkOrders) {
        ctx.step(WORK_ORDER, { buildingId, issue }, { summary: `Work order for ${buildingId}: ${issue}` })
        return { findings: { status: facility.status, duplicate: false }, rationale: `${buildingId} shows no open work, so a new work order is proposed.` }
      }
      if (facility.openWorkOrders) return { findings: { status: facility.status, duplicate: true, openWorkOrders: facility.openWorkOrders }, rationale: `${buildingId} already has ${facility.openWorkOrders} open work order${facility.openWorkOrders === 1 ? '' : 's'}; none is proposed.` }
      ctx.step(WORK_ORDER, { buildingId, issue, status: facility.status }, { summary: `Work order for ${buildingId}: ${issue}` })
      return { findings: { status: facility.status, duplicate: false }, rationale: `${buildingId} is ${facility.status}; a work order is proposed.` }
    },
  },
})

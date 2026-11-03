import { defaultDataset } from '@highered/synthetic-data'
/** Explicitly synthetic fixtures. Never used as a fallback for institutional records. */
export const createHealthPilotDataset = (source = defaultDataset()) => {
  const base = structuredClone(source)
  const subject = base.tables.healthIntakes[0].studentId
  const at = (days) => new Date(Date.parse(base.meta.asOf) + days * 86400000).toISOString()
  base.tables.healthAppointments = [
    { id:'demo-visit-1', studentId:subject, startsAt:at(2), place:'Synthetic Wellness Hall', kind:'clinic', status:'scheduled' },
    { id:'demo-visit-2', studentId:subject, startsAt:at(-2), place:'Synthetic Wellness Hall', kind:'immunization', status:'completed' },
  ]
  base.tables.healthAvailability = [
    { id:'demo-slot-1', startsAt:at(3), endsAt:new Date(Date.parse(at(3))+1800000).toISOString(), place:'Synthetic Wellness Hall', kind:'clinic', available:true },
    { id:'demo-slot-2', startsAt:at(4), endsAt:new Date(Date.parse(at(4))+1800000).toISOString(), place:'Synthetic Telehealth', kind:'telehealth', available:true },
  ]
  return base
}

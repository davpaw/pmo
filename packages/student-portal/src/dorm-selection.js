export const DORM_SELECTION_OPTIONS = [
  {
    id: 'north-hall',
    name: 'North Hall',
    campus: 'Oakland Campus',
    block: 'North Quad',
    distance: '4 min walk',
    vibe: 'Quiet study focused',
    amenities: ['single rooms', 'study lounge', 'bike storage'],
    busLines: ['Blue Loop', 'Campus Connector'],
    capacity: 172,
    occupancy: 'Available',
  },
  {
    id: 'oak-terrace',
    name: 'Oak Terrace',
    campus: 'Oakland Campus',
    block: 'South Green',
    distance: '7 min walk',
    vibe: 'Social and active',
    amenities: ['suite living', 'laundry', 'group kitchen'],
    busLines: ['Red Express', 'West Hill Shuttle'],
    capacity: 196,
    occupancy: 'Limited',
  },
  {
    id: 'civic-gardens',
    name: 'Civic Gardens',
    campus: 'Oakland Campus',
    block: 'East Gateway',
    distance: '11 min walk',
    vibe: 'Community and dining nearby',
    amenities: ['meal plan close', 'fitness room', 'study nooks'],
    busLines: ['Gold Line', 'Sennott Shuttle'],
    capacity: 214,
    occupancy: 'Available',
  },
  {
    id: 'river-view',
    name: 'River View',
    campus: 'Oakland Campus',
    block: 'North River',
    distance: '14 min walk',
    vibe: 'Upperclassmen and quieter nights',
    amenities: ['private lounge', 'quiet wing', 'mail room'],
    busLines: ['Lake Loop', 'Blue Loop'],
    capacity: 186,
    occupancy: 'Waitlist',
  },
]

export const buildDormSelectionModel = ({ student = {}, selectedDormId = '', preferredRanks = [] } = {}) => {
  const dormOptions = DORM_SELECTION_OPTIONS.map((option) => ({
    ...option,
    isSelected: option.id === selectedDormId,
    rank: preferredRanks.indexOf(option.id) + 1,
  }))

  const normalizedRanks = Array.isArray(preferredRanks)
    ? preferredRanks.filter((id) => DORM_SELECTION_OPTIONS.some((option) => option.id === id))
    : []

  const selected = dormOptions.find((option) => option.id === selectedDormId) || dormOptions[0]

  return {
    campusSummary: {
      campus: 'Oakland Campus',
      location: 'Oakland Campus',
      mapLabel: 'Oakland Campus resident map',
      note: `Residence recommendations for ${student.name || 'student'} based on distance, route access, and housing preference.`,
    },
    options: dormOptions,
    selectedDormId: selected?.id || '',
    selectedDorm: selected || null,
    rankChoice: normalizedRanks.length ? normalizedRanks : (selected ? [selected.id] : []),
    mapLabel: 'Oakland Campus resident map',
    rankLabel: normalizedRanks.length ? `Current rank order: ${normalizedRanks.join(' → ')}` : 'Select a residence hall to set your priority order.',
  }
}

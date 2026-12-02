/**
 * Simulated campus: the University of Pittsburgh main campus in Oakland.
 *
 * Building names are public landmarks placed at approximate positions so a map looks right; footprints are simple
 * rectangles. Rooms, capacities, parking counts, shuttle routes and facilities are invented. Nothing here comes from
 * Pitt systems, BusMap or a spatial map service, and none of it is fit for navigation or safety decisions.
 */
import { SIGNED_IN } from './campus-map.js'

const ROOM_STAFF = Object.freeze(['institution-admin', 'safety-responder', 'department-admin', 'scheduler'])
const FACILITY_STAFF = Object.freeze(['institution-admin', 'safety-responder'])
const SIMULATED = Object.freeze({ kind: 'simulated', verified: false })

const round = (value) => Math.round(value * 1e6) / 1e6
/** A closed rectangle of about width x height metres around [lon, lat]. */
const footprint = ([lon, lat], width = 60, height = 40) => {
  const dLon = width / 2 / (111_320 * Math.cos((lat * Math.PI) / 180))
  const dLat = height / 2 / 110_540
  const ring = [[lon - dLon, lat - dLat], [lon + dLon, lat - dLat], [lon + dLon, lat + dLat], [lon - dLon, lat + dLat], [lon - dLon, lat - dLat]]
  return { type: 'Polygon', coordinates: [ring.map(([x, y]) => [round(x), round(y)])] }
}
const point = (lon, lat) => ({ type: 'Point', coordinates: [lon, lat] })
const feature = (id, geometry, properties) => ({ type: 'Feature', id, geometry, properties })

const BUILDINGS = [
  ['cathedral-of-learning', 'Cathedral of Learning', 'CL', [-79.9532, 40.4443], 70, 70, 42],
  ['heinz-memorial-chapel', 'Heinz Memorial Chapel', 'HC', [-79.9514, 40.4446], 30, 50, 1],
  ['hillman-library', 'Hillman Library', 'HL', [-79.954, 40.4425], 90, 60, 5],
  ['posvar-hall', 'Wesley W. Posvar Hall', 'WWPH', [-79.9535, 40.4414], 110, 60, 6],
  ['william-pitt-union', 'William Pitt Union', 'WPU', [-79.9551, 40.4433], 60, 50, 5],
  ['litchfield-towers', 'Litchfield Towers', 'LT', [-79.9565, 40.4425], 70, 70, 22],
  ['sennott-square', 'Sennott Square', 'SENSQ', [-79.9566, 40.4415], 80, 50, 6],
  ['benedum-hall', 'Benedum Hall', 'BEH', [-79.9585, 40.4437], 70, 50, 12],
  ['thackeray-hall', 'Thackeray Hall', 'THCK', [-79.9573, 40.4441], 50, 40, 7],
  ['alumni-hall', 'Alumni Hall', 'AH', [-79.9542, 40.4455], 60, 40, 7],
  ['clapp-hall', 'Clapp Hall', 'CLAPP', [-79.9533, 40.4463], 60, 40, 5],
  ['chevron-science-center', 'Chevron Science Center', 'CHVRN', [-79.9576, 40.4459], 80, 50, 13],
  ['petersen-events-center', 'Petersen Events Center', 'PETE', [-79.9623, 40.4437], 120, 90, 3],
]
const buildingAt = Object.fromEntries(BUILDINGS.map(([id, , , at]) => [id, at]))
const near = (buildingId, east = 0, north = 0) => point(round(buildingAt[buildingId][0] + east * 0.0001), round(buildingAt[buildingId][1] + north * 0.0001))

const ROOMS = [
  ['cl-g24', 'cathedral-of-learning', 'G24', 0, 'classroom', 120],
  ['cl-324', 'cathedral-of-learning', '324', 3, 'classroom', 40],
  ['cl-commons', 'cathedral-of-learning', 'Commons Room', 1, 'study', 400],
  ['hl-g74', 'hillman-library', 'G74', 0, 'study', 60],
  ['wwph-1500', 'posvar-hall', '1500', 1, 'lecture-hall', 300],
  ['wwph-1501', 'posvar-hall', '1501', 1, 'classroom', 45],
  ['wpu-assembly', 'william-pitt-union', 'Assembly Room', 1, 'event-space', 250],
  ['sensq-5502', 'sennott-square', '5502', 5, 'classroom', 50],
  ['sensq-6100', 'sennott-square', '6100', 6, 'server-room', 0, ROOM_STAFF],
  ['beh-157', 'benedum-hall', '157', 1, 'lecture-hall', 180],
  ['beh-1201', 'benedum-hall', '1201', 12, 'laboratory', 24, ROOM_STAFF],
  ['chvrn-150', 'chevron-science-center', '150', 1, 'lecture-hall', 220],
  ['chvrn-701', 'chevron-science-center', '701', 7, 'laboratory', 16, ROOM_STAFF],
  ['clapp-l9', 'clapp-hall', 'L9', 0, 'lecture-hall', 150],
]

const PARKING = [
  ['soldiers-sailors-garage', 'Soldiers & Sailors Garage', [-79.956, 40.4451], 90, 60, ['faculty-staff', 'visitor'], 650, 488, 14],
  ['ohara-garage', "O'Hara Garage", [-79.9591, 40.4458], 70, 50, ['faculty-staff'], 420, 401, 10],
  ['lot-7', 'Lot 7 (simulated)', [-79.9609, 40.4447], 60, 40, ['student-commuter'], 160, 97, 6],
  ['petersen-garage', 'Petersen Garage (simulated)', [-79.9634, 40.4428], 70, 50, ['student-commuter', 'event'], 380, 122, 12],
]

const STOPS = [
  ['fifth-bigelow', 'Fifth Ave at Bigelow Blvd', [-79.9546, 40.445], ['campus-loop', 'prt-oakland']],
  ['forbes-bigelow', 'Forbes Ave at Bigelow Blvd', [-79.955, 40.4429], ['campus-loop', 'prt-oakland']],
  ['fifth-thackeray', 'Fifth Ave at Thackeray Ave', [-79.9578, 40.4449], ['campus-loop', 'upper-campus']],
  ['forbes-bouquet', 'Forbes Ave at Bouquet St', [-79.9566, 40.4419], ['campus-loop']],
  ['fifth-bellefield', 'Fifth Ave at Bellefield Ave', [-79.9521, 40.4458], ['prt-oakland']],
  ['petersen-stop', 'Petersen Events Center', [-79.9617, 40.4443], ['upper-campus']],
]
const stopAt = Object.fromEntries(STOPS.map(([id, , at]) => [id, at]))

const ROUTES = [
  ['campus-loop', 'Campus Loop shuttle (simulated)', 'Pitt Transportation (simulated)', ['fifth-bigelow', 'fifth-thackeray', 'forbes-bouquet', 'forbes-bigelow', 'fifth-bigelow'], 10],
  ['upper-campus', 'Upper Campus shuttle (simulated)', 'Pitt Transportation (simulated)', ['fifth-thackeray', 'petersen-stop'], 15],
  ['prt-oakland', 'Oakland bus corridor (simulated)', 'Pittsburgh Regional Transit (simulated)', ['fifth-bellefield', 'fifth-bigelow', 'forbes-bigelow'], 8],
]

const ENTRANCES = [
  ['cl-fifth-entrance', 'Cathedral of Learning, Fifth Ave entrance', 'cathedral-of-learning', 0, 3, 'Automatic door, ramp'],
  ['hl-ground-entrance', 'Hillman Library, ground floor entrance', 'hillman-library', 0, -3, 'Level entry, automatic door'],
  ['wpu-forbes-entrance', 'William Pitt Union, Forbes Ave entrance', 'william-pitt-union', 0, -2, 'Ramp, automatic door'],
  ['beh-o-hara-entrance', "Benedum Hall, O'Hara St entrance", 'benedum-hall', 0, 2, 'Level entry'],
]

const FACILITIES = [
  ['cl-generator', 'Emergency generator', 'cathedral-of-learning', 3, -3, 'power'],
  ['sensq-network-hub', 'Campus network hub', 'sennott-square', -3, 0, 'network'],
  ['steam-access-forbes', 'Steam tunnel access', 'hillman-library', 4, 3, 'utility-access'],
]

export const PITT_OAKLAND = Object.freeze({
  id: 'pitt-oakland',
  title: 'University of Pittsburgh, Oakland campus',
  institution: 'University of Pittsburgh',
  simulated: true,
  notice: 'Simulated for demonstration. Building names are public Pitt landmarks at approximate positions; rooms, capacities, parking counts, shuttle routes and facilities are invented. Not for navigation or safety use.',
  bounds: { west: -79.966, south: 40.4395, east: -79.949, north: 40.4475 },
  center: [-79.9555, 40.4438],
  layers: [
    {
      id: 'buildings', title: 'Buildings', kind: 'buildings', geometry: 'Polygon', audience: [SIGNED_IN], source: SIMULATED,
      features: BUILDINGS.map(([id, name, code, at, width, height, floors]) => feature(id, footprint(at, width, height), { name, code, floors })),
    },
    {
      id: 'rooms', title: 'Rooms', kind: 'rooms', geometry: 'Point', audience: [SIGNED_IN], source: SIMULATED,
      features: ROOMS.map(([id, buildingId, number, floor, use, capacity, audience], i) => feature(id, near(buildingId, (i % 3) - 1, (i % 2) - 0.5), {
        name: `${BUILDINGS.find(([b]) => b === buildingId)[2]} ${number}`, buildingId, number, floor, use, capacity, ...(audience ? { audience: [...audience] } : {}),
      })),
    },
    {
      id: 'parking', title: 'Parking', kind: 'parking', geometry: 'Polygon', audience: [SIGNED_IN], source: SIMULATED,
      features: PARKING.map(([id, name, at, width, height, permitTypes, capacity, occupied, accessibleSpaces]) => feature(id, footprint(at, width, height), {
        name, permitTypes, capacity, occupied, accessibleSpaces,
      })),
    },
    {
      id: 'transit-stops', title: 'Transit stops', kind: 'transit-stops', geometry: 'Point', audience: [SIGNED_IN], source: { kind: 'simulated', integration: 'busmap', verified: false },
      features: STOPS.map(([id, name, at, routes]) => feature(id, point(...at), { name, routes })),
    },
    {
      id: 'transit-routes', title: 'Transit routes', kind: 'transit-routes', geometry: 'LineString', audience: [SIGNED_IN], source: { kind: 'simulated', integration: 'busmap', verified: false },
      features: ROUTES.map(([id, name, operator, stops, headwayMinutes]) => feature(id, { type: 'LineString', coordinates: stops.map((stop) => stopAt[stop]) }, { name, operator, stops, headwayMinutes })),
    },
    {
      id: 'accessible-entrances', title: 'Accessible entrances', kind: 'accessible-entrances', geometry: 'Point', audience: [SIGNED_IN], source: SIMULATED,
      features: ENTRANCES.map(([id, name, buildingId, east, north, detail]) => feature(id, near(buildingId, east, north), { name, buildingId, detail })),
    },
    {
      id: 'facilities', title: 'Facilities and utilities', kind: 'facilities', geometry: 'Point', audience: [...FACILITY_STAFF], source: SIMULATED,
      features: FACILITIES.map(([id, name, buildingId, east, north, system]) => feature(id, near(buildingId, east, north), { name, buildingId, system })),
    },
  ],
})

export const SIMULATED_CAMPUSES = Object.freeze([PITT_OAKLAND])

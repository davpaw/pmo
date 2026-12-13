/**
 * Fixture people on the Work Floor (step 8.78.11). A person's name in an answer or a skeleton result is a link that opens an About card.
 * Who may see a person is decided here, never by the view: an 'everyone' person shows role, unit and office contact to every badge; the
 * internal fields (reports to, open items) and every 'staff' person need a staff badge. Fixture data only; never a real record.
 */
import { html } from '@highered/shared-ui'
import { FLOOR_TEXT as T, fillText } from './work-floor-model.js'

/** Badges that count as staff for the internal fields, until the Work Floor uses Atlas roles (8.79.2). */
export const STAFF_BADGES = Object.freeze(['staff', 'educator', 'institution-admin'])

export const PEOPLE = Object.freeze([
  Object.freeze({ id: 'okafor', name: 'Dr. Maria Okafor', role: 'Dean of Students', unit: 'Student Affairs', reportsTo: 'brooks', contact: 'dean-of-students@example.edu', audience: 'everyone', openItems: ['Two conduct appeals waiting for review', 'Spring orientation plan due Friday'] }),
  Object.freeze({ id: 'whitfield', name: 'Dr. Samuel Whitfield', role: 'Chair of Biology', unit: 'Department of Biology', reportsTo: 'alvarez', contact: 'biology-chair@example.edu', audience: 'everyone', openItems: ['Two role requests waiting for approval', 'Program review evidence due next month'] }),
  Object.freeze({ id: 'alvarez', name: 'Dr. Henry Alvarez', role: 'Dean of Arts and Sciences', unit: 'College of Arts and Sciences', reportsTo: 'patel', contact: 'dean-arts-sciences@example.edu', audience: 'everyone', openItems: ['Faculty hiring plan under review'] }),
  Object.freeze({ id: 'brooks', name: 'Dr. Lena Brooks', role: 'Vice President for Student Affairs', unit: 'Student Affairs', reportsTo: 'patel', contact: 'vp-student-affairs@example.edu', audience: 'staff', openItems: ['Budget review for residence life'] }),
  Object.freeze({ id: 'patel', name: 'Dr. Naomi Patel', role: 'Provost', unit: 'Office of the Provost', reportsTo: '', contact: 'provost@example.edu', audience: 'everyone', openItems: ['Accreditation self-study sign-off'] }),
  Object.freeze({ id: 'raman', name: 'Dr. Priya Raman', role: 'Case reviewer, student support', unit: 'Student Support', reportsTo: 'okafor', contact: 'case-review@example.edu', audience: 'everyone', openItems: ['Seven open cases for first-year students'] }),
  Object.freeze({ id: 'rivera', name: 'Tomas Rivera', role: 'Resident assistant, Residence Hall floor 2', unit: 'Housing and Residence Life', reportsTo: 'okafor', contact: 'Residence Hall 201', audience: 'everyone', openItems: ['Floor meeting on Thursday'] }),
])

const byId = new Map(PEOPLE.map((person) => [person.id, person]))
export const personById = (id) => byId.get(id) || null
export const isStaffBadge = (roleId) => STAFF_BADGES.includes(roleId)
export const canSeePerson = (person, roleId) => Boolean(person) && (person.audience === 'everyone' || isStaffBadge(roleId))

const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const pattern = new RegExp(`(${[...PEOPLE].sort((a, b) => b.name.length - a.name.length).map((person) => escapeRe(person.name)).join('|')})`)

/** Text with each person the viewer may see as a link to their About card; everything else stays plain, escaped text. */
export const peopleText = (text, roleId) => {
  const parts = String(text ?? '').split(pattern)
  return html`${parts.map((part, index) => {
    if (index % 2 === 0) return part
    const person = PEOPLE.find((item) => item.name === part)
    return canSeePerson(person, roleId)
      ? html`<a href="#floor" class="floor-link" data-floor-action="person" data-person="${person.id}" aria-label="${fillText(T.aboutOpen, { name: person.name })}">${person.name}</a>`
      : part
  })}`
}

/** The About card: role, unit and contact for any badge that may see the person; reports to and open items for staff badges. */
export const renderPersonCard = (personId, roleId) => {
  const person = personById(personId)
  if (!person || !canSeePerson(person, roleId)) return html`<section class="floor-about" aria-labelledby="floor-about-title"><h2 id="floor-about-title" class="floor-h" tabindex="-1">${T.aboutTitle}</h2><p>${T.aboutHidden}</p>
    <button type="button" class="secondary-button" data-floor-action="person-close">${T.aboutClose}</button></section>`
  const staff = isStaffBadge(roleId)
  const boss = person.reportsTo ? personById(person.reportsTo) : null
  return html`<section class="floor-about" aria-labelledby="floor-about-title">
    <p class="floor-eyebrow">${T.fixtureAnswer}</p>
    <h2 id="floor-about-title" class="floor-h" tabindex="-1">${T.aboutTitle}: ${person.name}</h2>
    <p class="floor-person-role">${person.role}</p>
    <dl>
      <div><dt>${T.aboutUnit}</dt><dd>${person.unit}</dd></div>
      <div><dt>${T.aboutContact}</dt><dd>${person.contact}</dd></div>
      ${staff ? html`<div><dt>${T.aboutReports}</dt><dd>${boss ? peopleText(`${boss.name}, ${boss.role}`, roleId) : T.aboutTop}</dd></div>
      <div><dt>${T.aboutOpenItems}</dt><dd><ul>${person.openItems.map((item) => html`<li>${item}</li>`)}</ul></dd></div>` : html`<p class="muted">${T.aboutStaffOnly}</p>`}
    </dl>
    <button type="button" class="secondary-button" data-floor-action="person-close">${T.aboutClose}</button>
  </section>`
}

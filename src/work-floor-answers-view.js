/** Draws a Work Floor answer in its shape: lines, table, person, sequence, or a place on the campus map with directions. */
import { html, raw } from '@highered/shared-ui'
import { BUILDINGS } from './work-floor-campus.js'
import { peopleText } from './work-floor-people.js'
import { FLOOR_TEXT as T } from './work-floor-model.js'

const renderMap = (answer) => {
  const { place, you } = answer
  const others = BUILDINGS.filter((building) => building.name !== place.name && building.name !== you.name)
  return html`<figure class="floor-map"><svg viewBox="0 0 100 100" role="img" aria-label="${fillMap(answer)}" focusable="false">
    <rect class="floor-map-ground" x="0" y="0" width="100" height="100" rx="3"></rect>
    ${others.map((building) => raw(`<circle class="floor-map-building" cx="${Number(building.x)}" cy="${Number(building.y)}" r="1.6"></circle>`))}
    ${raw(`<line class="floor-map-route" x1="${Number(you.x)}" y1="${Number(you.y)}" x2="${Number(place.x)}" y2="${Number(place.y)}"></line>`)}
    ${raw(`<circle class="floor-map-you" cx="${Number(you.x)}" cy="${Number(you.y)}" r="2.4"></circle>`)}
    ${raw(`<circle class="floor-map-place" cx="${Number(place.x)}" cy="${Number(place.y)}" r="3"></circle>`)}
  </svg>
  <figcaption><span class="floor-map-key floor-map-key--you"></span> ${T.mapYou} · <span class="floor-map-key floor-map-key--place"></span> ${place.name}</figcaption></figure>`
}
const fillMap = (answer) => `${T.mapLabel}: ${answer.place.name}. ${answer.steps.join(' ')}`

export const renderAnswerView = (answer, roleId = null) => {
  if (!answer) return ''
  if (answer.kind === 'table') {
    return html`<div class="floor-answer"><p class="floor-eyebrow">${T.fixtureAnswer}</p><h6>${answer.title}</h6>
      <table class="floor-answer-table"><thead><tr>${answer.columns.map((column) => html`<th scope="col">${column}</th>`)}</tr></thead>
      <tbody>${answer.rows.map((row) => html`<tr>${row.map((cell, index) => index === 0 ? html`<th scope="row">${cell}</th>` : html`<td>${cell}</td>`)}</tr>`)}</tbody></table>
      ${answer.note ? html`<p class="muted">${answer.note}</p>` : ''}</div>`
  }
  if (answer.kind === 'person') {
    return html`<div class="floor-answer floor-person"><p class="floor-eyebrow">${T.fixtureAnswer}</p><h6>${answer.title}</h6>
      <p class="floor-person-name">${peopleText(answer.name, roleId)}</p><p class="floor-person-role">${answer.role}</p>
      <dl>${answer.details.map(([label, value]) => html`<div><dt>${label}</dt><dd>${value}</dd></div>`)}</dl></div>`
  }
  if (answer.kind === 'sequence') {
    return html`<div class="floor-answer"><p class="floor-eyebrow">${T.fixtureAnswer}</p><h6>${answer.title}</h6>
      <ol class="floor-sequence">${answer.terms.map((term) => html`<li><strong>${term.term}</strong><ul>${term.courses.map((course) => html`<li><span class="floor-code">${course.code}</span> ${course.title}
        ${course.prereq ? html`<small>${T.needs} ${course.prereq}</small>` : ''}${course.unlocks ? html`<small>${T.unlocks} ${course.unlocks}</small>` : ''}</li>`)}</ul></li>`)}</ol></div>`
  }
  if (answer.kind === 'places') {
    return html`<div class="floor-answer floor-place"><p class="floor-eyebrow">${T.fixtureAnswer}</p><h6>${answer.title}</h6>
      ${renderMap(answer)}
      <h6 class="floor-directions-title">${T.directions}</h6><ol class="floor-directions">${answer.steps.map((step) => html`<li>${step}</li>`)}</ol>
      ${answer.lines.map((line) => html`<p>${peopleText(line, roleId)}</p>`)}</div>`
  }
  return html`<div class="floor-answer"><p class="floor-eyebrow">${T.fixtureAnswer}</p><h6>${answer.title}</h6>${answer.lines.map((line) => html`<p>${peopleText(line, roleId)}</p>`)}</div>`
}

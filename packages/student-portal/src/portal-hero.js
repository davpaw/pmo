import { escapeHtml } from './utils.js'

const DEFAULT_SCHOOL = 'University of Pittsburgh'

/**
 * The identity block of the portal header: school line, student name, school
 * name and role chips. The student name, branding and role labels can come from
 * an imported roster or an administrator, so every value is escaped here.
 *
 * @param {{ student: { name?: string }, portalBranding: { schoolNickname?: string, schoolName?: string }, roleTags: string[], homeRoute: string }} input
 * @returns {string} markup for the header's left column
 */
export const renderPortalHero = ({ student, portalBranding, roleTags, homeRoute }) => `
        <div>
          <p class="eyebrow">${escapeHtml(portalBranding.schoolNickname || portalBranding.schoolName || DEFAULT_SCHOOL)} · ${escapeHtml(homeRoute)}</p>
          <h1>${escapeHtml(student.name)}</h1>
          <p class="subline">${escapeHtml(portalBranding.schoolName || DEFAULT_SCHOOL)}</p>
          <div class="chips">${roleTags.map((label) => `<span class="chip">${escapeHtml(label)}</span>`).join('')}</div>
        </div>`

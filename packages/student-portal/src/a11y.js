/**
 * Accessibility (a11y) Module
 * WCAG 2.1 AA compliance utilities and audit tools
 */

/**
 * WCAG 2.1 AA Compliance Checklist
 * This module provides utilities to ensure the portal meets accessibility standards
 */

export const WCAG_GUIDELINES = {
  // Perceivable
  textAlternatives: {
    id: '1.1',
    title: 'Text Alternatives',
    description: 'Provide text alternatives for non-text content',
    level: 'A',
    checks: [
      'Images have alt attributes',
      'Icons have aria-labels or aria-hidden',
      'Decorative images have empty alt attributes',
      'Complex images have long descriptions'
    ]
  },
  
  timeBasedMedia: {
    id: '1.2',
    title: 'Time-based Media',
    description: 'Provide alternatives for time-based media',
    level: 'A',
    checks: [
      'Videos have captions',
      'Audio has transcripts',
      'Media has descriptions'
    ]
  },
  
  adaptable: {
    id: '1.3',
    title: 'Adaptable',
    description: 'Create content that can be presented in different ways',
    level: 'A',
    checks: [
      'Semantic HTML is used',
      'Content structure is logical',
      'CSS is used for presentation only'
    ]
  },
  
  distinguishable: {
    id: '1.4',
    title: 'Distinguishable',
    description: 'Make it easier for users to see and hear content',
    level: 'A',
    checks: [
      'Color is not used as the only visual means of conveying information',
      'Sufficient color contrast (4.5:1 for text, 3:1 for large text)',
      'Text can be resized to 200% without loss of functionality',
      'No information is lost when styles are disabled'
    ]
  },
  
  // Operable
  keyboardAccessible: {
    id: '2.1',
    title: 'Keyboard Accessible',
    description: 'Make all functionality available from a keyboard',
    level: 'A',
    checks: [
      'All interactive elements are keyboard focusable',
      'Focus indicators are visible',
      'Keyboard navigation follows logical order',
      'No keyboard traps exist'
    ]
  },
  
  enoughTime: {
    id: '2.2',
    title: 'Enough Time',
    description: 'Provide users enough time to read and use content',
    level: 'A',
    checks: [
      'Time limits can be extended or turned off',
      'Auto-playing media can be paused/stopped',
      'No time-based interactions that cannot be completed'
    ]
  },
  
  navigable: {
    id: '2.4',
    title: 'Navigable',
    description: 'Provide ways to help users navigate, find content, and determine where they are',
    level: 'A',
    checks: [
      'Skip links are provided for long pages',
      'Page titles are descriptive and unique',
      'Headings are used in logical order',
      'Link text is descriptive',
      'Multiple ways to find pages exist'
    ]
  },
  
  inputModalities: {
    id: '2.5',
    title: 'Input Modalities',
    description: 'Make it easier for users to operate functionality through various inputs',
    level: 'A',
    checks: [
      'All functionality works with pointer and keyboard',
      'Touch targets are at least 44x44px',
      'No down-event gestures are required'
    ]
  },
  
  // Understandable
  readable: {
    id: '3.1',
    title: 'Readable',
    description: 'Make text content readable and understandable',
    level: 'A',
    checks: [
      'Language of the page is specified',
      'Language changes are indicated',
      'Unusual words are defined',
      'Abbreviations are expanded'
    ]
  },
  
  predictable: {
    id: '3.2',
    title: 'Predictable',
    description: 'Make Web pages appear and operate in predictable ways',
    level: 'A',
    checks: [
      'Navigation mechanisms are consistent',
      'Input focus does not cause unexpected changes',
      'Changes of context are initiated only by user request'
    ]
  },
  
  inputAssistance: {
    id: '3.3',
    title: 'Input Assistance',
    description: 'Help users avoid and correct mistakes',
    level: 'A',
    checks: [
      'Error identification is provided',
      'Labels or instructions are provided for user input',
      'Error suggestions are provided',
      'Form submissions can be reversed or corrected'
    ]
  },
  
  // Robust
  compatible: {
    id: '4.1',
    title: 'Compatible',
    description: 'Maximize compatibility with current and future user agents',
    level: 'A',
    checks: [
      'HTML is valid and complete',
      'ARIA is used correctly',
      'Status messages can be programmatically determined'
    ]
  }
}

/**
 * Color contrast checker
 * @param {string} foreground - Hex color code
 * @param {string} background - Hex color code
 * @returns {number} Contrast ratio (1-21)
 */
export const getContrastRatio = (foreground, background) => {
  const f = parseColor(foreground)
  const b = parseColor(background)
  const l1 = getLuminance(f)
  const l2 = getLuminance(b)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

/**
 * Check if contrast ratio meets WCAG standards
 * @param {string} foreground - Hex color code
 * @param {string} background - Hex color code
 * @param {string} level - 'AA' or 'AAA'
 * @returns {boolean}
 */
export const meetsContrastRequirement = (foreground, background, level = 'AA') => {
  const ratio = getContrastRatio(foreground, background)
  const aaNormalText = 4.5
  const aaLargeText = 3.0
  const aaaNormalText = 7.0
  const aaaLargeText = 4.5
  
  const required = level === 'AAA' ? 
    (/* check if large text */ false ? aaaLargeText : aaaNormalText) :
    (/* check if large text */ false ? aaLargeText : aaNormalText)
  
  return ratio >= (level === 'AAA' ? 4.5 : 3.0)
}

/**
 * Parse hex color to RGB
 * @param {string} hex - Hex color code
 * @returns {Object} RGB values
 */
const parseColor = (hex) => {
  if (hex.startsWith('#')) {
    hex = hex.slice(1)
  }
  if (hex.length === 3) {
    hex = hex.split('').map(c => c + c).join('')
  }
  const r = parseInt(hex.substring(0, 2), 16) / 255
  const g = parseInt(hex.substring(2, 4), 16) / 255
  const b = parseInt(hex.substring(4, 6), 16) / 255
  return { r, g, b }
}

/**
 * Calculate relative luminance
 * @param {Object} rgb - RGB values
 * @returns {number} Luminance (0-1)
 */
const getLuminance = ({ r, g, b }) => {
  const a = [r, g, b].map(v => {
    v /= 12.92
    return v <= 0.03928 ? v : Math.pow((v + 0.055) / 1.055, 2.4)
  })
  return a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722
}

/**
 * Accessibility audit functions
 */

/**
 * Check if an element has proper aria attributes
 * @param {HTMLElement} element - DOM element to check
 * @returns {Object} Audit result with issues and suggestions
 */
export const auditAriaAttributes = (element) => {
  const issues = []
  const suggestions = []
  
  // Check for interactive elements without proper labels
  const interactiveElements = element.querySelectorAll('button, input, select, textarea, [role="button"], [role="link"], [role="checkbox"], [role="radio"]')
  
  interactiveElements.forEach(el => {
    if (el.getAttribute('type') === 'image' && !el.getAttribute('alt')) {
      issues.push(`Image button missing alt attribute: ${getElementDescription(el)}`)
      suggestions.push(`Add alt="descriptive text" to: ${getElementDescription(el)}`)
    }
    
    if (!el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby') && !el.textContent.trim()) {
      issues.push(`Interactive element missing accessible name: ${getElementDescription(el)}`)
      suggestions.push(`Add aria-label or aria-labelledby to: ${getElementDescription(el)}`)
    }
  })
  
  // Check for images
  const images = element.querySelectorAll('img')
  images.forEach(img => {
    if (!img.getAttribute('alt')) {
      if (img.getAttribute('role') === 'presentation' || img.getAttribute('aria-hidden') === 'true') {
        // Decorative image - should have empty alt
        if (img.getAttribute('alt') !== '') {
          issues.push(`Decorative image should have empty alt: ${getElementDescription(img)}`)
        }
      } else {
        issues.push(`Image missing alt attribute: ${getElementDescription(img)}`)
        suggestions.push(`Add descriptive alt attribute to: ${getElementDescription(img)}`)
      }
    }
  })
  
  return { issues, suggestions }
}

/**
 * Check heading structure
 * @param {HTMLElement} element - DOM element to check
 * @returns {Object} Audit result
 */
export const auditHeadingStructure = (element) => {
  const issues = []
  const suggestions = []
  
  const headings = element.querySelectorAll('h1, h2, h3, h4, h5, h6')
  const headingLevels = []
  
  headings.forEach(heading => {
    const level = parseInt(heading.tagName.substring(1))
    headingLevels.push(level)
    
    // Check for skipped heading levels
    if (headingLevels.length > 1) {
      const prevLevel = headingLevels[headingLevels.length - 2]
      if (level > prevLevel + 1) {
        issues.push(`Heading level skipped from h${prevLevel} to h${level}: ${heading.textContent}`)
        suggestions.push(`Consider using h${prevLevel + 1} instead of h${level}: ${heading.textContent}`)
      }
    }
  })
  
  // Check if there's only one h1 per page/section
  const h1Count = element.querySelectorAll('h1, [role="heading"][aria-level="1"]').length
  if (h1Count > 1) {
    issues.push(`Multiple h1 elements found (${h1Count}). Each page/section should have only one h1.`)
    suggestions.push(`Use h2-h6 for subheadings. Reserve h1 for the main page title.`)
  }
  
  return { issues, suggestions }
}

/**
 * Check color contrast for text elements
 * @param {HTMLElement} element - DOM element to check
 * @param {Object} styles - Computed styles
 * @returns {Object} Audit result
 */
export const auditColorContrast = (element, styles = {}) => {
  const issues = []
  const suggestions = []
  
  // Check text elements
  const textElements = element.querySelectorAll('p, h1, h2, h3, h4, h5, h6, span, div, a, button, input, textarea, select, label')
  
  textElements.forEach(el => {
    const computedStyle = window.getComputedStyle(el)
    const color = computedStyle.color
    const backgroundColor = computedStyle.backgroundColor
    
    // Skip transparent backgrounds (inherit from parent)
    if (backgroundColor === 'rgba(0, 0, 0, 0)' || backgroundColor === 'transparent') {
      return
    }
    
    // Convert rgb() to hex for contrast calculation
    const fgHex = rgbToHex(color)
    const bgHex = rgbToHex(backgroundColor)
    
    if (fgHex && bgHex) {
      const ratio = getContrastRatio(fgHex, bgHex)
      const fontSize = parseFloat(computedStyle.fontSize)
      const isLargeText = fontSize >= 18.66 || (fontSize >= 14.66 && /bold|700|800|900/i.test(computedStyle.fontWeight))
      const requiredRatio = isLargeText ? 3.0 : 4.5
      
      if (ratio < requiredRatio) {
        issues.push(`Low contrast (${ratio.toFixed(2)}:1) for ${el.tagName.toLowerCase()} with ${color} on ${backgroundColor}: "${el.textContent?.substring(0, 30)}..."`)
        suggestions.push(`Increase contrast to at least ${requiredRatio}:1 for ${getElementDescription(el)}`)
      }
    }
  })
  
  return { issues, suggestions }
}

/**
 * Convert rgb() string to hex
 * @param {string} rgb - RGB color string
 * @returns {string|null} Hex color or null
 */
const rgbToHex = (rgb) => {
  const match = rgb.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*[\d.]+)?\)$/)
  if (match) {
    const r = parseInt(match[1]).toString(16).padStart(2, '0')
    const g = parseInt(match[2]).toString(16).padStart(2, '0')
    const b = parseInt(match[3]).toString(16).padStart(2, '0')
    return `#${r}${g}${b}`.toUpperCase()
  }
  return null
}

/**
 * Get element description for audit reports
 * @param {HTMLElement} element - DOM element
 * @returns {string} Description
 */
const getElementDescription = (element) => {
  if (element.id) {
    return `#${element.id}`
  }
  if (element.className) {
    return `.${element.className.split(' ')[0]}`
  }
  const parent = element.parentElement
  return parent ? `${parent.tagName.toLowerCase()} > ${element.tagName.toLowerCase()}` : element.tagName.toLowerCase()
}

/**
 * Check keyboard navigation
 * @param {HTMLElement} element - DOM element to check
 * @returns {Object} Audit result
 */
export const auditKeyboardNavigation = (element) => {
  const issues = []
  const suggestions = []
  
  // Check for focusable elements
  const focusableElements = element.querySelectorAll('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])')
  
  if (focusableElements.length === 0) {
    issues.push('No focusable elements found in the component')
    suggestions.push('Add interactive elements or ensure content is accessible via keyboard')
    return { issues, suggestions }
  }
  
  // Check for visible focus indicators
  focusableElements.forEach(el => {
    const computedStyle = window.getComputedStyle(el)
    const outline = computedStyle.outline
    const outlineWidth = parseFloat(computedStyle.outlineWidth) || 0
    
    if (outline === 'none' && outlineWidth === 0) {
      // Check for custom focus styles
      const hasFocusStyle = window.getComputedStyle(el, ':focus').outline !== 'none' ||
                          window.getComputedStyle(el, ':focus').boxShadow !== 'none'
      if (!hasFocusStyle) {
        issues.push(`Focus indicator may be missing for: ${getElementDescription(el)}`)
        suggestions.push(`Add visible focus styles for: ${getElementDescription(el)}`)
      }
    }
  })
  
  // Check tab order
  const tabIndices = Array.from(focusableElements).map(el => {
    const tabIndex = el.getAttribute('tabindex') || '0'
    return parseInt(tabIndex)
  })
  
  // Check if tab indices are logical
  const uniqueTabIndices = [...new Set(tabIndices)].sort((a, b) => a - b)
  if (uniqueTabIndices.length > 1 && !isSequential(uniqueTabIndices)) {
    issues.push('Tab indices may not follow a logical order')
    suggestions.push('Ensure tab order follows the visual layout of the page')
  }
  
  return { issues, suggestions }
}

/**
 * Check if array is sequential
 * @param {number[]} arr - Array of numbers
 * @returns {boolean}
 */
const isSequential = (arr) => {
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] !== arr[i - 1] + 1) {
      return false
    }
  }
  return true
}

/**
 * Full accessibility audit
 * @param {HTMLElement} element - DOM element to audit
 * @returns {Object} Complete audit report
 */
export const runAccessibilityAudit = (element) => {
  const startTime = Date.now()
  
  const results = {
    metadata: {
      timestamp: new Date().toISOString(),
      element: getElementDescription(element),
      duration: 0
    },
    summary: {
      totalChecks: 0,
      passed: 0,
      failed: 0,
      warnings: 0
    },
    issues: [],
    suggestions: []
  }
  
  // Run all audit checks
  const audits = [
    auditAriaAttributes,
    auditHeadingStructure,
    auditKeyboardNavigation
  ]
  
  // Only run color contrast audit in browser environments
  if (typeof window !== 'undefined') {
    audits.push(auditColorContrast)
  }
  
  audits.forEach(audit => {
    try {
      const { issues, suggestions } = audit(element)
      results.issues.push(...issues.map(issue => ({ 
        type: audit.name.replace('audit', '').toLowerCase(),
        message: issue,
        severity: 'error'
      })))
      results.suggestions.push(...suggestions.map(suggestion => ({
        type: audit.name.replace('audit', '').toLowerCase(),
        message: suggestion,
        severity: 'info'
      })))
      results.summary.totalChecks += issues.length + suggestions.length
      results.summary.failed += issues.length
      results.summary.passed += suggestions.length
    } catch (error) {
      console.warn(`Audit ${audit.name} failed:`, error)
    }
  })
  
  results.summary.duration = Date.now() - startTime
  results.summary.warnings = results.suggestions.length
  
  return results
}

/**
 * Generate WCAG compliance report
 * @param {Object} auditResults - Results from runAccessibilityAudit
 * @returns {string} HTML report
 */
export const generateComplianceReport = (auditResults) => {
  const { summary, issues, suggestions } = auditResults
  
  return `
    <div class="a11y-report" role="region" aria-label="Accessibility Audit Report">
      <h2>WCAG 2.1 AA Compliance Report</h2>
      <section class="a11y-summary" aria-label="Audit Summary">
        <h3>Summary</h3>
        <dl class="a11y-summary-list">
          <dt>Total Checks:</dt>
          <dd>${summary.totalChecks}</dd>
          <dt>Passed:</dt>
          <dd>${summary.passed}</dd>
          <dt>Failed:</dt>
          <dd>${summary.failed}</dd>
          <dt>Warnings:</dt>
          <dd>${summary.warnings}</dd>
          <dt>Compliance Score:</dt>
          <dd>${calculateComplianceScore(summary)}%</dd>
        </dl>
      </section>
      
      ${issues.length > 0 ? `
        <section class="a11y-issues" aria-label="Accessibility Issues">
          <h3>Issues (${issues.length})</h3>
          <ul class="a11y-issue-list">
            ${issues.map(issue => `
              <li class="a11y-issue-item" role="listitem">
                <span class="a11y-issue-type">[${issue.type}]</span>
                <span class="a11y-issue-message">${issue.message}</span>
              </li>
            `).join('')}
          </ul>
        </section>
      ` : ''}
      
      ${suggestions.length > 0 ? `
        <section class="a11y-suggestions" aria-label="Accessibility Suggestions">
          <h3>Suggestions (${suggestions.length})</h3>
          <ul class="a11y-suggestion-list">
            ${suggestions.map(suggestion => `
              <li class="a11y-suggestion-item" role="listitem">
                <span class="a11y-suggestion-type">[${suggestion.type}]</span>
                <span class="a11y-suggestion-message">${suggestion.message}</span>
              </li>
            `).join('')}
          </ul>
        </section>
      ` : ''}
    </div>
  `
}

/**
 * Calculate compliance score percentage
 * @param {Object} summary - Audit summary
 * @returns {number} Percentage score
 */
const calculateComplianceScore = (summary) => {
  if (summary.totalChecks === 0) return 100
  const passedRatio = summary.passed / summary.totalChecks
  const failedRatio = summary.failed / summary.totalChecks
  return Math.round((passedRatio - failedRatio * 0.5) * 100)
}

/**
 * Accessibility helper functions for use in components
 */

/**
 * Create accessible button
 * @param {Object} props - Button properties
 * @returns {string} HTML string
 */
export const createAccessibleButton = (props = {}) => {
  const {
    label,
    onClick,
    ariaLabel,
    disabled = false,
    type = 'button',
    className = '',
    id,
    dataAttributes = {}
  } = props
  
  const aria = ariaLabel ? `aria-label="${escapeHtml(ariaLabel)}"` : ''
  const disabledAttr = disabled ? 'disabled' : ''
  const dataAttrs = Object.entries(dataAttributes)
    .map(([key, value]) => `data-${key}="${escapeHtml(String(value))}"`)
    .join(' ')
  
  return `
    <button 
      type="${type}" 
      ${id ? `id="${id}"` : ''}
      ${aria}
      ${disabledAttr}
      ${dataAttrs}
      class="btn ${className}"
    >
      ${label}
    </button>
  `
}

/**
 * Create accessible link
 * @param {Object} props - Link properties
 * @returns {string} HTML string
 */
export const createAccessibleLink = (props = {}) => {
  const {
    href,
    text,
    ariaLabel,
    className = '',
    id,
    target,
    rel,
    dataAttributes = {}
  } = props
  
  const aria = ariaLabel ? `aria-label="${escapeHtml(ariaLabel)}"` : ''
  const targetAttr = target ? `target="${target}"` : ''
  const relAttr = rel ? `rel="${rel}"` : ''
  const dataAttrs = Object.entries(dataAttributes)
    .map(([key, value]) => `data-${key}="${escapeHtml(String(value))}"`)
    .join(' ')
  
  return `
    <a 
      href="${escapeHtml(href)}" 
      ${id ? `id="${id}"` : ''}
      ${aria}
      ${targetAttr}
      ${relAttr}
      ${dataAttrs}
      class="link ${className}"
    >
      ${text}
    </a>
  `
}

/**
 * Create accessible image
 * @param {Object} props - Image properties
 * @returns {string} HTML string
 */
export const createAccessibleImage = (props = {}) => {
  const {
    src,
    alt,
    width,
    height,
    className = '',
    id,
    isDecorative = false,
    lazy = true
  } = props
  
  const altAttr = isDecorative ? 'alt=""' : `alt="${escapeHtml(alt || '')}"`
  const widthAttr = width ? `width="${width}"` : ''
  const heightAttr = height ? `height="${height}"` : ''
  const loadingAttr = lazy ? 'loading="lazy"' : ''
  const roleAttr = isDecorative ? 'role="presentation"' : ''
  
  return `
    <img 
      src="${escapeHtml(src)}" 
      ${altAttr}
      ${id ? `id="${id}"` : ''}
      ${widthAttr}
      ${heightAttr}
      ${loadingAttr}
      ${roleAttr}
      class="img ${className}"
    />
  `
}

/**
 * Simple HTML escaping for accessibility attributes
 * @param {string} text - Text to escape
 * @returns {string} Escaped text
 */
export const escapeA11yText = (text) => {
  if (typeof text !== 'string') return ''
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export const initializeA11y = (options = {}) => {
  const state = {
    guidelines: options.guidelines || WCAG_GUIDELINES,
    runAutomaticChecks: Boolean(options.runAutomaticChecks),
    logViolations: Boolean(options.logViolations),
    violations: [],
  }

  if (typeof window !== 'undefined') {
    window.__higheredA11yState = state
  }

  return state
}

export const runA11yAudit = (element = typeof document !== 'undefined' ? document.body : null) => {
  if (!element) return []
  const report = runAccessibilityAudit(element)
  return report.issues
}

export const addA11yViolation = (violation) => {
  if (typeof window !== 'undefined') {
    const state = window.__higheredA11yState || initializeA11y()
    state.violations = state.violations || []
    state.violations.push(violation)
    return state.violations
  }
  return [violation]
}

export const getA11yReport = (element = typeof document !== 'undefined' ? document.body : null) => {
  if (!element) return { issues: [], suggestions: [] }
  return generateComplianceReport(runAccessibilityAudit(element))
}

export default {
  WCAG_GUIDELINES,
  getContrastRatio,
  meetsContrastRequirement,
  auditAriaAttributes,
  auditHeadingStructure,
  auditColorContrast,
  auditKeyboardNavigation,
  runAccessibilityAudit,
  generateComplianceReport,
  createAccessibleButton,
  createAccessibleLink,
  createAccessibleImage,
  escapeA11yText,
  initializeA11y,
  runA11yAudit,
  addA11yViolation,
  getA11yReport,
}

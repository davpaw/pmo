/**
 * Classes Widget
 * Student classes and academic information widget
 */

import { escapeHtml } from '../utils.js'
import { WIDGET_REGISTRY } from '../constants.js'

const widgetConfig = WIDGET_REGISTRY.find(w => w.id === 'classes')

/**
 * Classes Widget Component
 */
export const ClassesWidget = {
  id: 'classes',
  label: widgetConfig?.label || 'Classes',
  glyph: widgetConfig?.glyph || 'calendar',
  size: widgetConfig?.size || 'medium',
  
  /**
   * Initialize the widget
   * @param {Object} options - Widget initialization options
   */
  init: async function(options = {}) {
    this.options = options
    this.element = null
    this.isInitialized = false
    return this
  },
  
  /**
   * Render the widget HTML
   * @param {Object} data - Data to render
   * @returns {string} HTML string
   */
  render: function(data = {}) {
    const student = data.student || {}
    const classes = data.classes || []
    const phase = data.phase || 'midterm'
    
    const classList = classes.map(cls => `
      <li class="class-item">
        <strong>${escapeHtml(cls.code)}</strong>: ${escapeHtml(cls.title)}
        <small>${escapeHtml(cls.instructor || 'Staff')}</small>
      </li>
    `).join('')

    return `
      <section class="widget classes-widget" aria-labelledby="classes-widget-title">
        <h3 id="classes-widget-title">${escapeHtml(this.label)}</h3>
        <div class="widget-content">
          <p class="widget-description">Your current courses and academic information.</p>
          ${classList.length > 0 ? `
            <ul class="class-list">
              ${classList}
            </ul>
          ` : `
            <p class="empty-state">No classes scheduled for this term.</p>
          `}
          <div class="widget-actions">
            <button class="btn btn-small" data-action="refresh-classes">Refresh</button>
            <button class="btn btn-small btn-secondary" data-action="view-schedule">View Schedule</button>
          </div>
        </div>
      </section>
    `
  },
  
  /**
   * Destroy the widget and clean up
   */
  destroy: function() {
    if (this.element) {
      this.element.remove()
    }
    this.isInitialized = false
    return Promise.resolve()
  },
  
  /**
   * Get widget metadata
   */
  getMeta: function() {
    return {
      id: this.id,
      label: this.label,
      glyph: this.glyph,
      size: this.size,
      category: 'Academics',
      description: 'View and manage your current classes and course information'
    }
  }
}

/**
 * Default export for dynamic imports
 */
export default ClassesWidget

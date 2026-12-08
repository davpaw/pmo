/**
 * Schedule Widget
 * Handles student schedule display and management
 */

export const ScheduleWidget = {
  id: 'schedule',
  label: 'Schedule',
  glyph: 'calendar',
  size: 'medium',
  
  async init() {
    // Initialize widget state
    this.state = {
      loaded: false,
      courses: [],
      currentWeek: new Date(),
    }
    return Promise.resolve()
  },
  
  async loadData(student) {
    // Simulate loading schedule data
    this.state.courses = [
      {
        id: 'cs101',
        title: 'Introduction to Computer Science',
        time: 'Mon, Wed, Fri 10:00-11:30 AM',
        location: 'Benedum Hall 124',
        instructor: 'Dr. Smith',
        status: 'registered'
      },
      {
        id: 'math202',
        title: 'Calculus II',
        time: 'Tue, Thu 2:00-3:30 PM',
        location: 'Cathedral of Learning G24',
        instructor: 'Prof. Johnson',
        status: 'registered'
      }
    ]
    this.state.loaded = true
  },
  
  render(student) {
    if (!this.state.loaded) {
      return `<div class="widget widget-schedule"><h3>Schedule</h3><p>Loading schedule...</p></div>`
    }
    
    const coursesHtml = this.state.courses.map(course => `
      <div class="course-card">
        <h4>${course.title}</h4>
        <p class="course-time">${course.time}</p>
        <p class="course-location">${course.location}</p>
        <p class="course-instructor">${course.instructor}</p>
        <span class="status-badge status-${course.status}">${course.status}</span>
      </div>
    `).join('')
    
    return `
      <div class="widget widget-schedule">
        <h3>Schedule</h3>
        <div class="course-list">
          ${coursesHtml}
        </div>
      </div>
    `
  },
  
  destroy() {
    // Cleanup resources
    return Promise.resolve()
  }
}

export default ScheduleWidget
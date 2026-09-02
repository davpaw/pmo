/**
 * Registration Widget
 * Handles course registration functionality
 */

export const RegistrationWidget = {
  id: 'registration',
  label: 'Registration',
  glyph: 'target',
  size: 'medium',
  
  async init() {
    this.state = {
      loaded: false,
      registrationStatus: 'not_started',
      availableCourses: [],
      registeredCourses: [],
      registrationWindow: null,
    }
    return Promise.resolve()
  },
  
  async loadData(student) {
    // Simulate loading registration data
    this.state.registrationStatus = student.status?.registrationStatus || 'open'
    this.state.registeredCourses = [
      {
        id: 'cs101',
        title: 'Introduction to Computer Science',
        credits: 3,
        status: 'registered'
      },
      {
        id: 'math202',
        title: 'Calculus II',
        credits: 4,
        status: 'registered'
      }
    ]
    
    this.state.availableCourses = [
      {
        id: 'cs201',
        title: 'Data Structures',
        credits: 4,
        status: 'available',
        prerequisites: ['cs101']
      },
      {
        id: 'eng102',
        title: 'Academic Writing',
        credits: 3,
        status: 'available',
        prerequisites: []
      }
    ]
    
    this.state.registrationWindow = {
      start: '2025-01-15',
      end: '2025-01-25',
      status: 'open'
    }
    
    this.state.loaded = true
  },
  
  render(student) {
    if (!this.state.loaded) {
      return `<div class="widget widget-registration"><h3>Registration</h3><p>Loading registration info...</p></div>`
    }
    
    const totalCredits = this.state.registeredCourses.reduce((sum, course) => sum + course.credits, 0)
    
    const registeredHtml = this.state.registeredCourses.map(course => `
      <div class="course-registration">
        <h4>${course.title} (${course.credits} credits)</h4>
        <span class="status-badge status-${course.status}">${course.status}</span>
      </div>
    `).join('')
    
    return `
      <div class="widget widget-registration">
        <h3>Registration</h3>
        <p>Status: <strong>${this.state.registrationStatus}</strong></p>
        <p>Total Credits: <strong>${totalCredits}</strong></p>
        
        <h4>Registered Courses</h4>
        <div class="registered-courses">
          ${registeredHtml}
        </div>
        
        ${this.state.registrationWindow.status === 'open' ? 
          `<p class="registration-open">Registration window is open until ${this.state.registrationWindow.end}</p>` :
          `<p class="registration-closed">Registration is currently closed</p>`}
        
        <button class="btn btn-primary">Add/Drop Courses</button>
      </div>
    `
  },
  
  destroy() {
    return Promise.resolve()
  }
}

export default RegistrationWidget
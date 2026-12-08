/**
 * Messages Widget
 * Handles student messages and notifications
 */

export const MessagesWidget = {
  id: 'messages',
  label: 'Messages',
  glyph: 'chat',
  size: 'medium',
  
  async init() {
    this.state = {
      loaded: false,
      messages: [],
      unreadCount: 0,
    }
    return Promise.resolve()
  },
  
  async loadData(student) {
    // Simulate loading messages
    this.state.messages = [
      {
        id: 'msg001',
        sender: 'Academic Advisor',
        subject: 'Course Registration Reminder',
        content: 'Don\'t forget to register for Spring 2025 courses. Your appointment is scheduled for March 15th.',
        timestamp: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
        read: false,
        urgent: false
      },
      {
        id: 'msg002',
        sender: 'Financial Aid Office',
        subject: 'Your FAFSA Application',
        content: 'Your FAFSA application has been processed. Please review your award letter.',
        timestamp: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
        read: false,
        urgent: true
      },
      {
        id: 'msg003',
        sender: 'Professor Smith',
        subject: 'CS101 Assignment Feedback',
        content: 'Your programming assignment has been graded. Score: 95/100. Great work!',
        timestamp: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
        read: true,
        urgent: false
      }
    ]
    
    this.state.unreadCount = this.state.messages.filter(msg => !msg.read).length
    this.state.loaded = true
  },
  
  render(student) {
    if (!this.state.loaded) {
      return `<div class="widget widget-messages"><h3>Messages</h3><p>Loading messages...</p></div>`
    }
    
    const messagesHtml = this.state.messages.slice(0, 3).map(message => `
      <div class="message-card ${message.read ? 'read' : 'unread'} ${message.urgent ? 'urgent' : ''}">
        <h4>${message.subject}</h4>
        <p class="message-sender">From: ${message.sender}</p>
        <p class="message-content">${message.content}</p>
        <p class="message-time">${new Date(message.timestamp).toLocaleString()}</p>
        ${!message.read ? '<span class="unread-indicator"></span>' : ''}
      </div>
    `).join('')
    
    return `
      <div class="widget widget-messages">
        <h3>Messages ${this.state.unreadCount > 0 ? `<span class="badge">${this.state.unreadCount}</span>` : ''}</h3>
        <div class="message-list">
          ${messagesHtml}
        </div>
        ${this.state.messages.length > 3 ? '<p class="view-all"><a href="#">View all messages</a></p>' : ''}
      </div>
    `
  },
  
  destroy() {
    return Promise.resolve()
  }
}

export default MessagesWidget
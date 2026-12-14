import { composedBindings, composedReadPath, composedSections } from './composed.js'
import { GRADES_READ_PATTERN, FINALIZE, UNLOCK, WRITE_PATTERN, classes, grades, quiet, requests } from './resources.js'

// Steps 8.81.7 to 8.81.11: the Educator in the composed suite reads and writes through the real server as its own verified
// identity. Reads: the classes the instructor teaches and one class's grades (the server answers only for their own classes).
// Writes: grades (confirmed rows only), assignments, the reasoned export, the LMS import review, and finalize and unlock as
// proposals the registrar decides. The screens are in composed.js; this file declares what the Educator may call.
export const educatorResources = Object.freeze({ classes, grades, requests })

export const educatorApi = Object.freeze({
  viewState: true,
  allows(path, method) {
    if (method === 'GET') return path === classes.path || path === grades.path || new RegExp(`^${classes.path}\\?classId=[a-z0-9-]{1,40}$`).test(path) || GRADES_READ_PATTERN.test(path)
    if (method === 'POST') return [FINALIZE, UNLOCK].includes(path) || WRITE_PATTERN.test(path)
    return method === 'PUT' && WRITE_PATTERN.test(path)
  },
  readPath: composedReadPath,
  bindings: composedBindings,
})

export const educatorPlatform = Object.freeze({
  roles: ['educator'], domain: educatorApi,
  routes: {
    classes: [quiet(classes), quiet(grades)],
    gradebook: [quiet(classes), quiet(grades), quiet(requests)],
    'grade-intake': [quiet(classes), quiet(grades)],
    'grade-history': [quiet(classes), quiet(grades), quiet(requests)],
    'class-setup': [classes],
  },
  sections: composedSections,
})

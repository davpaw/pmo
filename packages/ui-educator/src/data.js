/**
 * The registrar fixture behind the Educator module (step 8.81.2, decision 8.81.1). Classes and rosters are synthetic and
 * labelled so on screen. The two functions below have the shape a student-information-system connector will implement:
 * they take who is asking and return only what that instructor may see. Nothing else in the module reads a roster.
 */
export const INSTRUCTOR = 'Dr. Elena Park'

export const SYNTHETIC_CLASSES = Object.freeze([
  { id: 'bio-201-p2', title: 'Biology 201 - Period 2', term: 'Fall 2026', instructor: 'Dr. Elena Park', sections: ['A', 'B'], roster: [
    { id: 'S-1001', name: 'Mateo Santos', section: 'A' }, { id: 'S-1002', name: 'Riya Patel', section: 'A' }, { id: 'S-1003', name: 'Noah Green', section: 'B' },
    { id: 'S-1004', name: 'Alex Kim', section: 'B' }, { id: 'S-1005', name: 'Imani Brooks', section: 'A' }] },
  { id: 'bio-110-p4', title: 'Biology 110 - Period 4', term: 'Fall 2026', instructor: 'Dr. Elena Park', sections: ['A'], roster: [
    { id: 'S-1006', name: 'Lena Fischer', section: 'A' }, { id: 'S-1007', name: 'Tomas Whitaker', section: 'A' }, { id: 'S-1008', name: 'Naledi Okonkwo', section: 'A' }] },
  { id: 'chem-101-p1', title: 'Chemistry 101 - Period 1', term: 'Fall 2026', instructor: 'Dr. Marcus Hale', sections: ['A'], roster: [
    { id: 'S-1009', name: 'Jonas Weber', section: 'A' }, { id: 'S-1010', name: 'Gordon Ashby', section: 'A' }] },
])

/** The classes this instructor teaches: id, title, term, sections and roster size. Nothing about another instructor's classes. */
export const classesTaught = (instructor) => SYNTHETIC_CLASSES
  .filter((item) => item.instructor === instructor)
  .map(({ id, title, term, sections, roster }) => ({ id, title, term, sections: [...sections], size: roster.length }))

/** The roster of one class, only if this instructor teaches it. */
export const rosterOf = (instructor, classId) => {
  const found = SYNTHETIC_CLASSES.find((item) => item.id === classId && item.instructor === instructor)
  return found ? { ok: true, roster: found.roster.map((student) => ({ ...student })) } : { ok: false, code: 'NOT_YOUR_CLASS' }
}

export const TITLE_MAX = 80
export const NOTE_MAX = 200

export const EDUCATOR_ERRORS = Object.freeze({
  NOT_YOUR_CLASS: { title: 'Not your class', message: 'You can open only the classes you teach.', action: 'Choose a class from your list.' },
  SETUP_INVALID: { title: 'Class setup not saved', message: 'The class name or the teacher name is empty or too long.', action: 'Use 1 to 80 characters for each and try again.' },
  INTAKE_EMPTY: { title: 'Nothing to read', message: 'The pasted text has no rows.', action: 'Paste at least one row and try again.' },
  INTAKE_TOO_LARGE: { title: 'Too much text', message: 'The pasted text is over the size limit.', action: 'Paste up to 200 rows at a time.' },
  INTAKE_METHOD: { title: 'Unknown method', message: 'That entry method is not available.', action: 'Choose spreadsheet, scan, voice or default.' },
  NO_INTAKE: { title: 'Nothing to review', message: 'There are no proposed rows for this class.', action: 'Read some text first.' },
  ROW_NOT_CONFIRMABLE: { title: 'Row cannot be confirmed', message: 'Only rows that match a student with a grade can be confirmed.', action: 'Fix the text and read it again, or enter the grade by hand.' },
  NOTHING_CONFIRMED: { title: 'No rows confirmed', message: 'Nothing is saved until you confirm a row.', action: 'Confirm the rows you accept, then apply.' },
  CLASS_LOCKED: { title: 'Gradebook is locked', message: 'This gradebook is waiting for the registrar or is final.', action: 'Ask for an unlock with a reason if a grade must change.' },
  GRADE_INVALID: { title: 'Grade not saved', message: 'That grade or comment is not allowed.', action: 'Choose a grade from the list; keep the comment under 200 characters.' },
  STUDENT_NOT_IN_CLASS: { title: 'Not in this class', message: 'That student is not on this roster.', action: 'Choose a student from the roster.' },
  GRADES_MISSING: { title: 'Grades are missing', message: 'Some students have no grade yet.', action: 'Enter a grade for each student named, then finalize.' },
  NOT_FINAL: { title: 'Nothing to unlock', message: 'Only a final gradebook can be unlocked.', action: 'Finalize the class first.' },
  REASON_REQUIRED: { title: 'A reason is required', message: 'An unlock needs a reason of 3 to 300 characters.', action: 'Say why the grades must change.' },
  NOTE_INVALID: { title: 'Roster note not sent', message: 'Say what is wrong with the roster, in 1 to 200 characters.', action: 'Write the note and send it again.' },
})

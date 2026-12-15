/**
 * One fixture answer per example ask of every read unit (step 8.78.8). An answer has a shape that fits what the unit returns:
 * lines, a table, a person, a place with a map and directions, or a sequence of terms. Fixture data only; never a real record.
 * A test checks that every read unit has answers, that none is shared between units, and that each answer speaks to its ask.
 */
import { GW_MCP_WORK_UNIT_REGISTRY } from './contracts/gw-mcp-work-units.js'
import { answerWhere, buildingAnswer, officeAnswer } from './work-floor-campus.js'
import { capturedTarget } from './work-floor-captured.js'

const L = (title, ...lines) => ({ kind: 'lines', title, lines })
const T = (title, columns, rows, note = '') => ({ kind: 'table', title, columns, rows, note })
const P = (title, name, role, details) => ({ kind: 'person', title, name, role, details })
const S = (title, terms) => ({ kind: 'sequence', title, terms })

/** Answers in the order of each unit's example asks in the registry. */
export const UNIT_ANSWERS = Object.freeze({
  'highered.admissions.application-status': [
    L('Your application status: in review', 'Application A-2041, Biology B.S., was received October 2.', 'A reviewer is reading it; decisions go out by December 15.'),
    L('Document still missing: the official transcript', 'Your application has every other document.', 'Send the transcript through the document upload, or ask your school to send it.'),
  ],
  'highered.admissions.requirements': [
    L('Requirements for the Biology B.S.', 'Four years of English, three of math, two of lab science.', 'Official transcript, one essay, one recommendation.'),
    L('Minimum GPA: you meet it', 'The program asks for a 3.0 unweighted GPA.', 'Your transcript shows 3.4.'),
  ],
  'highered.admissions.queue': [
    T('Files ready for a decision', ['File', 'Program', 'Complete'], [['A-2041', 'Biology B.S.', 'Yes'], ['A-2057', 'Nursing B.S.N.', 'Yes'], ['A-2063', 'Computer Science B.S.', 'Yes']], '3 of 41 open files are ready.'),
    T('Applications missing documents', ['File', 'Missing'], [['A-2066', 'Official transcript'], ['A-2071', 'Recommendation'], ['A-2078', 'Essay']], '3 of 41 open files are missing a document.'),
  ],
  'highered.recruiting.prospect-profile': [
    L('This prospect’s interests', 'Biology, marine science, club soccer.', 'Visited the Oakland campus on October 12.'),
    T('Interactions this recruit has had', ['Date', 'What'], [['Sep 18', 'Opened the viewbook email'], ['Oct 12', 'Campus visit'], ['Oct 20', 'Spoke with a counselor']]),
  ],
  'highered.recruiting.cohort': [
    L('Prospects in this campaign: 1,240', '212 have replied; 38 asked for a visit.'),
    T('High-fit prospects in Ohio', ['Prospect', 'Fit', 'Stage'], [['Dana W.', 'High', 'Applied'], ['Eli K.', 'High', 'Inquired'], ['Mara T.', 'High', 'Visited']], '3 shown of 57 in Ohio.'),
    T('Pipeline for faculty candidates', ['Stage', 'Candidates'], [['Applied', '24'], ['Screened', '9'], ['Interviewing', '4'], ['Offer', '1']]),
    L('International prospects we can contact: 318', 'Contact is limited to prospects who agreed to messages and are outside quiet hours.'),
  ],
  'highered.enrollment.offer': [
    T('Your offer details', ['Item', 'Detail'], [['Program', 'Biology B.S.'], ['Aid', '9,400 dollars a year'], ['Deposit', '300 dollars']]),
    L('Your offer expires in 9 days', 'Reply by January 15; the deposit is due with your reply.'),
  ],
  'highered.enrollment.matriculation': [
    L('Before you can enroll: 2 steps left', 'Send your immunization record and confirm your contact information.'),
    L('Onboarding is not complete yet', '4 of 6 steps are done; the next one is the immunization record.'),
  ],
  'highered.enrollment.yield-scenario': [
    L('If we add aid: yield rises about 3 points', 'An extra 500 dollars of aid moves expected yield from 31 to 34 percent.', 'It costs about 190,000 dollars across admitted students.'),
    L('Seats still open: 214', 'Of 1,200 first-year seats, 986 are filled or held by deposit.'),
  ],
  'highered.enrollment.forecast': [
    L('With a 35% aid discount', 'Expected enrollment 1,160 of 1,200 seats; net revenue falls 2.1 percent.'),
    L('One more section: seats about 96% full', 'Adding one section of 30 seats takes projected fill from 98 to 96 percent.'),
  ],
  'highered.enrollment.forecast-sentence': [
    L('I read your scenario as these settings', 'Aid discount 35 percent; open one more section.', 'Confirm to run the forecast with these settings.'),
  ],
  'highered.enrollment.saved-scenarios': [
    T('Your saved scenarios', ['Name', 'Aid discount', 'Sections'], [['Balanced', '28%', '+0'], ['Growth', '35%', '+1']]),
    T('Compare my two saved scenarios', ['', 'Balanced', 'Growth'], [['Expected seats filled', '1,142', '1,160'], ['Net revenue', 'Baseline', '-2.1%']]),
  ],
  'highered.registration.schedule': [
    T('Your schedule', ['Class', 'Days', 'Time', 'Where'], [['NUR-301 Foundations of Nursing', 'Mon, Wed', '10:00 AM', 'Victoria Hall 214'], ['BIO-220 Human Physiology Lab', 'Tue, Thu', '1:00 PM', 'Langley Lab 110'], ['ENG-215 Clinical Writing Studio', 'Tue, Thu', '11:00 AM', 'Cathedral 532']]),
    L('Classes that fit your work hours', 'You work Monday and Wednesday afternoons, so these fit: MATH 0220 Tuesday and Thursday at 1:00 PM, and PSY-101 Friday at 9:00 AM.'),
  ],
  'highered.registration.course-search': [
    T('Open calculus classes', ['Section', 'Days', 'Time', 'Seats left'], [['MATH 0220 Calculus 1', 'Mon, Wed, Fri', '9:00 AM', '4'], ['MATH 0220 Calculus 1', 'Tue, Thu', '1:00 PM', '11']]),
    T('Labs that fit on Tuesday', ['Lab', 'Time', 'Where'], [['BIO-220 Lab', '1:00 PM', 'Langley Lab 110'], ['CHEM 0110 Lab', '3:00 PM', 'Chevron 140']]),
  ],
  'highered.academics.degree-progress': [
    T('Requirements you have left', ['Requirement', 'Credits left'], [['Quantitative', '4'], ['Capstone', '4'], ['Electives', '16']], '24 of 120 credits remain.'),
    L('Can you graduate this year? Yes, on this plan', 'You need 24 credits; 15 a term for two terms finishes in May.', 'The capstone must be taken in your last term.'),
  ],
  'highered.academics.course-fit': [
    L('This class counts toward your major', 'MATH 0220 satisfies the quantitative requirement of the Biology B.S.'),
    L('The prerequisite you are missing: MATH 0120', 'MATH 0230 needs MATH 0220 first; MATH 0220 needs MATH 0120, which you have not taken.'),
  ],
  'highered.people.directory': [
    P('The dean of students', 'Dr. Maria Okafor', 'Dean of Students', [['Office', 'Schenley Hall, room 340'], ['Hours', 'Open 9:00 AM to 5:00 PM'], ['Contact', 'dean-of-students@example.edu']]),
    officeAnswer('registrar'),
  ],
  'highered.people.profile': [
    P('Your employee profile', 'Ariana Lee', 'Work-study staff learner', [['Department', 'Library services'], ['Supervisor', 'J. Hartman'], ['Hours', '12 a week, Mon and Wed afternoon']]),
    P('Who is assigned to this case: the case reviewer', 'Dr. Priya Raman', 'Case reviewer, student support', [['Scope', 'Academic and housing cases for first-year students'], ['Open cases', '7 assigned, 2 waiting on the student'], ['Reports to', 'Associate Dean of Student Success'], ['Contact', 'Schenley Hall, room 215']]),
  ],
  'highered.people.review-schedule': [
    L('The next access review is due January 10', 'It covers 14 role requests across 3 departments.'),
    T('Departments overdue for review', ['Department', 'Due', 'Days late'], [['Facilities', 'Nov 30', '13'], ['Athletics', 'Dec 1', '12']]),
  ],
  'highered.programs.program-details': [
    S('What the data science major requires', [
      { term: 'Core', courses: [{ code: 'DS 1010', title: 'Foundations of Data Science' }, { code: 'MATH 0220', title: 'Calculus 1' }] },
      { term: 'Depth', courses: [{ code: 'DS 2200', title: 'Statistical Learning', prereq: 'DS 1010' }, { code: 'CS 1550', title: 'Data Structures', prereq: 'DS 1010' }] },
      { term: 'Capstone', courses: [{ code: 'DS 4900', title: 'Data Science Capstone', prereq: 'DS 2200' }] }]),
    T('Compare these two minors', ['', 'Data Science minor', 'Statistics minor'], [['Credits', '18', '15'], ['Required core', 'DS 1010, DS 2200', 'STAT 1000, STAT 1100'], ['Overlap with Biology B.S.', '1 course', '2 courses']]),
  ],
  'highered.programs.curriculum-map': [
    S('The recommended course sequence for the Biology B.S.', [
      { term: 'Term 1', courses: [{ code: 'BS-101', title: 'Biological Systems I', unlocks: 'BS-102' }, { code: 'MATH 0120', title: 'Pre-calculus', unlocks: 'MATH 0220' }] },
      { term: 'Term 2', courses: [{ code: 'BS-102', title: 'Biological Systems II', prereq: 'BS-101', unlocks: 'BIO-220' }, { code: 'MATH 0220', title: 'Calculus 1', prereq: 'MATH 0120', unlocks: 'STAT-200' }] },
      { term: 'Term 3', courses: [{ code: 'BIO-220', title: 'Human Physiology Lab', prereq: 'BS-102', unlocks: 'BIOL 3300' }, { code: 'STAT-200', title: 'Statistics', prereq: 'MATH 0220' }] },
      { term: 'Term 4', courses: [{ code: 'BIOL 3300', title: 'Genetics', prereq: 'BIO-220', unlocks: 'BIOL 4900' }] },
      { term: 'Last term', courses: [{ code: 'BIOL 4900', title: 'Biology Capstone', prereq: 'BIOL 3300' }] }]),
    L('The capstone is BIOL 4900', 'Biology Capstone is taken in your last term and needs Genetics (BIOL 3300) first.'),
  ],
  'highered.records.transcript': [
    T('Your unofficial transcript', ['Term', 'Course', 'Grade'], [['Fall 2025', 'BS-101 Biological Systems I', 'A-'], ['Fall 2025', 'MATH 0120 Pre-calculus', 'B+'], ['Spring 2026', 'BS-102 Biological Systems II', 'A']], 'Cumulative GPA 3.6. Unofficial copy; an official transcript is requested separately.'),
    T('Grades on your record', ['Course', 'Grade'], [['BS-101', 'A-'], ['MATH 0120', 'B+'], ['BS-102', 'A']], 'One grade change is pending review.'),
  ],
  'highered.records.attendance': [
    T('Your attendance in biology', ['Class', 'Attended', 'Absences'], [['BIO-220 Human Physiology Lab', '94%', 'Sep 12, Oct 3']]),
    L('Yes, you were marked absent yesterday', 'BIO-220 on Monday; if that is wrong you can ask for a correction.'),
  ],
  'highered.records.directory': [
    T('Students found by name', ['Name', 'Program', 'Year'], [['Elena Cruz', 'Biology', '2'], ['Noah Kim', 'Statistics', '3']], 'Only students who have not opted out appear.'),
    L('The public student directory', 'Lists name, program and year for students who have not opted out; 96 percent are listed.'),
  ],
  'highered.records.class-grades': [
    T('Grades entered for your biology class', ['Student', 'Grade', 'Source'], [['Mateo Santos', 'A-', 'Educator'], ['Riya Patel', 'B+', 'Blackboard'], ['Noah Green', 'Not graded', '']], 'You see only the classes you teach.'),
    L('Which students have no grade yet', 'One of three students in your section has no grade; the gradebook is open for entry.'),
  ],
  'highered.records.class-roster': [
    T('The roster for your biology class', ['Student', 'Section'], [['Mateo Santos', 'A'], ['Riya Patel', 'A'], ['Noah Green', 'B']], 'You see only the classes you teach.'),
    L('Who is enrolled in your section', 'Five students are enrolled in Biology 201, period 2; the roster lists only classes you teach.'),
  ],
  'highered.finances.account-balance': [
    T('What you owe', ['Item', 'Amount'], [['Tuition', '6,400 dollars'], ['Fees', '420 dollars'], ['Aid applied', '-5,580 dollars'], ['Balance due December 18', '1,240 dollars']]),
    L('This charge is the technology fee', 'The 120 dollar technology fee is charged each term to all full-time students.'),
  ],
  'highered.finances.plan-request-check': [
    L('Yes, you could pay this over four months', 'Your 1,240 dollar balance qualifies for the four-payment plan.'),
    T('What your installments would be', ['Payment', 'Due', 'Amount'], [['1', 'Dec 18', '310 dollars'], ['2', 'Jan 18', '310 dollars'], ['3', 'Feb 18', '310 dollars'], ['4', 'Mar 18', '310 dollars']]),
  ],
  'highered.finances.reconciliation': [
    T('Where the ledger and aid disagree', ['Account', 'Ledger', 'Aid record'], [['A-5521', '2,000 dollars', '1,500 dollars'], ['A-5602', '0 dollars', '900 dollars']]),
    L('14 accounts have exceptions', '9 are timing differences that clear at disbursement; 5 need review.'),
  ],
  'highered.finances.refund': [
    L('Your refund should arrive December 22', 'It was approved December 5 and is in the payment queue.'),
    L('Your refund will be sent to your bank account ending 4417', 'It goes to the account you gave for direct deposit, not by check.'),
  ],
  'highered.finances.tax-document': [
    L('Your 1098-T is ready', 'The 2025 form shows 6,400 dollars of qualified tuition; download it from Records.'),
    L('Your tax form is unavailable until January 31', 'Forms are produced after year-end; yours has not been generated yet.'),
  ],
  'highered.student-aid.aid-summary': [
    T('Aid you received', ['Award', 'Amount'], [['Pell Grant', '3,100 dollars'], ['Biology Merit Scholarship', '2,000 dollars'], ['Federal Direct Loan', '4,300 dollars']]),
    L('What is still pending', 'One document: verification of household size.', 'Your spring disbursement waits for it.'),
  ],
  'highered.student-aid.disbursement-dates': [
    L('Your aid is expected December 18', 'The fall payment posts to your account on that date.'),
    L('Your aid is not late', 'Nothing has been held; the next disbursement is still scheduled for December 18.'),
  ],
  'highered.student-aid.multi-year-plan': [
    T('Aid you might have next year', ['Award', 'Estimate'], [['Pell Grant', '3,100 dollars'], ['Biology Merit Scholarship', '2,000 dollars (renews with 3.0 GPA)']]),
    L('You have borrowed 8,600 dollars so far', 'The Federal Direct Loan limit for your year is 5,500 dollars a year.'),
  ],
  'highered.student-aid.disbursement': [
    L('Your aid will disburse December 18', 'Half posts at the start of the term; the rest after the add and drop deadline.'),
    L('Your aid was delayed by one missing document', 'Household size verification was not received until December 2.'),
  ],
  'highered.aid-eligibility.eligibility': [
    L('You are eligible for this grant because of your income band', 'Your family income is below 60,000 dollars and you are a full-time undergraduate.'),
    L('What would make you ineligible', 'Dropping below 12 credits, a GPA under 2.0, or missing the renewal form by May 1.'),
  ],
  'highered.aid-eligibility.renewal': [
    L('To renew this scholarship', 'Keep a 3.0 GPA, complete 24 credits a year, and file the renewal form by May 1.'),
    L('You are meeting satisfactory academic progress', 'GPA 3.4 (2.0 required); 96 percent of credits completed (67 percent required).'),
  ],
  'highered.support.case-status': [
    L('What is happening with your case', 'Case 4471 is with a coach; a meeting is proposed for Friday.'),
    L('Your request is owned by Dr. Priya Raman', 'She is the case reviewer for student support; reach her through the case message.'),
  ],
  'highered.support.case-routing': [
    L('Cases waiting for consent: 6', 'They cannot move until the student agrees to share with the next office.'),
    T('Where open cases are routed', ['Route', 'Open cases'], [['Coaching', '18'], ['Disability access', '7'], ['Emergency support', '2']]),
  ],
  'highered.support.appointment-slots': [
    L('An advisor is free on Tuesday at 2:00', 'Advising offers thirty minute times each weekday afternoon; choose one and confirm it, and an advisor accepts the request.'),
    T('Open tutoring times', ['Day', 'Time'], [['Tuesday', '5:00 PM'], ['Wednesday', '6:00 PM'], ['Thursday', '5:00 PM']], 'A time held by another request is not listed.'),
  ],
  'highered.student-health.appointment': [
    L('Your health appointment is January 8 at 10:30', 'With a nurse practitioner, for a routine check.'),
    officeAnswer('health'),
  ],
  'highered.student-health.immunization': [
    L('You are cleared for immunizations', 'All required vaccines are recorded and current.'),
    L('The record that is missing: none', 'Your immunization record is complete; the meningococcal booster is due in 2028.'),
  ],
  'highered.housing.available-rooms': [
    L('Rooms available: 38', '12 singles, 21 doubles and 5 suites remain for next term.'),
    T('Available single rooms', ['Hall', 'Room', 'Floor'], [['Residence Hall', '214', '2'], ['Residence Hall', '318', '3'], ['Oakland Commons', '105', '1']], '12 singles in all.'),
  ],
  'highered.housing.assignment': [
    buildingAnswer('Residence Hall', 'room 214', 'You are assigned to Residence Hall, room 214'),
    L('Your roommate is Nadia Haddad', 'First-year biology student, matched on sleep schedule and quiet hours.'),
  ],
  'highered.housing.resident-assistant': [
    P('Your RA', 'Tomas Rivera', 'Resident assistant, Residence Hall floor 2', [['Office hours', 'Monday and Thursday, 7 to 9 PM'], ['Room', 'Residence Hall 201']]),
    L('How to contact your RA', 'Message through the housing request, or stop by room 201 during office hours.'),
  ],
  'highered.housing.roommate-matches': [
    T('Students who could be paired as roommates', ['Student A', 'Student B', 'Match'], [['Nadia H.', 'Ariana L.', '92%'], ['Priya S.', 'Dana W.', '88%']]),
    L('Students with no match yet: 17', 'Most are late applicants; the housing office reviews them each Friday.'),
  ],
  'highered.housing.maintenance-status': [
    L('Your repair is scheduled for Tuesday', 'A plumber is booked 10:00 to noon for the leaking sink in room 214.'),
    L('The plumbing crew is full on Tuesday', 'Four of four slots are booked; the next open slot is Wednesday morning.'),
  ],
  'highered.housing.housing-request': [
    T('Your housing request', ['Item', 'Saved'], [['Term', 'Fall'], ['Room type', 'Double'], ['Roommate', 'Nadia Haddad']]),
    L('Housing preferences you saved', 'Quiet floor, double room, near the library, no pets.'),
  ],
  'highered.housing.package-status': [
    L('Package storage', 'You have 1 package waiting at the Residence Hall front desk.', 'Packages are held for 7 days.'),
    L('Your package has arrived', 'It came December 11 and is at the Residence Hall front desk.'),
  ],
  'highered.dining.meal-plan-balance': [
    L('Your dining balance is 120 dollars', 'Plus 38 meal swipes this term.'),
    L('You have 38 meal swipes remaining', 'At your pace they last until finals.'),
  ],
  'highered.dining.menu': [
    T('What is open now', ['Place', 'Open until', 'Where'], [['Market Central', '9:00 PM', 'Towers Lobby'], ['Perch Café', '2:00 PM', 'Student Union'], ['Bigelow Grill', '10:00 PM', 'Bigelow Hall']]),
    T('Vegan options nearby', ['Dish', 'Where'], [['Roasted vegetable bowl', 'Market Central'], ['Lentil soup', 'Perch Café']]),
  ],
  'highered.dining.plan-catalog': [
    T('The meal plans on offer', ['Plan', 'Swipes', 'Per term'], [['Block 60', '60', '1,100 dollars'], ['Unlimited', 'Unlimited', '2,450 dollars'], ['Commuter 25', '25', '480 dollars']]),
    L('The unlimited plan costs 2,450 dollars a term', 'It includes unlimited swipes and 150 dining dollars.'),
  ],
  'highered.identity.credential-status': [
    L('Your student ID is active', 'It was issued August 24 and does not expire until you leave.'),
    T('What access your ID has', ['Access', 'Status'], [['Residence Hall', 'Yes'], ['Library', 'Yes'], ['Recreation center', 'Yes'], ['Commuter lot gate', 'No']]),
  ],
  'highered.identity.card-production': [
    L('Cards printing now: 23', 'Another 11 are waiting to print.'),
    L('Cards wait about 2 business days for pickup', 'Cards ready for pickup are held 30 days at the Student Union card office.'),
  ],
  'highered.parking.permit': [
    L('Your permit is active', 'Permit B is valid through August 31.'),
    L('Where you may park: Lots C and D', 'Permit B allows the commuter lots, Monday to Friday.'),
  ],
  'highered.parking.availability': [
    T('Where you can park now', ['Lot', 'Spaces free'], [['Lot C', '41'], ['Lot D', '12'], ['Pitt Garage', '3']]),
    L('The garage is nearly full', 'Pitt Garage has 3 of 900 spaces free; Lot C is the nearest alternative.'),
  ],
  'highered.parking.gate-check': [
    L('Your permit will open the commuter lot', 'Permit B is allowed at Lot C and Lot D gates.'),
    L('You were refused at the gate because the permit was not scanned', 'Hold the permit tag to the reader; if it still fails the permit office can reissue it.'),
  ],
  'highered.parking.fine-balance': [
    L('You owe 45 dollars on your citation', 'Citation 7731, parked in a no-permit zone on November 20.'),
    L('There is no late fee on your ticket yet', 'A 15 dollar late fee applies after December 31.'),
  ],
  'highered.safety.emergency-guidance': [
    L('What to do in an emergency', 'Call campus police at 412-555-0100, move to safety, and follow the alert instructions.'),
    buildingAnswer('Student Union', 'the main lobby', 'The nearest safe location: the Student Union lobby'),
  ],
  'highered.safety.incident-status': [
    L('The status of your report: received', 'Report 311 was received December 9; a safety officer will contact you.'),
    L('There is no campus alert right now', 'The last alert, a road closure on Forbes Avenue, ended at 8:00 AM today.'),
  ],
  'highered.safety.disclosure-requests': [
    L('Disclosure requests waiting: 2', 'Both ask to share incident fields with the counseling office.'),
    L('The counseling disclosure is still active', 'It lasts until January 15; you can end it earlier.'),
  ],
  'highered.operations.space-availability': [
    L('This classroom is available Thursday 2:00 to 4:00', 'Sennott Square 5129 is free; it is booked other afternoons.'),
    T('Rooms that can host this event', ['Room', 'Capacity', 'Free'], [['Posvar Hall 1500', '120', 'Fri 6 to 9 PM'], ['Student Union Ballroom', '300', 'Sat all day']]),
  ],
  'highered.operations.facility-status': [
    L('This building is open', 'Sennott Square is open until 10:00 PM today.'),
    L('Maintenance that is active', '3 work orders are open: an elevator inspection in Posvar Hall, a leak in Langley Lab and a lighting repair in Hillman Library.'),
  ],
  'highered.catalog.course-search': [
    T('Calculus courses', ['Course', 'Title'], [['MATH 0120', 'Pre-calculus'], ['MATH 0220', 'Calculus 1'], ['MATH 0230', 'Calculus 2']]),
    T('Courses for computer science', ['Course', 'Title'], [['CS 0007', 'Introduction to Computer Programming'], ['CS 1501', 'Algorithm Implementation'], ['CS 1550', 'Introduction to Operating Systems']]),
  ],
  'highered.catalog.course-detail': [
    L('What MATH 0220 covers', 'Limits, derivatives and the integral, with applications to the sciences; 4 credits; prerequisite MATH 0120.'),
    L('Programs that use this course', 'MATH 0220 counts toward the Biology B.S., Computer Science B.S. and the Data Science minor.'),
  ],
  'highered.catalog.program-catalog': [
    T('Courses that count toward this major', ['Course', 'Counts as'], [['MATH 0220', 'Quantitative'], ['BS-101', 'Core'], ['BIO-220', 'Core lab']]),
    T('Compare these minors', ['', 'Data Science minor', 'Statistics minor'], [['Credits', '18', '15'], ['Overlap with your major', '1 course', '2 courses']]),
  ],
  'highered.schedule-optimizer.scenario': [
    T('The balanced schedule scenario', ['Measure', 'Value'], [['Sections placed', '98%'], ['Hard conflicts', '0'], ['Rooms over capacity', '2']]),
    L('Offerings that could not be assigned: 6', 'All six are evening labs that need rooms Sennott Square cannot provide.'),
  ],
  'highered.schedule-optimizer.simulation': [
    L('With high demand', 'Eight introductory sections fill; adding two sections keeps waitlists under 20 students.'),
    L('If a room is out', 'A room outage in Posvar Hall 1500 moves 5 sections; 4 fit elsewhere and 1 needs a new time.'),
  ],
  'highered.campus-life.event-search': [
    T('Happening tonight', ['Event', 'Time', 'Where'], [['Robotics club open lab', '7:00 PM', 'Benedum Hall'], ['Jazz ensemble', '8:00 PM', 'Bellefield Hall']]),
    T('Events for new students', ['Event', 'When', 'Where'], [['Welcome mixer', 'Fri 6:00 PM', 'Student Union'], ['Library tour', 'Sat 10:00 AM', 'Hillman Library']]),
  ],
  'highered.campus-life.club-directory': [
    L('A robotics club', 'Pitt Robotics meets Wednesdays at 7:00 PM in Benedum Hall; no experience needed.'),
    T('Organizations you can join', ['Group', 'Members'], [['Pitt Robotics', '84'], ['Outdoors Club', '210'], ['Student Government', '40']], '3 of 380 groups.'),
  ],
  'highered.campus-life.moderation-queue': [
    L('Reports waiting for review: 5', '3 messages and 2 events were reported and are not visible until decided.'),
    L('One item is urgent', 'A reported event post mentions a safety concern and is first in the queue.'),
  ],
  'highered.people.access-report': [
    T('Access reports waiting for a decision', ['Reported entry', 'Student note'], [['Registrar office opened your enrollment record', 'I did not expect this'], ['Financial aid office opened your aid summary', 'Please check the reason']], 'Each report shows only the entry that was reported and the student\'s note.'),
    L('Which students reported an access', 'Two students have reported an access to their record; each report names one entry and carries the student\'s own note.'),
  ],
  'highered.compliance.policy': [
    L('The attendance policy', 'Students may miss up to 20 percent of meetings; excused absences need a note within 5 days.'),
    L('The policy that applies: the academic integrity policy', 'It covers shared work on graded assignments and requires an instructor report within 7 days.'),
  ],
  'highered.compliance.obligation': [
    T('Compliance tasks due', ['Task', 'Due'], [['FERPA annual training', 'Dec 20'], ['Data retention review', 'Jan 5']]),
    L('Who must complete this training', 'All 1,812 staff with record access; 1,540 have finished.'),
  ],
  'highered.reports.metric': [
    L('Students registered: 24,310', 'Fall headcount is up 1.2 percent on last fall.'),
    T('Fall yield by campus', ['Campus', 'Yield'], [['Oakland', '34%'], ['Johnstown', '29%'], ['Greensburg', '31%']]),
  ],
  'highered.reports.dashboard': [
    T('The enrollment dashboard', ['Measure', 'Value'], [['Headcount', '24,310'], ['First-year yield', '34%'], ['Retention', '91%']]),
    T('The housing occupancy dashboard', ['Hall', 'Occupancy'], [['Residence Hall', '97%'], ['Oakland Commons', '92%']]),
  ],
  'highered.review.case': [
    L('This review case', 'Case R-118, Biology B.S. admissions appeal, filed December 3.'),
    L('This case is in the panel review stage', 'It moves to the committee decision after all score sheets are in.'),
  ],
  'highered.review.artifact': [
    L('Document opened', 'The recommendation letter is 1 page; your panel role may read it.'),
    L('The essay for this case', 'Titled “Why I study biology”, 480 words; your panel role may read it.'),
  ],
  'highered.review.dockets': [
    L('Review dockets you are on: 3', 'Admissions appeals, Scholarship awards and Capstone review.'),
    T('Your committee dockets', ['Docket', 'Cases'], [['Admissions appeals', '12'], ['Scholarship awards', '9'], ['Capstone review', '4']]),
  ],
  'highered.review.rollup': [
    T('The review roll-up', ['Term', 'Cases', 'Decided'], [['Fall 2026', '25', '16']]),
    T('Cases in each stage by school', ['School', 'Intake', 'Panel', 'Decision'], [['Arts and Sciences', '6', '8', '5'], ['Nursing', '2', '3', '1']]),
  ],
  'highered.review.case-summary': [
    L('A summary of this review case', 'An applicant asks the committee to reconsider a denied admission, citing a late recommendation.'),
    L('What the documents in this case say', 'The letter supports the applicant; the essay explains a gap year; the transcript shows a 3.4 GPA.'),
  ],
})

/** The answer for an ask on a read unit: the example it matches, else the first. */
const terms = (text) => [...new Set(String(text).toLowerCase().match(/[a-z0-9]{4,}/g) || [])]
export const answerFor = (unit, utterance = '') => {
  const list = UNIT_ANSWERS[unit.id]
  if (!list?.length) return null
  const target = capturedTarget(utterance)
  if (target?.read === unit.id) return list[Math.min(target.index, list.length - 1)]
  const asked = terms(utterance)
  let best = 0, bestScore = -1
  unit.examples.forEach((example, index) => {
    const exampleTerms = terms(example)
    const score = exampleTerms.filter((term) => asked.includes(term)).length + (example.toLowerCase() === String(utterance).toLowerCase() ? 100 : 0)
    if (score > bestScore) { best = index; bestScore = score }
  })
  return list[Math.min(best, list.length - 1)]
}

/** Every string an answer shows, for tests and for the key word check. */
export const answerText = (answer) => {
  const walk = (value) => typeof value === 'string' ? [value] : Array.isArray(value) ? value.flatMap(walk) : value && typeof value === 'object' ? Object.entries(value).filter(([key]) => !['kind', 'x', 'y'].includes(key)).flatMap(([, item]) => walk(item)) : []
  return walk(answer).join(' ')
}

export const readUnits = () => GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.effect === 'read')

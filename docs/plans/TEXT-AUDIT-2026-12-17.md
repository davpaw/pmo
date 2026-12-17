# Cut the text: text budget and audit of every role screen (step 8.2.23)

Audited 2026-12-17 from the source on `main` after the rail, ask-first and box steps (8.2.16 to 8.2.22) merged. Read only: no screen is changed. Follows `UI-AI-FIRST-REDESIGN-2026-12-16.md` (answers and asks first; prose goes to the page AI) and applies G-036 (en-US and es-US, formatters, logical CSS, tokens, 44px targets, 200% text, rtl, no overflow at 320px) and G-037 (the AI explains and suggests, the person decides; a cut never removes an explanation, it moves it to an answer the person can ask for).

## The text budget

A screen is what the person sees in the main column in its default state. The rail, the header, the ask box with its two lead pills and the prototype footer are shell chrome shared by every role and are not counted. The budget:

| Part | Budget | Becomes |
| --- | --- | --- |
| Title | One heading, 6 words or fewer | Stays |
| Lead line | One line of prose, 20 words or fewer, only if the screen needs it | Stays; everything longer moves to the page explanation |
| Prose | 20 words or fewer in all. Prose is any text block of 12 words or more | The answer the AI gives for **About this page** (page) or **Explain** (box) |
| Labels and column headings | 4 words or fewer each | Short label; the detail is asked for |
| Buttons and pills | 4 words or fewer each (pills 3 or fewer) | Pill (a known ask or a status) |
| Values | Names, figures, dates, statuses; at most 4 values in a box | Value, shown in a box when relevant now |
| Whole screen | 120 words or fewer in all | The rest is answered when asked |

A screen is **over** budget when any limit is exceeded. A notice the person must read before acting (a consent text, a legal or safety notice, an error) is not prose to cut: it stays on screen, and a step that keeps one says which and why. Every other explanation stays reachable by asking (G-037).

### Examples (from the audit)

| Today (ui-aid, Aid packages) | Budget form |
| --- | --- |
| Heading "Aid packages" plus two prose lines: "Choose a student, then release the package or hold it with a reason." and "Financial need is the figure recorded on the student’s aid file. The proposed package is built from it, the cost of attendance and the grade average." (about 40 words) | Heading "Aid packages", one lead line "Choose a student to review a package." (7 words). The second paragraph becomes the **About this page** answer. |
| A queue row "Financial need $13,000.00 / Waiting: no package proposed yet / Waiting since Oct 16, 2026 / Offer due Nov 15" | Values: need, waiting-since, offer-due, with the status as a pill; "no package proposed yet" is the status pill "To package". |
| A box (answer) "Packages waiting" | Title, 1 to 4 values (To package: 1, On hold: 0), example-ask pills "Which aid packages are waiting?", Explain. No paragraph. |

## How the screens were measured

`docs/plans/text-audit-measure.mjs` renders every route of every role module with the shell (`renderAppHtml`) from the module's fixture data, with no network, and counts the words in the main column. Run it from the repository root: `node docs/plans/text-audit-measure.mjs > rows.json`. Words are counted in en-US; es-US strings are longer, so a screen near a limit needs room (G-036).

- A **role screen** is one route of one role module. Roles that share a module share its routes, so a route appears once per role the module declares.
- Shared domain packages (`ui-governance`, `ui-lifecycle`, `ui-requests`, `ui-review`, `ui-health`) have no screen of their own; their parts are counted inside the role screens that embed them. `ui-prototype` and `ui-suite` are frozen or compose modules and are not audited.
- Default state only: nothing selected, no form open. Detail panes, open forms and wizard steps add words; the package steps re-measure them. A screen that waits for server data (educator, some campus screens) renders its empty state here, so its count is a floor, not a ceiling.
- **Prose** = text blocks of 12 words or more; **Controls** = words on buttons and pills; **Labels** = labels, column headings and summaries; **Values** = other short text; **Heads** = headings.
- None of the role packages declares `asks` or `ask.box` yet, so every screen today shows the generic per-route pills and no answer or change box.

## Result

110 screens in 20 role packages: 20,499 words, 9,799 (48%) of them prose. 100 of 110 screens are over budget (57 over 120 words, 94 over 20 words of prose, 35 with a button or pill over 4 words, 39 with a label over 4 words). Cutting prose to one line per screen removes about 7,718 words.

| Package | Screens | Words | Prose | Over budget | Largest screen | Step (cut) | Step (UAT ids) |
| --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| ui-admissions | 1 | 115 | 14 | 1 | 115 | 8.2.51 | 8.2.53 |
| ui-advisor | 1 | 121 | 18 | 1 | 121 | 8.2.51 | 8.2.53 |
| ui-aid | 2 | 449 | 216 | 2 | 350 | 8.2.50 | 8.2.54 |
| ui-applicant | 2 | 492 | 302 | 2 | 297 | 8.2.49 | 8.2.53 |
| ui-auditor | 1 | 188 | 52 | 1 | 188 | 8.2.50 | 8.2.54 |
| ui-campus | 10 | 1109 | 586 | 8 | 265 | 8.2.44 | 8.2.56 |
| ui-catalog | 5 | 1311 | 782 | 5 | 420 | 8.2.41 | 8.2.55 |
| ui-educator | 5 | 268 | 153 | 1 | 218 | 8.2.52 | 8.2.53 |
| ui-executive | 2 | 557 | 225 | 1 | 521 | 8.2.48 | 8.2.56 |
| ui-money | 14 | 3778 | 2429 | 14 | 467 | 8.2.39 | 8.2.54 |
| ui-operations | 2 | 532 | 125 | 2 | 400 | 8.2.47 | 8.2.56 |
| ui-policy | 7 | 369 | 238 | 7 | 165 | 8.2.52 | 8.2.53 |
| ui-programs | 8 | 928 | 676 | 8 | 243 | 8.2.46 | 8.2.56 |
| ui-recruiting | 8 | 1989 | 708 | 8 | 522 | 8.2.40 | 8.2.55 |
| ui-registrar | 6 | 1124 | 698 | 5 | 321 | 8.2.43 | 8.2.54 |
| ui-reports | 6 | 744 | 284 | 6 | 347 | 8.2.47 | 8.2.56 |
| ui-scheduler | 5 | 1273 | 743 | 5 | 595 | 8.2.42 | 8.2.55 |
| ui-services | 12 | 1014 | 355 | 10 | 119 | 8.2.45 | 8.2.56 |
| ui-student | 11 | 3602 | 1082 | 11 | 1362 | 8.2.38 | 8.2.53 |
| ui-workflow | 2 | 536 | 113 | 2 | 449 | 8.2.48 | 8.2.56 |

## Every screen and its proposed cut

Columns after Words say where the words go: **Prose** becomes the page explanation (an answer when asked), **Pills** are buttons and pills kept (texts over 4 words are shortened), **Labels** stay as short labels, **Values** stay as values or move into a box. **After** is the estimated word count when the prose is cut to one 20-word line. "Over" is the budget result today.

### ui-admissions (1 screen, step 8.2.51)

| Role | Screen (route) | Words | Prose | Pills | Labels | Values | Over | After | Proposed cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| admissions | Applications (applications) | 115 | 14 | 57 | 3 | 30 | yes | 115 | 6 button or pill text over 4 words to a short pill |

### ui-advisor (1 screen, step 8.2.51)

| Role | Screen (route) | Words | Prose | Pills | Labels | Values | Over | After | Proposed cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| advisor | Decisions (inbox) | 121 | 18 | 83 | 5 | 11 | yes | 121 | 8 button or pill text over 4 words to a short pill; values: the few that matter become box values (4 at most), the rest are answered when asked |

### ui-aid (2 screens, step 8.2.50)

| Role | Screen (route) | Words | Prose | Pills | Labels | Values | Over | After | Proposed cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| aid | Aid packages (aid) | 99 | 39 | 29 | 3 | 22 | yes | 80 | 2 prose blocks (39 words) to the page explanation, keep one line of 20 words or fewer; 3 button or pill text over 4 words to a short pill. First prose: “Financial need is the figure recorded on the…” |
| aid | Appeals (aid-appeals) | 350 | 177 | 12 | 23 | 95 | yes | 193 | 11 prose blocks (177 words) to the page explanation, keep one line of 20 words or fewer; 3 label over 4 words to a short label; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “My family’s income dropped in March after a…” |

### ui-applicant (2 screens, step 8.2.49)

| Role | Screen (route) | Words | Prose | Pills | Labels | Values | Over | After | Proposed cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| applicant | My application (journey) | 195 | 86 | 7 | 4 | 79 | yes | 129 | 5 prose blocks (86 words) to the page explanation, keep one line of 20 words or fewer; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “After you submit: the admissions team reviews your…” |
| applicant | Notices (notices) | 297 | 216 | 50 | 0 | 15 | yes | 101 | 10 prose blocks (216 words) to the page explanation, keep one line of 20 words or fewer; 3 button or pill text over 4 words to a short pill. First prose: “I agree to receive text messages from the…” |

### ui-auditor (1 screen, step 8.2.50)

| Role | Screen (route) | Words | Prose | Pills | Labels | Values | Over | After | Proposed cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| auditor | Audit (audit) | 188 | 52 | 8 | 24 | 97 | yes | 156 | 3 prose blocks (52 words) to the page explanation, keep one line of 20 words or fewer; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “Every opening of a student record needs a…” |

### ui-campus (10 screens, step 8.2.44)

| Role | Screen (route) | Words | Prose | Pills | Labels | Values | Over | After | Proposed cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| housing-coordinator | Housing (housing) | 265 | 120 | 2 | 49 | 79 | yes | 165 | 6 prose blocks (120 words) to the page explanation, keep one line of 20 words or fewer; 2 label over 4 words to a short label; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “Counts only. Smoking and accessible-room needs are matched…” |
| dining-manager | Dining (dining) | 158 | 93 | 4 | 39 | 15 | yes | 85 | 4 prose blocks (93 words) to the page explanation, keep one line of 20 words or fewer; 5 label over 4 words to a short label. First prose: “Counts only. Groups under five are shown as…” |
| parking-manager | Parking (parking) | 218 | 133 | 2 | 19 | 49 | yes | 105 | 8 prose blocks (133 words) to the page explanation, keep one line of 20 words or fewer; 2 label over 4 words to a short label. First prose: “Totals only. A payment posts to the student’s…” |
| safety-responder | Safety (safety) | 167 | 93 | 2 | 27 | 29 | yes | 94 | 4 prose blocks (93 words) to the page explanation, keep one line of 20 words or fewer; 2 label over 4 words to a short label. First prose: “Who asked for how many fields, and whether…” |
| events-moderator | Announcements (announcements) | 50 | 19 | 4 | 3 | 19 | no | 50 | none |
| events-moderator | Events (events) | 26 | 13 | 0 | 7 | 3 | yes | 26 | 1 label over 4 words to a short label |
| events-moderator | Reported posts (moderation) | 86 | 45 | 1 | 8 | 24 | yes | 61 | 2 prose blocks (45 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Reporters are never named. A safety report goes…” |
| student-affairs | Decisions (inbox) | 66 | 45 | 0 | 0 | 10 | yes | 41 | 3 prose blocks (45 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Select a request to review it. Opening a…” |
| student-affairs | Announcements (announcements) | 8 | 0 | 0 | 0 | 6 | no | 8 | none |
| student-affairs | Reported posts (moderation) | 65 | 25 | 0 | 4 | 31 | yes | 60 | 1 prose block (25 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Reporters are never named. A safety report goes…” |

### ui-catalog (5 screens, step 8.2.41)

| Role | Screen (route) | Words | Prose | Pills | Labels | Values | Over | After | Proposed cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| catalog-manager | Releases (releases) | 317 | 169 | 16 | 0 | 108 | yes | 168 | 10 prose blocks (169 words) to the page explanation, keep one line of 20 words or fewer; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “The draft v2026.10.18-draft has 2,448 courses; the published…” |
| catalog-manager | Source review (source-review) | 420 | 260 | 17 | 47 | 69 | yes | 180 | 12 prose blocks (260 words) to the page explanation, keep one line of 20 words or fewer; 1 button or pill text over 4 words to a short pill; 6 label over 4 words to a short label; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “Suggested reason if you send it back: Please…” |
| catalog-manager | Publication gate (publication-gate) | 233 | 147 | 8 | 15 | 36 | yes | 106 | 6 prose blocks (147 words) to the page explanation, keep one line of 20 words or fewer; 1 button or pill text over 4 words to a short pill; 2 label over 4 words to a short label. First prose: “A source conflict is a course fact, such…” |
| registrar | Decisions (inbox) | 87 | 30 | 0 | 0 | 46 | yes | 77 | 2 prose blocks (30 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Select a request to review it. Opening a…” |
| registrar | Publication gate (publication-gate) | 254 | 176 | 10 | 20 | 32 | yes | 98 | 8 prose blocks (176 words) to the page explanation, keep one line of 20 words or fewer; 1 button or pill text over 4 words to a short pill; 2 label over 4 words to a short label. First prose: “A source conflict is a course fact, such…” |

### ui-educator (5 screens, step 8.2.52)

| Role | Screen (route) | Words | Prose | Pills | Labels | Values | Over | After | Proposed cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| educator | My classes (classes) | 218 | 133 | 22 | 0 | 42 | yes | 105 | 10 prose blocks (133 words) to the page explanation, keep one line of 20 words or fewer; 4 button or pill text over 4 words to a short pill. First prose: “Finalizing and unlocking are requests. The registrar decides,…” |
| educator | Gradebook (gradebook) | 5 | 0 | 0 | 0 | 4 | no | 5 | none |
| educator | Intake (grade-intake) | 5 | 0 | 0 | 0 | 4 | no | 5 | none |
| educator | History (grade-history) | 5 | 0 | 0 | 0 | 4 | no | 5 | none |
| educator | Class setup (class-setup) | 35 | 20 | 0 | 0 | 7 | no | 35 | none |

### ui-executive (2 screens, step 8.2.48)

| Role | Screen (route) | Words | Prose | Pills | Labels | Values | Over | After | Proposed cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| executive | Forecast (forecast) | 521 | 205 | 119 | 22 | 156 | yes | 336 | 11 prose blocks (205 words) to the page explanation, keep one line of 20 words or fewer; 5 button or pill text over 4 words to a short pill; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “In plain words With these settings about 992…” |
| executive | Subscriptions (report-subscriptions) | 36 | 20 | 2 | 0 | 8 | no | 36 | none |

### ui-money (14 screens, step 8.2.39)

| Role | Screen (route) | Words | Prose | Pills | Labels | Values | Over | After | Proposed cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| aid-reviewer | Eligibility (eligibility) | 395 | 263 | 41 | 30 | 37 | yes | 152 | 14 prose blocks (263 words) to the page explanation, keep one line of 20 words or fewer; 6 button or pill text over 4 words to a short pill; 3 label over 4 words to a short label; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “At risk means a student does not meet…” |
| aid-reviewer | Exceptions (aid-exceptions) | 268 | 164 | 0 | 6 | 69 | yes | 124 | 8 prose blocks (164 words) to the page explanation, keep one line of 20 words or fewer; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “An exception is a request to appeal an…” |
| aid-reviewer | Disbursement (aid-disbursement) | 245 | 110 | 3 | 6 | 105 | yes | 155 | 6 prose blocks (110 words) to the page explanation, keep one line of 20 words or fewer; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “A breakdown by term, fund or program, a…” |
| aid-reviewer | Aid by year (aid-multi-year) | 270 | 163 | 4 | 44 | 37 | yes | 127 | 8 prose blocks (163 words) to the page explanation, keep one line of 20 words or fewer; 4 label over 4 words to a short label; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “This page counts 360 awards. The Disbursement page…” |
| aid-reviewer | Timeframe and renewal (aid-terms) | 467 | 353 | 5 | 13 | 60 | yes | 134 | 16 prose blocks (353 words) to the page explanation, keep one line of 20 words or fewer; 2 label over 4 words to a short label; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “You cannot change these terms here. They are…” |
| aid-reviewer | Impact gate (impact-gate) | 142 | 118 | 0 | 0 | 11 | yes | 44 | 6 prose blocks (118 words) to the page explanation, keep one line of 20 words or fewer. First prose: “At risk means a student whose current GPA…” |
| aid-director | Decisions (inbox) | 97 | 46 | 10 | 0 | 38 | yes | 71 | 2 prose blocks (46 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Requests to change aid eligibility arrive here from…” |
| aid-director | Impact gate (impact-gate) | 143 | 66 | 9 | 10 | 42 | yes | 97 | 3 prose blocks (66 words) to the page explanation, keep one line of 20 words or fewer; 1 button or pill text over 4 words to a short pill; 1 label over 4 words to a short label. First prose: “This is the most students that one proposed…” |
| aid-director | Eligibility (eligibility) | 295 | 203 | 27 | 7 | 37 | yes | 112 | 11 prose blocks (203 words) to the page explanation, keep one line of 20 words or fewer; 4 button or pill text over 4 words to a short pill. First prose: “At risk means a student does not meet…” |
| aid-director | Timeframe and renewal (aid-terms) | 400 | 320 | 2 | 0 | 49 | yes | 100 | 15 prose blocks (320 words) to the page explanation, keep one line of 20 words or fewer. First prose: “An award, or a kind of award such…” |
| student-accounts | Accounts (accounts) | 266 | 151 | 40 | 27 | 17 | yes | 135 | 8 prose blocks (151 words) to the page explanation, keep one line of 20 words or fewer; 5 button or pill text over 4 words to a short pill; 2 label over 4 words to a short label; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “Under the terms now in force, a balance…” |
| student-accounts | Reconciliation (reconciliation) | 371 | 228 | 2 | 64 | 58 | yes | 163 | 12 prose blocks (228 words) to the page explanation, keep one line of 20 words or fewer; 5 label over 4 words to a short label; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “In the assistant, ask for example: why do…” |
| student-accounts | Plan check (plan-check) | 92 | 65 | 10 | 11 | 0 | yes | 47 | 3 prose blocks (65 words) to the page explanation, keep one line of 20 words or fewer; 1 label over 4 words to a short label. First prose: “Try a balance and a number of installments…” |
| student-accounts | Plan terms (plan-terms) | 327 | 179 | 3 | 49 | 56 | yes | 168 | 8 prose blocks (179 words) to the page explanation, keep one line of 20 words or fewer; 3 label over 4 words to a short label; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “These terms decide which accounts can be offered…” |

### ui-operations (2 screens, step 8.2.47)

| Role | Screen (route) | Words | Prose | Pills | Labels | Values | Over | After | Proposed cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| admin | Operations (ops) | 400 | 74 | 48 | 77 | 164 | yes | 346 | 5 prose blocks (74 words) to the page explanation, keep one line of 20 words or fewer; 1 button or pill text over 4 words to a short pill; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “Changes one ledger entry without resealing it, as…” |
| admin | Policy studio (studio) | 132 | 51 | 0 | 0 | 75 | yes | 101 | 4 prose blocks (51 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Transfers above the limit need review. Guard policy:…” |

### ui-policy (7 screens, step 8.2.52)

| Role | Screen (route) | Words | Prose | Pills | Labels | Values | Over | After | Proposed cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| policy | Overview (studio) | 165 | 52 | 9 | 15 | 83 | yes | 133 | 4 prose blocks (52 words) to the page explanation, keep one line of 20 words or fewer; 3 label over 4 words to a short label; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “Transfers above the limit need review. Guard policy:…” |
| policy | Policy library (policy-library) | 34 | 31 | 0 | 0 | 0 | yes | 23 | 2 prose blocks (31 words) to the page explanation, keep one line of 20 words or fewer. First prose: “The authorized server inventory is unavailable in standalone…” |
| policy | My drafts (policy-drafts) | 34 | 31 | 0 | 0 | 0 | yes | 23 | 2 prose blocks (31 words) to the page explanation, keep one line of 20 words or fewer. First prose: “The authorized server inventory is unavailable in standalone…” |
| policy | Simulation lab (policy-simulation) | 34 | 31 | 0 | 0 | 0 | yes | 23 | 2 prose blocks (31 words) to the page explanation, keep one line of 20 words or fewer. First prose: “The authorized server inventory is unavailable in standalone…” |
| policy | Findings (policy-findings) | 34 | 31 | 0 | 0 | 0 | yes | 23 | 2 prose blocks (31 words) to the page explanation, keep one line of 20 words or fewer. First prose: “The authorized server inventory is unavailable in standalone…” |
| policy | Review queue (policy-review) | 34 | 31 | 0 | 0 | 0 | yes | 23 | 2 prose blocks (31 words) to the page explanation, keep one line of 20 words or fewer. First prose: “The authorized server inventory is unavailable in standalone…” |
| policy | History (policy-history) | 34 | 31 | 0 | 0 | 0 | yes | 23 | 2 prose blocks (31 words) to the page explanation, keep one line of 20 words or fewer. First prose: “The authorized server inventory is unavailable in standalone…” |

### ui-programs (8 screens, step 8.2.46)

| Role | Screen (route) | Words | Prose | Pills | Labels | Values | Over | After | Proposed cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| curriculum-lead | Revisions (revisions) | 161 | 129 | 12 | 0 | 19 | yes | 52 | 7 prose blocks (129 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Make ECON 0100 Introduction to Microeconomic Theory a…” |
| curriculum-lead | Impact (impact) | 100 | 24 | 31 | 11 | 26 | yes | 96 | 2 prose blocks (24 words) to the page explanation, keep one line of 20 words or fewer; 1 button or pill text over 4 words to a short pill. First prose: “A completed course, accepted transfer equivalent or approved…” |
| curriculum-lead | Program reviews (program-reviews) | 44 | 34 | 0 | 0 | 2 | yes | 30 | 2 prose blocks (34 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Program review data is not available in this…” |
| curriculum-lead | Review rules (rules) | 46 | 37 | 0 | 0 | 0 | yes | 29 | 2 prose blocks (37 words) to the page explanation, keep one line of 20 words or fewer. First prose: “A change that would newly need a course…” |
| curriculum-committee | Decisions (inbox) | 243 | 190 | 0 | 0 | 44 | yes | 73 | 8 prose blocks (190 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Requests to change what a program requires arrive…” |
| curriculum-committee | Review rules (rules) | 46 | 37 | 0 | 0 | 0 | yes | 29 | 2 prose blocks (37 words) to the page explanation, keep one line of 20 words or fewer. First prose: “A change that would newly need a course…” |
| dean | Decisions (inbox) | 243 | 190 | 0 | 0 | 44 | yes | 73 | 8 prose blocks (190 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Requests to change what a program requires arrive…” |
| dean | Review rules (rules) | 45 | 35 | 1 | 0 | 0 | yes | 30 | 2 prose blocks (35 words) to the page explanation, keep one line of 20 words or fewer. First prose: “0 means every change comes to you. The…” |

### ui-recruiting (8 screens, step 8.2.40)

| Role | Screen (route) | Words | Prose | Pills | Labels | Values | Over | After | Proposed cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| recruiter | Pipeline (pipeline) | 341 | 151 | 65 | 32 | 78 | yes | 210 | 7 prose blocks (151 words) to the page explanation, keep one line of 20 words or fewer; 4 button or pill text over 4 words to a short pill; 2 label over 4 words to a short label; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “These counts come from the recruiting service. Duplicate…” |
| recruiter | Campaigns (campaigns) | 326 | 76 | 21 | 128 | 90 | yes | 270 | 4 prose blocks (76 words) to the page explanation, keep one line of 20 words or fewer; 16 label over 4 words to a short label; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “Build a message from approved sections and media…” |
| recruiter | Targets (targets) | 522 | 159 | 18 | 266 | 60 | yes | 383 | 7 prose blocks (159 words) to the page explanation, keep one line of 20 words or fewer; 13 label over 4 words to a short label; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “A target kind is a group of people…” |
| recruiter | Cohorts (cohorts) | 130 | 76 | 8 | 19 | 21 | yes | 74 | 3 prose blocks (76 words) to the page explanation, keep one line of 20 words or fewer; 1 button or pill text over 4 words to a short pill; 1 label over 4 words to a short label. First prose: “Describe a group of people in words. You…” |
| enrollment-manager | Decisions (inbox) | 60 | 27 | 17 | 0 | 10 | yes | 53 | 1 prose block (27 words) to the page explanation, keep one line of 20 words or fewer; 1 button or pill text over 4 words to a short pill. First prose: “Opening a campaign request is recorded in the…” |
| enrollment-manager | Targets (targets) | 351 | 142 | 14 | 41 | 126 | yes | 229 | 6 prose blocks (142 words) to the page explanation, keep one line of 20 words or fewer; 1 label over 4 words to a short label; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “The unit is people reached per campaign, after…” |
| talent-lead | Decisions (inbox) | 54 | 27 | 0 | 0 | 21 | yes | 47 | 1 prose block (27 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Opening a campaign request is recorded in the…” |
| talent-lead | Targets (targets) | 205 | 50 | 8 | 32 | 97 | yes | 175 | 3 prose blocks (50 words) to the page explanation, keep one line of 20 words or fewer; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “For each kind of target, the number of…” |

### ui-registrar (6 screens, step 8.2.43)

| Role | Screen (route) | Words | Prose | Pills | Labels | Values | Over | After | Proposed cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| registrar | Decisions (inbox) | 87 | 30 | 0 | 0 | 46 | yes | 77 | 2 prose blocks (30 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Select a request to review it. Opening a…” |
| registrar | Policy studio (studio) | 132 | 51 | 0 | 0 | 75 | yes | 101 | 4 prose blocks (51 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Transfers above the limit need review. Guard policy:…” |
| registrar | Enrollment (enrollment) | 287 | 150 | 11 | 33 | 91 | yes | 157 | 10 prose blocks (150 words) to the page explanation, keep one line of 20 words or fewer; 1 button or pill text over 4 words to a short pill; 2 label over 4 words to a short label; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “A draft is only text in the box.…” |
| registrar | Corrections (record-corrections) | 43 | 17 | 0 | 0 | 21 | no | 43 | none |
| registrar | Publication gate (publication-gate) | 254 | 176 | 10 | 20 | 32 | yes | 98 | 8 prose blocks (176 words) to the page explanation, keep one line of 20 words or fewer; 1 button or pill text over 4 words to a short pill; 2 label over 4 words to a short label. First prose: “A source conflict is a course fact, such…” |
| registrar | Scenario gate (scenario-gate) | 321 | 274 | 1 | 17 | 6 | yes | 67 | 11 prose blocks (274 words) to the page explanation, keep one line of 20 words or fewer; 1 label over 4 words to a short label. First prose: “After you approve a scenario, you prepare the…” |

### ui-reports (6 screens, step 8.2.47)

| Role | Screen (route) | Words | Prose | Pills | Labels | Values | Over | After | Proposed cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| institutional-research | Design (designer) | 172 | 33 | 1 | 0 | 128 | yes | 159 | 2 prose blocks (33 words) to the page explanation, keep one line of 20 words or fewer; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “The designer sees only the names of 21…” |
| institutional-research | Reports (library) | 65 | 39 | 9 | 0 | 15 | yes | 46 | 1 prose block (39 words) to the page explanation, keep one line of 20 words or fewer; 1 button or pill text over 4 words to a short pill. First prose: “Agents re-run every published report from its saved…” |
| institutional-research | Metrics (metrics) | 347 | 106 | 21 | 50 | 161 | yes | 261 | 6 prose blocks (106 words) to the page explanation, keep one line of 20 words or fewer; 1 button or pill text over 4 words to a short pill; 1 label over 4 words to a short label; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “A metric reads one table and counts, adds…” |
| data-steward | Decisions (inbox) | 66 | 45 | 0 | 0 | 10 | yes | 41 | 3 prose blocks (45 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Select a request to review it. Opening a…” |
| data-steward | Reports (library) | 65 | 39 | 9 | 0 | 15 | yes | 46 | 1 prose block (39 words) to the page explanation, keep one line of 20 words or fewer; 1 button or pill text over 4 words to a short pill. First prose: “Agents re-run every published report from its saved…” |
| data-steward | Metrics (metrics) | 29 | 22 | 0 | 0 | 6 | yes | 27 | 1 prose block (22 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Only an analyst proposes a metric. You decide…” |

### ui-scheduler (5 screens, step 8.2.42)

| Role | Screen (route) | Words | Prose | Pills | Labels | Values | Over | After | Proposed cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| scheduler | Scenario (scenario) | 595 | 210 | 29 | 275 | 63 | yes | 405 | 10 prose blocks (210 words) to the page explanation, keep one line of 20 words or fewer; 1 button or pill text over 4 words to a short pill; 34 label over 4 words to a short label; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “A rule a schedule must never break, such…” |
| scheduler | Decisions (inbox) | 66 | 45 | 0 | 0 | 10 | yes | 41 | 3 prose blocks (45 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Select a request to review it. Opening a…” |
| scheduler | Scenario gate (scenario-gate) | 204 | 184 | 0 | 6 | 0 | yes | 40 | 7 prose blocks (184 words) to the page explanation, keep one line of 20 words or fewer. First prose: “After you approve a scenario, you prepare the…” |
| registrar | Decisions (inbox) | 87 | 30 | 0 | 0 | 46 | yes | 77 | 2 prose blocks (30 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Select a request to review it. Opening a…” |
| registrar | Scenario gate (scenario-gate) | 321 | 274 | 1 | 17 | 6 | yes | 67 | 11 prose blocks (274 words) to the page explanation, keep one line of 20 words or fewer; 1 label over 4 words to a short label. First prose: “After you approve a scenario, you prepare the…” |

### ui-services (12 screens, step 8.2.45)

| Role | Screen (route) | Words | Prose | Pills | Labels | Values | Over | After | Proposed cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| support-coach | Caseload (caseload) | 95 | 30 | 1 | 32 | 23 | yes | 85 | 1 prose block (30 words) to the page explanation, keep one line of 20 words or fewer; 3 label over 4 words to a short label. First prose: “Counts only. Groups under five are shown as…” |
| support-coach | Case routing (routing) | 82 | 37 | 0 | 28 | 13 | yes | 65 | 1 prose block (37 words) to the page explanation, keep one line of 20 words or fewer; 2 label over 4 words to a short label. First prose: “Counts only. Groups under five are shown as…” |
| id-office | Credentials (credentials) | 76 | 16 | 1 | 26 | 20 | yes | 76 | 1 label over 4 words to a short label |
| id-office | Card production (production) | 73 | 34 | 0 | 17 | 13 | yes | 59 | 1 prose block (34 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Counts and whole days only. Groups under five…” |
| department-admin | Access (access) | 86 | 14 | 5 | 13 | 45 | yes | 86 | 1 button or pill text over 4 words to a short pill; 1 label over 4 words to a short label |
| department-admin | Decisions (inbox) | 66 | 45 | 0 | 0 | 10 | yes | 41 | 3 prose blocks (45 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Select a request to review it. Opening a…” |
| department-admin | Separation of duties (separation) | 65 | 42 | 0 | 0 | 13 | yes | 43 | 2 prose blocks (42 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Only the access administrator changes these rules, so…” |
| department-admin | Review schedule (reviews) | 86 | 16 | 0 | 8 | 49 | no | 86 | none |
| access-admin | Decisions (inbox) | 66 | 45 | 0 | 0 | 10 | yes | 41 | 3 prose blocks (45 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Select a request to review it. Opening a…” |
| access-admin | Access (access) | 86 | 26 | 3 | 10 | 38 | yes | 80 | 2 prose blocks (26 words) to the page explanation, keep one line of 20 words or fewer; 1 label over 4 words to a short label. First prose: “The department’s administrator certifies it. You cannot certify…” |
| access-admin | Separation of duties (separation) | 119 | 19 | 3 | 4 | 79 | no | 119 | none |
| access-admin | Review schedule (reviews) | 114 | 31 | 1 | 15 | 49 | yes | 103 | 2 prose blocks (31 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Reviewed every 90 days, overdue after 14 more.…” |

### ui-student (11 screens, step 8.2.38)

| Role | Screen (route) | Words | Prose | Pills | Labels | Values | Over | After | Proposed cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| student | Home (home) | 333 | 128 | 58 | 0 | 133 | yes | 225 | 9 prose blocks (128 words) to the page explanation, keep one line of 20 words or fewer; 5 button or pill text over 4 words to a short pill; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “Your preferences help the housing office match you…” |
| student | Schedule (schedule) | 105 | 57 | 17 | 0 | 21 | yes | 68 | 2 prose blocks (57 words) to the page explanation, keep one line of 20 words or fewer; 1 button or pill text over 4 words to a short pill. First prose: “Download a calendar file with your weekly classes…” |
| student | Housing (housing) | 108 | 59 | 4 | 0 | 38 | yes | 69 | 3 prose blocks (59 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Compare the residences, rank up to three and…” |
| student | Registration and events (registration) | 585 | 172 | 90 | 65 | 239 | yes | 433 | 12 prose blocks (172 words) to the page explanation, keep one line of 20 words or fewer; 3 button or pill text over 4 words to a short pill; 3 label over 4 words to a short label; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “Your preferences help the housing office match you…” |
| student | Requests (requests) | 25 | 15 | 5 | 0 | 3 | yes | 25 | 1 button or pill text over 4 words to a short pill |
| student | Degree progress (progress) | 206 | 63 | 17 | 3 | 101 | yes | 163 | 3 prose blocks (63 words) to the page explanation, keep one line of 20 words or fewer; 2 button or pill text over 4 words to a short pill; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “Unofficial estimate. It changes only the credits each…” |
| student | Money (money) | 148 | 67 | 7 | 12 | 48 | yes | 101 | 4 prose blocks (67 words) to the page explanation, keep one line of 20 words or fewer; 1 button or pill text over 4 words to a short pill. First prose: “How the balance is worked out: charges $11,640.00…” |
| student | Support (academic-support) | 147 | 56 | 7 | 17 | 54 | yes | 111 | 3 prose blocks (56 words) to the page explanation, keep one line of 20 words or fewer; 1 label over 4 words to a short label. First prose: “Choose the kind of help you want, say…” |
| student | Privacy (trust) | 292 | 127 | 18 | 6 | 118 | yes | 185 | 7 prose blocks (127 words) to the page explanation, keep one line of 20 words or fewer; 2 button or pill text over 4 words to a short pill; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “Turning this off stops your advisor opening your…” |
| student | My profile (profile) | 291 | 82 | 5 | 98 | 101 | yes | 229 | 5 prose blocks (82 words) to the page explanation, keep one line of 20 words or fewer; 1 button or pill text over 4 words to a short pill; 11 label over 4 words to a short label; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “Review the current saved profile before editing. A…” |
| student | Preferences (preferences) | 1362 | 256 | 26 | 66 | 999 | yes | 1126 | 13 prose blocks (256 words) to the page explanation, keep one line of 20 words or fewer; 1 button or pill text over 4 words to a short pill; 5 label over 4 words to a short label; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “Say how you want the screen to look…” |

### ui-workflow (2 screens, step 8.2.48)

| Role | Screen (route) | Words | Prose | Pills | Labels | Values | Over | After | Proposed cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| admin | Workflow designer (designer) | 449 | 83 | 160 | 31 | 147 | yes | 386 | 4 prose blocks (83 words) to the page explanation, keep one line of 20 words or fewer; 12 button or pill text over 4 words to a short pill; 1 label over 4 words to a short label; values: the few that matter become box values (4 at most), the rest are answered when asked. First prose: “The registrar reviews every version. A workflow activates…” |
| registrar | Decisions (inbox) | 87 | 30 | 0 | 0 | 46 | yes | 77 | 2 prose blocks (30 words) to the page explanation, keep one line of 20 words or fewer. First prose: “Select a request to review it. Opening a…” |

## Follow-up roadmap steps

Added on the plan branch `plan/text-diet-follow-ups` (merged before this step): each depends on step 8.2.23 and on 8.2.21; the per-package steps also depend on the page explanation step and, where a wizard step edits the same package, on that wizard step.

| Step | What | Packages |
| --- | --- | --- |
| 8.2.35 | Page explanation for About this page and a text budget test helper | ui-kernel |
| 8.2.36 | Shared wizard heading label wraps inside a word at 320px and 200% text | shared-ui |
| 8.2.37 | Move the rail display, language and motion controls onto the Preferences page (with the module-atlas browser test) | ui-kernel, module-atlas |
| 8.2.38 | Adopt asks and ask.box, cut the text to the budget | ui-student |
| 8.2.39 | Adopt asks and ask.box, cut the text to the budget | ui-money |
| 8.2.40 | Adopt asks and ask.box, cut the text to the budget | ui-recruiting |
| 8.2.41 | Adopt asks and ask.box, cut the text to the budget | ui-catalog |
| 8.2.42 | Adopt asks and ask.box, cut the text to the budget | ui-scheduler |
| 8.2.43 | Adopt asks and ask.box, cut the text to the budget | ui-registrar |
| 8.2.44 | Adopt asks and ask.box, cut the text to the budget | ui-campus |
| 8.2.45 | Adopt asks and ask.box, cut the text to the budget | ui-services |
| 8.2.46 | Adopt asks and ask.box, cut the text to the budget | ui-programs |
| 8.2.47 | Adopt asks and ask.box, cut the text to the budget | ui-reports, ui-operations |
| 8.2.48 | Adopt asks and ask.box, cut the text to the budget | ui-executive, ui-workflow |
| 8.2.49 | Adopt asks and ask.box, cut the text to the budget | ui-applicant |
| 8.2.50 | Adopt asks and ask.box, cut the text to the budget | ui-aid, ui-auditor |
| 8.2.51 | Adopt asks and ask.box, cut the text to the budget | ui-admissions, ui-advisor |
| 8.2.52 | Adopt asks and ask.box, cut the text to the budget | ui-educator, ui-policy |
| 8.2.53 to 8.2.56 | Tag inner sections with data-container so UAT ids cover role screens (8.2.22 covered only the shared shell); four batches that follow the cut steps | all role packages |

Not duplicated: step 8.2.13 (move hand-written buttons and pills to the shared components) changes markup, not text, and stays as it is; steps 8.2.29 to 8.2.34 (wizards) are dependencies of the cut steps for the same packages, not replaced by them.

## Assumptions

- The limits (6, 20, 120, 4) are the first budget; the owner can change them in review and the budget helper in the page explanation step reads them from one place.
- Word counts come from fixture data in the default state, so they measure the copy and layout, not a particular person.
- Packages are grouped by size into 15 cut steps so no step is larger than one package of 3,000 words or two small ones.

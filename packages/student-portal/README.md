# Student Portal Prototype

Runnable prototype for a student-facing portal experience.

This prototype is composed from existing HigherEd project artifacts, including shared student models and integration helpers from the main workspace.

## Included prototype surfaces

- Student identity and role context from existing `sampleUsers`
- Question-first cards from existing `studentDomainModel`
- Schedule and constraints from existing `schedulingModel`
- Funding and payment rails from existing `financeModel`
- Records/support queue context from existing workspace models
- AI handoff context and actions from existing `ai-router-client` helpers
- Expandable advanced sections for progressive disclosure
- Per-student brand controls (color, typography, motto) persisted locally
- Decorative pseudo-3D icon cluster and responsive modern UI
- Adaptive "what matters now" priorities based on academic phase and live student status (holds, waitlist, open tasks, aid state)
- Askable AI guidance panel with phase-specific prompts (finals/grades/library/registration and start-term schedule/location/peer/menu)
- Widget registry selector for per-student widget pin/unpin behavior (iPhone-style widget selection)
- Simplified, less-busy default layout with only high-priority widgets shown initially

## Run

From repository root:

- `npm --workspace @highered/student-portal run dev`
- `npm --workspace @highered/student-portal run build`

Or use root aliases when available:

- `npm run dev:student-portal`
- `npm run build:student-portal`

## Notes

- This is a standalone UI prototype intended for rapid iteration.
- The UI composes existing models from the repository rather than introducing a separate parallel data model.

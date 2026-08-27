# Student Portal

This workspace composes the student-facing HigherEd shell, student modules, and shared personalization defaults into a single entry point.

## Goals

- Keep student experience separate from institution business and finance flows
- Allow per-module replacement without rewriting the shell
- Support shared theme and personalization with module-level branding overrides
- Provide an admin-friendly place to capture reference sites, branding cues, and scope-specific settings

## Package boundaries

- `@highered/shared-personalization` owns common theme and identity defaults
- `@highered/student-shell` owns the learner shell
- `@highered/student-academics`, `@highered/student-registration`, `@highered/student-records`, and `@highered/student-support` can be swapped independently

## Next step

Hook this package up to a dedicated student-portal build or route entry when the workspace is split into multiple apps.

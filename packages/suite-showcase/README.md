# HigherEd Suite Showcase

A standalone, sales-ready role application that turns the suite mock-ups into four concise art-of-the-possible stories:

- `#student-success` — student, advisor, and support guide
- `#admissions-yield` — enrollment leader and admissions operations
- `#academic-operations` — registrar, dean, faculty, and academic operations
- `#campus-operations` — housing, dining, safety, facilities, and service operations

Run it independently with `npm run dev:suite-showcase`, then open the role fragment directly. It is also mounted at `/showcase/` by `npm run demo` after the workspace build.

The showcase intentionally contains representative, non-production metrics. Each decision card explains the operating model, service/API boundary, human approval point, and connected workspaces without asserting a live institutional result.

## Service packages

Each role application shows a **Service packages** section. It loads the domain packages for that role on demand (`src/service-packages.js`) and renders each package's live answer from the synthetic dataset:

- `#student-success` — programs, food-plans, student-id, student-health
- `#admissions-yield` — recruiting, admissions, enrollment, reports
- `#academic-operations` — programs, people, compliance, reports
- `#campus-operations` — food-plans, parking, safety, student-id

The packages are read-only and the dataset is synthetic. A package that fails to load shows an unavailable card without blocking the others.

## Synthetic service layer

The unified demo server exposes the GW MCP-registered, read-only showcase catalog at `GET /v1/showcase/services`. Every workspace contract also resolves through its registered path, such as `GET /v1/registration/schedules/answer`.

These stubs return only synthetic data and require the same authenticated workspace-read scope as the production-shaped contract. Pass the demo identity headers when calling a protected path:

```text
x-highered-demo-subject: showcase-presenter
x-highered-scopes: highered:workspace:registration:read
```

The stubs never execute writes; a record-changing request is rejected even with step-up verification.

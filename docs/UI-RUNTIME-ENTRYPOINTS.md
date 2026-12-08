# UI runtime entrypoints

This file lists the live module runtimes and routes used for policy and workflow work.

## Policy library and editor

- Start command: `npm run dev:ui-policy`
- Base URL: `http://localhost:5184`
- Routes:
  - `#/policy/studio`
  - `#/policy/policy-library`
  - `#/policy/policy-drafts`
  - `#/policy/policy-simulation`
  - `#/policy/policy-findings`
  - `#/policy/policy-review`
  - `#/policy/policy-history`

Examples:

- `http://localhost:5184/#/policy/policy-library`
- `http://localhost:5184/#/policy/policy-drafts`

## Workflow designer

- Start command: `npm run dev:ui-workflow`
- Base URL: `http://localhost:5176`
- Routes:
  - `#/admin/designer`
  - `#/registrar/inbox`

Examples:

- `http://localhost:5176/#/admin/designer`
- `http://localhost:5176/#/registrar/inbox`

## Suite shell

- Start command: `npm run dev:ui-suite`
- Base URL: `http://localhost:5180`
- Includes many role modules, including `policy`.
- Does not currently include `workflow-designer` in the suite module list.

## Marketing pages (not module runtimes)

These pages are static marketing surfaces and do not mount the live module runtime:

- `http://localhost:5173/policy.html`
- `http://localhost:5173/workflow.html`

## Quick troubleshooting

- If a dev server exits with code `130`, it was interrupted (Ctrl+C).
- If a port is already in use, stop the other process using that port and rerun the command.
- If startup fails after dependency changes, run `npm install` at the repo root and retry.

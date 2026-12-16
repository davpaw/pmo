# Select a UI

Run from this checkout:

```sh
npm run ui
npm run ui -- --list
npm run ui -- catalog workflow
npm run ui -- --no-open atlas ui-educator
```

The menu accepts numbers or stable IDs separated by spaces or commas. An empty answer cancels. IDs include `catalog`, `ui-catalog`, `ui-workflow`, `module-atlas`, `pmo`, `ui-suite` and every other catalogued runnable UI. Short aliases: `atlas`, `workflow`, `suite`, `demo` (root UI) and `ingestor`. The standalone academic Catalog and its role UI are distinct selections. `--help` prints usage. Noninteractive callers supply IDs.

The script is `packages/module-launcher/scripts/select.mjs`; invoking it by absolute path also works outside the checkout. It always serves the checkout containing that script, and prints its path. Node 24 and installed dependencies are required. It does not install dependencies or start a backend for you.

Built-in surfaces invoke the installed Vite CLI in their workspace, using their existing Vite configuration. PMO serves plan assets through its existing Vite plugin; optional generated worktree facts can be refreshed from PMO. No dev-script build preamble is run. Vite surfaces use their normal configured port if free, or a free localhost port with strict binding. They open only after a successful HTTP response. Ctrl+C stops only servers started by that invocation; a failed startup rolls them back. Keep the terminal open while using those servers. Closing a browser tab does not stop a server. An unavailable browser opener leaves the printed URL usable. Server readiness does not prove a backend or a signed-in session is healthy. Child output is not relayed; for startup detail, run that workspace's normal dev command.

Atlas keeps its existing login requirements. For an already configured trusted Safari HTTPS service use the explicit external entry below. Do not change backend origins, copy private keys, bypass certificate trust or weaken cookies to accommodate a newly selected frontend port.

## External tools

Copy the example to the ignored local location, then edit it to match actual running tools:

```sh
mkdir -p .data/ui-launcher
cp packages/module-launcher/examples/tools.example.json .data/ui-launcher/tools.json
npm run ui -- --list
npm run ui -- external:workflow external:atlas-secure
```

The example URLs describe existing local services; they do not start Scheduler or TLS. `external:workflow` is separate from the HigherEd `workflow` alias. Configure actual addresses before selecting them. Add any other external tool with a unique ID. Alternatively pass `--config /absolute/path/tools.json`; relative config paths are relative to this HigherEd checkout.

To start an external tool instead of only opening it, provide an executable and separate arguments:

```json
{
  "version": 1,
  "tools": [{
    "id": "scheduler",
    "title": "Scheduler workflow UI",
    "url": "http://localhost:5173/",
    "command": "npm",
    "args": ["run", "dev", "--", "--host", "localhost", "--port", "5173", "--strictPort"],
    "cwd": "/path/to/scheduler/frontend",
    "timeoutMs": 30000
  }]
}
```

Verify the tool's own startup instructions and backend requirements before choosing its command. The checkout must exist; relative `cwd` values resolve against the config file's directory. Executables resolve from PATH or the configured checkout. Commands are trusted local operator configuration and execute without a shell; put each argument in its own array element, including paths with spaces. No automatic repository discovery or execution occurs. Locally started external tools require a loopback URL and an unused port; use an open-only entry for a service already running. A timeout rolls back owned children. Open-only entries may use other HTTP(S) hosts and are not claimed as launcher-managed processes. URLs must omit credentials and query parameters. `timeoutMs` ranges from 100 to 120000.

Keep credentials out of commands, arguments, URLs and this JSON. Existing tool setup owns secrets and rotation. See [setup guidance](../packages/setup-orchestrator/docs/UI-LAUNCHER.md) and [onboarding](../packages/customer-onboarding/docs/UI-LAUNCHER.md). Remove a tool by removing its JSON entry; delete the local JSON to return to built-ins only.

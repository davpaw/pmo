# Local UI selection during onboarding

Use `npm run ui -- --list` to find HigherEd UI surfaces and `npm run ui` to choose them. Catalog, Workflow, PMO, Atlas, suite and standalone role UIs are included from the existing catalog. This starts local UI servers; it does not provision institutional data, an identity provider or external services.

For companion tools, follow [the local setup guide](../../setup-orchestrator/docs/UI-LAUNCHER.md). Record a local config file location, approved checkout paths, credential-free addresses, explicit startup argv if needed, and who owns each external service. Keep machine paths in ignored `.data/ui-launcher/tools.json` or an explicit local file. Do not copy credentials into that file: retain secret references and rotation procedures in each tool's own setup. Existing trusted Atlas HTTPS can be an open-only entry.

Before handoff verify the printed checkout and address, the tool's backend and authorized login, and that Ctrl+C stops only this session's processes. Remove a tool by removing its entry. The full [command guide](../../../docs/UI-LAUNCHER.md) includes configuration examples and failure behavior.

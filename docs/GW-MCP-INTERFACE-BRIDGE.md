# GW MCP interface bridge

GW MCP is the proposed connector boundary between HigherEd's governed service APIs and external systems or conversational interfaces. It is not an authority source and it does not bypass HigherEd authentication, authorization, consent, policy evaluation, or audit requirements.

Every web, SMS, voice, email, agent-console, or accessibility-device turn follows the same order:

1. Authenticate the caller and resolve the institutional subject.
2. Authorize the requested workspace operation before building NLP/model context.
3. Send the minimum consented context through a named GW MCP tool.
4. Return an answer with citations, next action, and authorization trace.
5. For changes, prepare a proposal first; validate and execute only through the owning service with step-up authentication and audit evidence.

The initial contract is in [gw-mcp.js](../src/contracts/gw-mcp.js). It defines `answer`, `propose_action`, `execute_action`, and notification-subscription tools for every published workspace. Dining adds catalog-specific definitions in [dining-mcp.js](../src/contracts/dining-mcp.js): `highered.dining.find_service`, `highered.dining.get_menu`, and the operator-only `highered.dining.get_import_exceptions`. They query the same published Dining Catalog API, not an LLM memory or an incoming provider payload.

A concrete external GW MCP endpoint has not been configured in this repository. The dining adapter is executable and authorization-gated, ready for a gateway host to register; it is not a claim of a deployed third-party MCP server.

## Work-unit registry

[gw-mcp-work-units.js](../src/contracts/gw-mcp-work-units.js) is the API-mapping backlog for every domain module and institutional workspace. Each work unit includes:

- the owning module and authorization workspace;
- one or more user-facing examples, such as “Who is my RA?” or “Reserve a washer”;
- whether the intended effect is `read`, `propose`, or `write`;
- a stable, planned `/v1/...` API route plus proposal and execution routes for changes.

This is intentionally more specific than the generic `answer`, `propose_action`, and `execute_action` MCP tools. It tells a gateway which governed service boundary should eventually own a natural-language request. A `planned` route is not a claim that the downstream system or write endpoint exists. The gateway must still use the generic authorization flow, call the owning API, obtain any required approval/step-up verification, and retain audit evidence.

For example, Dorms includes availability, assignment, RA lookup and messaging, washer/dryer reservation, visitor registration, maintenance requests, and package-storage status. Catalog, Registration, Student Aid, Safety, Campus Life, operations, and every other domain module receive the same treatment.

### Adding a module or workspace

1. Add the business/domain package to `GW_MCP_DOMAIN_MODULES`, including its owning authorization workspace and API namespace. If it is only a shared mechanism or composition shell, add it to `GW_MCP_EXCLUDED_PACKAGES` with a reason instead.
2. Add its likely read and change work units, each with user examples and an API resource key. Prefer `propose` for changes until an owning service supports approved execution.
3. Keep facts honest: only expose facets or work that the module’s source-of-truth system can support. Mark integrations/routes as `planned` until deployed.
4. Run `npm run validate:gw-mcp-work-units` and the contract tests. The validator scans all workspace package manifests and fails if one is not classified or a domain module has no API-mapped work units.

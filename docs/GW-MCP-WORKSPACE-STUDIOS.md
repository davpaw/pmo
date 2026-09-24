# GW-MCP Workspace Studios

Every module in the GW-MCP domain registry receives a first UI generated from the same work-unit registry that defines its service/API backlog. This is a common starting point, not a claim that every planned API is live.

## Four first-pass surfaces

1. **Ask AI** accepts a plain-language question or request, selects a registered work unit, and shows whether the next call is an authorized answer or a reversible proposal.
2. **Work** lists every unit of work with a human example, effect, and module-owned API path.
3. **Set up** asks the decisions automation cannot infer: desired outcome, authoritative source, and human review owner. It prepares discovery, mapping, governance, and validation steps.
4. **API & review** exposes the registered service and proposal path, current status, and the authorization/audit boundary.

No screen treats a `planned` service as executable. Read actions require scoped retrieval; proposed actions remain reversible until service validation; execution requires the service’s normal audit and approval requirements.

## Repeatable extension process

When adding a workspace/module:

1. Add the module to `GW_MCP_DOMAIN_MODULES`.
2. Add its meaningful read and proposal/write work units, examples, and API mappings.
3. Run `npm run validate:gw-mcp-work-units` and `npm run validate:workspace-studios`.
4. Replace or augment the generated first UI with domain-specific views only where the work requires richer evidence or specialized interaction.

`WORKSPACE_UI_DEFINITIONS` is derived from the registry, so a module cannot drift from the initial UI contract. The validation script also checks that every unit appears in its studio.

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
